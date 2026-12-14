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

const viewers = new Map();
const activeSessions = new Map();
const movieViews = new Map();
const dailyViews = new Map();
let totalViews = 0;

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

    const existingViewer = viewers.get(viewerId);
    if (!existingViewer) {
      viewers.set(viewerId, { firstSeen: now, lastSeen: now });
    } else {
      existingViewer.lastSeen = now;
    }

    const todayKey = getVnDateKey(now);

    if (isNewView) {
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
    } else {
      const prevMovie = movieViews.get(slug);
      if (prevMovie) {
        if (title) prevMovie.title = title;
        if (thumbUrl) prevMovie.thumbUrl = thumbUrl;
        prevMovie.lastWatched = now;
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
};
