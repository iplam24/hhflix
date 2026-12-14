import { DurableObject } from 'cloudflare:workers';

const SESSION_TTL_MS = 65 * 1000;
const DAILY_RETENTION_DAYS = 45;
const MAX_MOVIE_ROWS = 2000;
const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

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
    this.ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS viewers (
          viewer_id TEXT PRIMARY KEY,
          first_seen INTEGER NOT NULL,
          last_seen INTEGER NOT NULL
        )
      `);
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS active_sessions (
          session_id TEXT PRIMARY KEY,
          viewer_id TEXT NOT NULL,
          slug TEXT NOT NULL,
          title TEXT NOT NULL,
          episode TEXT NOT NULL,
          thumb_url TEXT NOT NULL,
          last_ping INTEGER NOT NULL
        )
      `);
      this.ctx.storage.sql.exec(
        'CREATE INDEX IF NOT EXISTS idx_active_sessions_ping ON active_sessions (last_ping)'
      );
      this.ctx.storage.sql.exec(
        'CREATE INDEX IF NOT EXISTS idx_active_sessions_slug ON active_sessions (slug)'
      );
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
    });
  }

  _pruneStaleSessions(now) {
    this.ctx.storage.sql.exec('DELETE FROM active_sessions WHERE last_ping < ?', now - SESSION_TTL_MS);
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
    const watchingRow = this.ctx.storage.sql
      .exec('SELECT COUNT(DISTINCT viewer_id) AS cnt FROM active_sessions WHERE slug = ?', slug)
      .toArray()[0];
    const viewsRow = this.ctx.storage.sql
      .exec('SELECT views FROM movie_views WHERE slug = ?', slug)
      .toArray()[0];
    return {
      movieWatching: watchingRow ? Number(watchingRow.cnt) || 0 : 0,
      movieViews: viewsRow ? Number(viewsRow.views) || 0 : 0,
    };
  }

  async ping({ sessionId, viewerId, slug, title, episode, thumbUrl, isNewView }) {
    const now = Date.now();
    this._pruneStaleSessions(now);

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

    const todayKey = getVnDateKey(now);

    if (isNewView) {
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
    } else {
      // Ensure movie_views row metadata stays fresh if it already exists
      this.ctx.storage.sql.exec(
        `UPDATE movie_views
         SET title = CASE WHEN ? != '' THEN ? ELSE title END,
             thumb_url = CASE WHEN ? != '' THEN ? ELSE thumb_url END,
             last_watched = ?
         WHERE slug = ?`,
        title || '',
        title || '',
        thumbUrl || '',
        thumbUrl || '',
        now,
        slug
      );
    }

    this.ctx.storage.sql.exec(
      `INSERT INTO active_sessions (session_id, viewer_id, slug, title, episode, thumb_url, last_ping)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(session_id) DO UPDATE SET
         viewer_id = excluded.viewer_id,
         slug = excluded.slug,
         title = excluded.title,
         episode = excluded.episode,
         thumb_url = excluded.thumb_url,
         last_ping = excluded.last_ping`,
      sessionId,
      viewerId,
      slug,
      title || slug,
      episode || '',
      thumbUrl || '',
      now
    );

    const watchingRow = this.ctx.storage.sql
      .exec('SELECT COUNT(DISTINCT viewer_id) AS cnt FROM active_sessions')
      .toArray()[0];
    const todayRow = this.ctx.storage.sql
      .exec('SELECT views FROM daily_views WHERE date_key = ?', todayKey)
      .toArray()[0];
    const { movieWatching, movieViews } = this._getMovieCounts(slug);

    return {
      watchingNow: watchingRow ? Number(watchingRow.cnt) || 0 : 0,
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
      this.ctx.storage.sql.exec('DELETE FROM active_sessions WHERE session_id = ?', sessionId);
    }
    return { ok: true };
  }

  async getStats({ slug = '' } = {}) {
    const now = Date.now();
    this._pruneStaleSessions(now);
    const todayKey = getVnDateKey(now);

    const watchingRow = this.ctx.storage.sql
      .exec('SELECT COUNT(DISTINCT viewer_id) AS cnt FROM active_sessions')
      .toArray()[0];
    const todayRow = this.ctx.storage.sql
      .exec('SELECT views FROM daily_views WHERE date_key = ?', todayKey)
      .toArray()[0];

    const watchingMovies = this.ctx.storage.sql
      .exec(
        `SELECT slug, MAX(title) AS title, MAX(thumb_url) AS thumb_url,
                COUNT(DISTINCT viewer_id) AS viewers, MAX(last_ping) AS last_ping
         FROM active_sessions
         GROUP BY slug
         ORDER BY viewers DESC, last_ping DESC
         LIMIT 8`
      )
      .toArray()
      .map((row) => ({
        slug: String(row.slug || ''),
        title: String(row.title || row.slug || ''),
        thumbUrl: String(row.thumb_url || ''),
        viewers: Number(row.viewers) || 0,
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
      watchingNow: watchingRow ? Number(watchingRow.cnt) || 0 : 0,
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
}
