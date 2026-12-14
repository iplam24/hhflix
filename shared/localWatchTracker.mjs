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

const viewers = new Map();
const activeSessions = new Map();
const movieViews = new Map();
const dailyViews = new Map();
let totalViews = 0;

// Local dev community maps
const usersById = new Map();
const usersByLower = new Map();
const authSessions = new Map();
const movieRatings = new Map(); // slug -> Map(userId -> { score, updatedAt })
const movieComments = new Map(); // commentId -> commentObj
const commentLikes = new Map(); // commentId -> Set(userId)
const commentCooldowns = new Map(); // userId -> timestamp

function pruneStaleSessions(now) {
  const cutoff = now - SESSION_TTL_MS;
  for (const [sid, session] of activeSessions) {
    if (!session || session.lastPing < cutoff) {
      activeSessions.delete(sid);
    }
  }
}

function getDistinctWatchingCount(filterSlug = '') {
  const seen = new Set();
  for (const session of activeSessions.values()) {
    if (!filterSlug || session.slug === filterSlug) {
      seen.add(session.viewerId);
    }
  }
  return seen.size;
}

export const localWatchTracker = {
  async ping({ sessionId, viewerId, slug, title, episode, thumbUrl, isNewView }) {
    const now = Date.now();
    pruneStaleSessions(now);
    const todayKey = getVnDateKey(now);

    if (isNewView) {
      const existingViewer = viewers.get(viewerId);
      if (!existingViewer) {
        viewers.set(viewerId, { firstSeen: now, lastSeen: now });
      } else {
        existingViewer.lastSeen = now;
      }

      totalViews += 1;
      dailyViews.set(todayKey, (dailyViews.get(todayKey) || 0) + 1);

      const cutoffDateKey = getVnDateKey(now, DAILY_RETENTION_DAYS);
      for (const key of dailyViews.keys()) {
        if (key < cutoffDateKey) {
          dailyViews.delete(key);
        }
      }

      const prevMovie = movieViews.get(slug);
      movieViews.set(slug, {
        slug,
        title: title || prevMovie?.title || slug,
        thumbUrl: thumbUrl || prevMovie?.thumbUrl || '',
        views: (prevMovie?.views || 0) + 1,
        lastWatched: now,
      });

      if (movieViews.size > MAX_MOVIE_ROWS) {
        const sorted = Array.from(movieViews.values()).sort(
          (a, b) => a.views - b.views || a.lastWatched - b.lastWatched
        );
        const excess = movieViews.size - MAX_MOVIE_ROWS;
        for (let i = 0; i < excess; i += 1) {
          movieViews.delete(sorted[i].slug);
        }
      }
    }

    activeSessions.set(sessionId, {
      sessionId,
      viewerId,
      slug,
      title: title || slug,
      episode: episode || '',
      thumbUrl: thumbUrl || '',
      lastPing: now,
    });

    const movieEntry = movieViews.get(slug);

    return {
      watchingNow: getDistinctWatchingCount(),
      totalViewers: viewers.size,
      totalViews,
      todayViews: dailyViews.get(todayKey) || 0,
      movieWatching: getDistinctWatchingCount(slug),
      movieViews: movieEntry ? movieEntry.views : 0,
      updatedAt: now,
    };
  },

  async leave({ sessionId }) {
    if (sessionId) {
      activeSessions.delete(sessionId);
    }
    return { ok: true };
  },

  async getStats({ slug = '' } = {}) {
    const now = Date.now();
    pruneStaleSessions(now);
    const todayKey = getVnDateKey(now);

    const byMovieActive = new Map();
    for (const session of activeSessions.values()) {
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

    const topWatchedMovies = Array.from(movieViews.values())
      .filter((item) => item.views > 0)
      .sort((a, b) => b.views - a.views || b.lastWatched - a.lastWatched)
      .slice(0, 6)
      .map(({ slug: s, title, thumbUrl, views }) => ({
        slug: s,
        title,
        thumbUrl,
        views,
      }));

    const base = {
      watchingNow: getDistinctWatchingCount(),
      totalViewers: viewers.size,
      totalViews,
      todayViews: dailyViews.get(todayKey) || 0,
      watchingMovies,
      topWatchedMovies,
      updatedAt: now,
    };

    if (slug) {
      const movieEntry = movieViews.get(slug);
      return {
        ...base,
        movieWatching: getDistinctWatchingCount(slug),
        movieViews: movieEntry ? movieEntry.views : 0,
      };
    }

    return base;
  },

  async registerUser({ id, username, displayName, passwordHash, avatarColor, tokenHash, expiresAt }) {
    const now = Date.now();
    const usernameLower = username.toLowerCase();
    if (usersByLower.has(usernameLower)) {
      return { ok: false, status: 409, error: 'Tên đăng nhập đã tồn tại' };
    }

    const userRecord = {
      id,
      username,
      displayName,
      passwordHash,
      avatarColor,
      createdAt: now,
    };
    usersById.set(id, userRecord);
    usersByLower.set(usernameLower, userRecord);
    authSessions.set(tokenHash, { userId: id, expiresAt, createdAt: now });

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
  },

  async getUserByUsername({ username }) {
    const found = usersByLower.get(String(username || '').toLowerCase());
    if (!found) return null;
    return { ...found };
  },

  async createAuthSession({ userId, tokenHash, expiresAt }) {
    const now = Date.now();
    for (const [k, s] of authSessions) {
      if (s.expiresAt < now) authSessions.delete(k);
    }
    authSessions.set(tokenHash, { userId, expiresAt, createdAt: now });
    return { ok: true };
  },

  async getSessionUser({ tokenHash }) {
    if (!tokenHash) return null;
    const now = Date.now();
    const sess = authSessions.get(tokenHash);
    if (!sess || sess.expiresAt <= now) {
      if (sess) authSessions.delete(tokenHash);
      return null;
    }
    const user = usersById.get(sess.userId);
    if (!user) return null;
    return {
      id: user.id,
      username: user.username,
      displayName: user.displayName,
      avatarColor: user.avatarColor,
      createdAt: user.createdAt,
    };
  },

  async deleteAuthSession({ tokenHash }) {
    if (tokenHash) {
      authSessions.delete(tokenHash);
    }
    return { ok: true };
  },

  async getRatingSummary({ slug, userId = '' }) {
    const map = movieRatings.get(slug);
    const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    let ratingCount = 0;
    let totalScore = 0;
    let userScore = null;

    if (map) {
      for (const [uid, entry] of map) {
        if (entry.score >= 1 && entry.score <= 5) {
          distribution[entry.score] += 1;
          ratingCount += 1;
          totalScore += entry.score;
          if (userId && uid === userId) {
            userScore = entry.score;
          }
        }
      }
    }

    return {
      avgScore: ratingCount > 0 ? Math.round((totalScore / ratingCount) * 10) / 10 : 0,
      ratingCount,
      distribution,
      userScore,
    };
  },

  async setMovieRating({ slug, userId, score }) {
    let map = movieRatings.get(slug);
    if (!map) {
      map = new Map();
      movieRatings.set(slug, map);
    }
    if (score === 0) {
      map.delete(userId);
    } else {
      map.set(userId, { score, updatedAt: Date.now() });
    }
    return this.getRatingSummary({ slug, userId });
  },

  async getComments({ slug, userId = '', sort = 'newest', limit = 20, offset = 0 }) {
    const safeLimit = Math.min(50, Math.max(1, Number(limit) || 20));
    const safeOffset = Math.max(0, Number(offset) || 0);

    const matching = Array.from(movieComments.values()).filter((c) => c.slug === slug);
    matching.sort((a, b) =>
      sort === 'top'
        ? b.likesCount - a.likesCount || b.createdAt - a.createdAt
        : b.createdAt - a.createdAt
    );

    const total = matching.length;
    const slice = matching.slice(safeOffset, safeOffset + safeLimit).map((c) => {
      const likedSet = commentLikes.get(c.id);
      return {
        ...c,
        likedByMe: Boolean(userId && likedSet && likedSet.has(userId)),
        isOwner: Boolean(userId && c.userId === userId),
      };
    });

    return {
      items: slice,
      total,
      hasMore: safeOffset + slice.length < total,
    };
  },

  async addComment({ id, slug, user, episodeName, content }) {
    const now = Date.now();
    const lastTs = commentCooldowns.get(user.id) || 0;
    if (now - lastTs < COMMENT_COOLDOWN_MS) {
      return {
        ok: false,
        status: 429,
        error: 'Bạn bình luận quá nhanh, vui lòng đợi vài giây rồi thử lại.',
      };
    }
    commentCooldowns.set(user.id, now);

    const item = {
      id,
      slug,
      userId: user.id,
      username: user.username,
      displayName: user.displayName,
      avatarColor: user.avatarColor,
      episodeName: episodeName || '',
      content,
      likesCount: 0,
      createdAt: now,
    };
    movieComments.set(id, item);

    return {
      ok: true,
      comment: {
        ...item,
        likedByMe: false,
        isOwner: true,
      },
    };
  },

  async toggleCommentLike({ commentId, userId }) {
    const comment = movieComments.get(commentId);
    if (!comment) {
      return { ok: false, status: 404, error: 'Không tìm thấy bình luận' };
    }
    let set = commentLikes.get(commentId);
    if (!set) {
      set = new Set();
      commentLikes.set(commentId, set);
    }

    let liked = false;
    if (set.has(userId)) {
      set.delete(userId);
      comment.likesCount = Math.max(0, comment.likesCount - 1);
      liked = false;
    } else {
      set.add(userId);
      comment.likesCount += 1;
      liked = true;
    }

    return { ok: true, liked, likesCount: comment.likesCount };
  },

  async deleteComment({ commentId, userId }) {
    const comment = movieComments.get(commentId);
    if (!comment) {
      return { ok: false, status: 404, error: 'Không tìm thấy bình luận' };
    }
    if (comment.userId !== userId) {
      return { ok: false, status: 403, error: 'Bạn không có quyền xóa bình luận này' };
    }
    movieComments.delete(commentId);
    commentLikes.delete(commentId);
    return { ok: true };
  },
};
