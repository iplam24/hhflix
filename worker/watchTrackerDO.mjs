import { DurableObject } from 'cloudflare:workers';

const SESSION_TTL_MS = 65 * 1000;
const DAILY_RETENTION_DAYS = 45;
const MAX_MOVIE_ROWS = 2000;
const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
const COMMENT_COOLDOWN_MS = 5 * 1000;

function getVnDateKey(nowMs = Date.now(), offsetDays = 0) {
  const d = new Date(nowMs + VN_OFFSET_MS - offsetDays * 86400 * 1000);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export class WatchTrackerDO extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.activeSessions = new Map();
    this.commentCooldowns = new Map();

    this.ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS viewers (
          viewer_id TEXT PRIMARY KEY,
          first_seen INTEGER NOT NULL,
          last_seen INTEGER NOT NULL
        )
      `);
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS movie_views (
          slug TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          thumb_url TEXT NOT NULL,
          views INTEGER NOT NULL DEFAULT 0,
          last_watched INTEGER NOT NULL
        )
      `);
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS daily_views (
          date_key TEXT PRIMARY KEY,
          views INTEGER NOT NULL DEFAULT 0
        )
      `);
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS meta_counters (
          key TEXT PRIMARY KEY,
          value INTEGER NOT NULL DEFAULT 0
        )
      `);
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS users (
          id TEXT PRIMARY KEY,
          username TEXT NOT NULL,
          username_lower TEXT NOT NULL UNIQUE,
          display_name TEXT NOT NULL,
          password_hash TEXT NOT NULL,
          avatar_color TEXT NOT NULL,
          created_at INTEGER NOT NULL
        )
      `);
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS auth_sessions (
          token_hash TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          expires_at INTEGER NOT NULL,
          created_at INTEGER NOT NULL
        )
      `);
      this.ctx.storage.sql.exec(
        'CREATE INDEX IF NOT EXISTS idx_auth_sessions_user ON auth_sessions (user_id)'
      );
      this.ctx.storage.sql.exec(
        'CREATE INDEX IF NOT EXISTS idx_auth_sessions_exp ON auth_sessions (expires_at)'
      );
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS movie_ratings (
          slug TEXT NOT NULL,
          user_id TEXT NOT NULL,
          score INTEGER NOT NULL,
          updated_at INTEGER NOT NULL,
          PRIMARY KEY (slug, user_id)
        )
      `);
      this.ctx.storage.sql.exec(
        'CREATE INDEX IF NOT EXISTS idx_movie_ratings_slug ON movie_ratings (slug)'
      );
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS movie_comments (
          id TEXT PRIMARY KEY,
          slug TEXT NOT NULL,
          user_id TEXT NOT NULL,
          username TEXT NOT NULL,
          display_name TEXT NOT NULL,
          avatar_color TEXT NOT NULL,
          episode_name TEXT NOT NULL,
          content TEXT NOT NULL,
          likes_count INTEGER NOT NULL DEFAULT 0,
          created_at INTEGER NOT NULL
        )
      `);
      this.ctx.storage.sql.exec(
        'CREATE INDEX IF NOT EXISTS idx_movie_comments_slug_created ON movie_comments (slug, created_at DESC)'
      );
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS comment_likes (
          comment_id TEXT NOT NULL,
          user_id TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          PRIMARY KEY (comment_id, user_id)
        )
      `);
    });
  }

  _pruneStaleSessions(now) {
    const cutoff = now - SESSION_TTL_MS;
    for (const [sid, session] of this.activeSessions) {
      if (!session || session.lastPing < cutoff) {
        this.activeSessions.delete(sid);
      }
    }
  }

  _getDistinctWatchingCount(filterSlug = '') {
    const seen = new Set();
    for (const session of this.activeSessions.values()) {
      if (!filterSlug || session.slug === filterSlug) {
        seen.add(session.viewerId);
      }
    }
    return seen.size;
  }

  _incrementMeta(key, delta = 1) {
    this.ctx.storage.sql.exec(
      `INSERT INTO meta_counters (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = value + excluded.value`,
      key,
      delta
    );
  }

  _getMetaValue(key) {
    const row = this.ctx.storage.sql
      .exec('SELECT value FROM meta_counters WHERE key = ?', key)
      .toArray()[0];
    return row ? Number(row.value) || 0 : 0;
  }

  _getMovieCounts(slug) {
    if (!slug) {
      return { movieWatching: 0, movieViews: 0 };
    }
    const viewsRow = this.ctx.storage.sql
      .exec('SELECT views FROM movie_views WHERE slug = ?', slug)
      .toArray()[0];
    return {
      movieWatching: this._getDistinctWatchingCount(slug),
      movieViews: viewsRow ? Number(viewsRow.views) || 0 : 0,
    };
  }

  async ping({ sessionId, viewerId, slug, title, episode, thumbUrl, isNewView }) {
    const now = Date.now();
    this._pruneStaleSessions(now);
    const todayKey = getVnDateKey(now);

    if (isNewView) {
      const existingViewer = this.ctx.storage.sql
        .exec('SELECT viewer_id FROM viewers WHERE viewer_id = ?', viewerId)
        .toArray()[0];

      if (!existingViewer) {
        this.ctx.storage.sql.exec(
          'INSERT INTO viewers (viewer_id, first_seen, last_seen) VALUES (?, ?, ?)',
          viewerId,
          now,
          now
        );
        this._incrementMeta('total_viewers', 1);
      } else {
        this.ctx.storage.sql.exec(
          'UPDATE viewers SET last_seen = ? WHERE viewer_id = ?',
          now,
          viewerId
        );
      }

      this._incrementMeta('total_views', 1);

      this.ctx.storage.sql.exec(
        `INSERT INTO daily_views (date_key, views) VALUES (?, 1)
         ON CONFLICT(date_key) DO UPDATE SET views = views + 1`,
        todayKey
      );

      const cutoffDateKey = getVnDateKey(now, DAILY_RETENTION_DAYS);
      this.ctx.storage.sql.exec('DELETE FROM daily_views WHERE date_key < ?', cutoffDateKey);

      this.ctx.storage.sql.exec(
        `INSERT INTO movie_views (slug, title, thumb_url, views, last_watched)
         VALUES (?, ?, ?, 1, ?)
         ON CONFLICT(slug) DO UPDATE SET
           title = CASE WHEN excluded.title != '' THEN excluded.title ELSE movie_views.title END,
           thumb_url = CASE WHEN excluded.thumb_url != '' THEN excluded.thumb_url ELSE movie_views.thumb_url END,
           views = movie_views.views + 1,
           last_watched = excluded.last_watched`,
        slug,
        title || slug,
        thumbUrl || '',
        now
      );

      const countRow = this.ctx.storage.sql
        .exec('SELECT COUNT(*) AS cnt FROM movie_views')
        .toArray()[0];
      const totalMovieRows = countRow ? Number(countRow.cnt) || 0 : 0;
      if (totalMovieRows > MAX_MOVIE_ROWS) {
        this.ctx.storage.sql.exec(
          `DELETE FROM movie_views WHERE slug IN (
             SELECT slug FROM movie_views
             ORDER BY views ASC, last_watched ASC
             LIMIT ?
           )`,
          totalMovieRows - MAX_MOVIE_ROWS
        );
      }
    }

    this.activeSessions.set(sessionId, {
      sessionId,
      viewerId,
      slug,
      title: title || slug,
      episode: episode || '',
      thumbUrl: thumbUrl || '',
      lastPing: now,
    });

    const todayRow = this.ctx.storage.sql
      .exec('SELECT views FROM daily_views WHERE date_key = ?', todayKey)
      .toArray()[0];
    const { movieWatching, movieViews } = this._getMovieCounts(slug);

    return {
      watchingNow: this._getDistinctWatchingCount(),
      totalViewers: this._getMetaValue('total_viewers'),
      totalViews: this._getMetaValue('total_views'),
      todayViews: todayRow ? Number(todayRow.views) || 0 : 0,
      movieWatching,
      movieViews,
      updatedAt: now,
    };
  }

  async leave({ sessionId }) {
    if (sessionId) {
      this.activeSessions.delete(sessionId);
    }
    return { ok: true };
  }

  async getStats({ slug = '' } = {}) {
    const now = Date.now();
    this._pruneStaleSessions(now);
    const todayKey = getVnDateKey(now);

    const todayRow = this.ctx.storage.sql
      .exec('SELECT views FROM daily_views WHERE date_key = ?', todayKey)
      .toArray()[0];

    const byMovieActive = new Map();
    for (const session of this.activeSessions.values()) {
      let bucket = byMovieActive.get(session.slug);
      if (!bucket) {
        bucket = {
          slug: session.slug,
          title: session.title,
          thumbUrl: session.thumbUrl,
          viewerIds: new Set(),
          lastPing: session.lastPing,
        };
        byMovieActive.set(session.slug, bucket);
      }
      if (session.title) bucket.title = session.title;
      if (session.thumbUrl) bucket.thumbUrl = session.thumbUrl;
      if (session.lastPing > bucket.lastPing) bucket.lastPing = session.lastPing;
      bucket.viewerIds.add(session.viewerId);
    }

    const watchingMovies = Array.from(byMovieActive.values())
      .map((item) => ({
        slug: item.slug,
        title: item.title,
        thumbUrl: item.thumbUrl,
        viewers: item.viewerIds.size,
        lastPing: item.lastPing,
      }))
      .sort((a, b) => b.viewers - a.viewers || b.lastPing - a.lastPing)
      .slice(0, 8)
      .map(({ slug: s, title, thumbUrl, viewers: v }) => ({
        slug: s,
        title,
        thumbUrl,
        viewers: v,
      }));

    const topWatchedMovies = this.ctx.storage.sql
      .exec(
        `SELECT slug, title, thumb_url, views
         FROM movie_views
         WHERE views > 0
         ORDER BY views DESC, last_watched DESC
         LIMIT 6`
      )
      .toArray()
      .map((row) => ({
        slug: String(row.slug || ''),
        title: String(row.title || row.slug || ''),
        thumbUrl: String(row.thumb_url || ''),
        views: Number(row.views) || 0,
      }));

    const base = {
      watchingNow: this._getDistinctWatchingCount(),
      totalViewers: this._getMetaValue('total_viewers'),
      totalViews: this._getMetaValue('total_views'),
      todayViews: todayRow ? Number(todayRow.views) || 0 : 0,
      watchingMovies,
      topWatchedMovies,
      updatedAt: now,
    };

    if (slug) {
      const { movieWatching, movieViews } = this._getMovieCounts(slug);
      return { ...base, movieWatching, movieViews };
    }

    return base;
  }

  async registerUser({ id, username, displayName, passwordHash, avatarColor, tokenHash, expiresAt }) {
    const now = Date.now();
    const usernameLower = username.toLowerCase();
    const existing = this.ctx.storage.sql
      .exec('SELECT id FROM users WHERE username_lower = ?', usernameLower)
      .toArray()[0];

    if (existing) {
      return { ok: false, status: 409, error: 'Tên đăng nhập đã tồn tại' };
    }

    this.ctx.storage.sql.exec('DELETE FROM auth_sessions WHERE expires_at < ?', now);
    this.ctx.storage.sql.exec(
      `INSERT INTO users (id, username, username_lower, display_name, password_hash, avatar_color, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      id,
      username,
      usernameLower,
      displayName,
      passwordHash,
      avatarColor,
      now
    );
    this.ctx.storage.sql.exec(
      `INSERT INTO auth_sessions (token_hash, user_id, expires_at, created_at)
       VALUES (?, ?, ?, ?)`,
      tokenHash,
      id,
      expiresAt,
      now
    );

    return {
      ok: true,
      user: {
        id,
        username,
        displayName,
        avatarColor,
        createdAt: now,
      },
    };
  }

  async getUserByUsername({ username }) {
    const row = this.ctx.storage.sql
      .exec(
        `SELECT id, username, display_name, password_hash, avatar_color, created_at
         FROM users WHERE username_lower = ?`,
        String(username || '').toLowerCase()
      )
      .toArray()[0];

    if (!row) return null;
    return {
      id: String(row.id),
      username: String(row.username),
      displayName: String(row.display_name),
      passwordHash: String(row.password_hash),
      avatarColor: String(row.avatar_color),
      createdAt: Number(row.created_at) || 0,
    };
  }

  async createAuthSession({ userId, tokenHash, expiresAt }) {
    const now = Date.now();
    this.ctx.storage.sql.exec('DELETE FROM auth_sessions WHERE expires_at < ?', now);
    this.ctx.storage.sql.exec(
      `INSERT INTO auth_sessions (token_hash, user_id, expires_at, created_at)
       VALUES (?, ?, ?, ?)`,
      tokenHash,
      userId,
      expiresAt,
      now
    );
    return { ok: true };
  }

  async getSessionUser({ tokenHash }) {
    if (!tokenHash) return null;
    const now = Date.now();
    const row = this.ctx.storage.sql
      .exec(
        `SELECT u.id, u.username, u.display_name, u.avatar_color, u.created_at
         FROM auth_sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ? AND s.expires_at > ?`,
        tokenHash,
        now
      )
      .toArray()[0];

    if (!row) return null;
    return {
      id: String(row.id),
      username: String(row.username),
      displayName: String(row.display_name),
      avatarColor: String(row.avatar_color),
      createdAt: Number(row.created_at) || 0,
    };
  }

  async deleteAuthSession({ tokenHash }) {
    if (tokenHash) {
      this.ctx.storage.sql.exec('DELETE FROM auth_sessions WHERE token_hash = ?', tokenHash);
    }
    return { ok: true };
  }

  async getRatingSummary({ slug, userId = '' }) {
    const rows = this.ctx.storage.sql
      .exec('SELECT score, COUNT(*) AS cnt FROM movie_ratings WHERE slug = ? GROUP BY score', slug)
      .toArray();

    const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    let ratingCount = 0;
    let totalScore = 0;

    for (const row of rows) {
      const score = Number(row.score);
      const cnt = Number(row.cnt) || 0;
      if (score >= 1 && score <= 5 && cnt > 0) {
        distribution[score] = cnt;
        ratingCount += cnt;
        totalScore += score * cnt;
      }
    }

    let userScore = null;
    if (userId) {
      const userRow = this.ctx.storage.sql
        .exec('SELECT score FROM movie_ratings WHERE slug = ? AND user_id = ?', slug, userId)
        .toArray()[0];
      if (userRow) {
        const s = Number(userRow.score);
        if (s >= 1 && s <= 5) userScore = s;
      }
    }

    return {
      avgScore: ratingCount > 0 ? Math.round((totalScore / ratingCount) * 10) / 10 : 0,
      ratingCount,
      distribution,
      userScore,
    };
  }

  async setMovieRating({ slug, userId, score }) {
    const now = Date.now();
    if (score === 0) {
      this.ctx.storage.sql.exec(
        'DELETE FROM movie_ratings WHERE slug = ? AND user_id = ?',
        slug,
        userId
      );
    } else {
      this.ctx.storage.sql.exec(
        `INSERT INTO movie_ratings (slug, user_id, score, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(slug, user_id) DO UPDATE SET
           score = excluded.score,
           updated_at = excluded.updated_at`,
        slug,
        userId,
        score,
        now
      );
    }
    return this.getRatingSummary({ slug, userId });
  }

  async getComments({ slug, userId = '', sort = 'newest', limit = 20, offset = 0 }) {
    const safeLimit = Math.min(50, Math.max(1, Number(limit) || 20));
    const safeOffset = Math.max(0, Number(offset) || 0);

    const totalRow = this.ctx.storage.sql
      .exec('SELECT COUNT(*) AS cnt FROM movie_comments WHERE slug = ?', slug)
      .toArray()[0];
    const total = totalRow ? Number(totalRow.cnt) || 0 : 0;

    const orderClause =
      sort === 'top' ? 'ORDER BY likes_count DESC, created_at DESC' : 'ORDER BY created_at DESC';

    const rows = this.ctx.storage.sql
      .exec(
        `SELECT id, slug, user_id, username, display_name, avatar_color, episode_name, content, likes_count, created_at
         FROM movie_comments
         WHERE slug = ?
         ${orderClause}
         LIMIT ? OFFSET ?`,
        slug,
        safeLimit,
        safeOffset
      )
      .toArray();

    const likedSet = new Set();
    if (userId && rows.length > 0) {
      const likeRows = this.ctx.storage.sql
        .exec(
          `SELECT cl.comment_id
           FROM comment_likes cl
           JOIN movie_comments mc ON mc.id = cl.comment_id
           WHERE mc.slug = ? AND cl.user_id = ?`,
          slug,
          userId
        )
        .toArray();
      for (const lr of likeRows) {
        likedSet.add(String(lr.comment_id));
      }
    }

    const items = rows.map((row) => {
      const id = String(row.id);
      const ownerId = String(row.user_id);
      return {
        id,
        slug: String(row.slug),
        userId: ownerId,
        username: String(row.username),
        displayName: String(row.display_name),
        avatarColor: String(row.avatar_color),
        episodeName: String(row.episode_name || ''),
        content: String(row.content),
        likesCount: Math.max(0, Number(row.likes_count) || 0),
        likedByMe: likedSet.has(id),
        isOwner: Boolean(userId && ownerId === userId),
        createdAt: Number(row.created_at) || 0,
      };
    });

    return {
      items,
      total,
      hasMore: safeOffset + items.length < total,
    };
  }

  async addComment({ id, slug, user, episodeName, content }) {
    const now = Date.now();
    const lastTs = this.commentCooldowns.get(user.id) || 0;
    if (now - lastTs < COMMENT_COOLDOWN_MS) {
      return {
        ok: false,
        status: 429,
        error: 'Bạn bình luận quá nhanh, vui lòng đợi vài giây rồi thử lại.',
      };
    }

    this.commentCooldowns.set(user.id, now);
    if (this.commentCooldowns.size > 500) {
      for (const [uid, ts] of this.commentCooldowns) {
        if (now - ts >= COMMENT_COOLDOWN_MS) {
          this.commentCooldowns.delete(uid);
        }
      }
    }

    this.ctx.storage.sql.exec(
      `INSERT INTO movie_comments (id, slug, user_id, username, display_name, avatar_color, episode_name, content, likes_count, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
      id,
      slug,
      user.id,
      user.username,
      user.displayName,
      user.avatarColor,
      episodeName || '',
      content,
      now
    );

    return {
      ok: true,
      comment: {
        id,
        slug,
        userId: user.id,
        username: user.username,
        displayName: user.displayName,
        avatarColor: user.avatarColor,
        episodeName: episodeName || '',
        content,
        likesCount: 0,
        likedByMe: false,
        isOwner: true,
        createdAt: now,
      },
    };
  }

  async toggleCommentLike({ commentId, userId }) {
    const now = Date.now();
    const commentRow = this.ctx.storage.sql
      .exec('SELECT id, likes_count FROM movie_comments WHERE id = ?', commentId)
      .toArray()[0];

    if (!commentRow) {
      return { ok: false, status: 404, error: 'Không tìm thấy bình luận' };
    }

    const existingLike = this.ctx.storage.sql
      .exec(
        'SELECT comment_id FROM comment_likes WHERE comment_id = ? AND user_id = ?',
        commentId,
        userId
      )
      .toArray()[0];

    let liked = false;
    let nextCount = Math.max(0, Number(commentRow.likes_count) || 0);

    if (existingLike) {
      this.ctx.storage.sql.exec(
        'DELETE FROM comment_likes WHERE comment_id = ? AND user_id = ?',
        commentId,
        userId
      );
      nextCount = Math.max(0, nextCount - 1);
      liked = false;
    } else {
      this.ctx.storage.sql.exec(
        'INSERT INTO comment_likes (comment_id, user_id, created_at) VALUES (?, ?, ?)',
        commentId,
        userId,
        now
      );
      nextCount += 1;
      liked = true;
    }

    this.ctx.storage.sql.exec(
      'UPDATE movie_comments SET likes_count = ? WHERE id = ?',
      nextCount,
      commentId
    );

    return { ok: true, liked, likesCount: nextCount };
  }

  async deleteComment({ commentId, userId }) {
    const row = this.ctx.storage.sql
      .exec('SELECT id, user_id FROM movie_comments WHERE id = ?', commentId)
      .toArray()[0];

    if (!row) {
      return { ok: false, status: 404, error: 'Không tìm thấy bình luận' };
    }
    if (String(row.user_id) !== userId) {
      return { ok: false, status: 403, error: 'Bạn không có quyền xóa bình luận này' };
    }

    this.ctx.storage.sql.exec('DELETE FROM comment_likes WHERE comment_id = ?', commentId);
    this.ctx.storage.sql.exec(
      'DELETE FROM movie_comments WHERE id = ? AND user_id = ?',
      commentId,
      userId
    );
    return { ok: true };
  }
}
