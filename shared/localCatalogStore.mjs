import { normalizeTitleKey } from './upstreamSources.mjs';

const moviesBySlug = new Map();
const episodesBySlug = new Map(); // slug -> { [source]: servers[] }
const sourceDomains = new Map();
let lastSync = null;
let activeJob = null;

function mergeSources(existing = {}, incoming = {}) {
  const out = { ...(existing && typeof existing === 'object' ? existing : {}) };
  if (incoming && typeof incoming === 'object') {
    for (const [key, val] of Object.entries(incoming)) {
      if (val && typeof val === 'object') {
        out[key] = { ...(out[key] || {}), ...val };
      }
    }
  }
  return out;
}

function unionLists(existing = [], incoming = []) {
  return Array.from(new Set([...(existing || []), ...(incoming || [])].filter(Boolean)));
}

function parseModifiedTs(movie) {
  const raw = movie?.modified?.time;
  if (raw) {
    const t = Date.parse(String(raw));
    if (Number.isFinite(t) && t > 0) return t;
  }
  return Date.now();
}

function findExistingSlug(movie) {
  if (!movie) return '';
  if (movie.slug && moviesBySlug.has(movie.slug)) return movie.slug;

  const imdbId = String(movie?.imdb?.id || '').trim().toLowerCase();
  const tmdbId = String(movie?.tmdb?.id || '').trim();
  const origKey = normalizeTitleKey(movie?.origin_name);
  const year = Number(movie?.year) || 0;

  for (const [slug, existing] of moviesBySlug) {
    const exImdb = String(existing?.imdb?.id || '').trim().toLowerCase();
    if (imdbId && exImdb && imdbId === exImdb) return slug;
    const exTmdb = String(existing?.tmdb?.id || '').trim();
    if (tmdbId && exTmdb && tmdbId === exTmdb) return slug;
    if (origKey && origKey.length >= 3 && year && Number(existing.year) === year) {
      if (normalizeTitleKey(existing.origin_name) === origKey) return slug;
    }
  }
  return '';
}

function upsertOne(movie, { detailObj = null, detailUpdatedAt = 0, forceSlug = '' } = {}) {
  const slug = String(forceSlug || movie?.slug || '').trim();
  if (!slug || !movie) return '';

  const now = Date.now();
  const existingSlug = findExistingSlug({ ...movie, slug });
  if (!existingSlug) {
    const entry = {
      ...movie,
      slug,
      lists: unionLists([], movie.lists),
      sources: mergeSources({}, movie.sources),
      primary_source: String(movie.primary_source || 'phimapi'),
      _modifiedTs: parseModifiedTs(movie),
      _detailUpdatedAt: detailObj ? detailUpdatedAt || now : 0,
    };
    moviesBySlug.set(slug, entry);
    return slug;
  }

  const existing = moviesBySlug.get(existingSlug);
  const isIncomingHhpanda = movie.primary_source === 'hhpanda';
  const isExistingHhpanda = existing.primary_source === 'hhpanda';
  const nextPrimary = isIncomingHhpanda
    ? 'hhpanda'
    : isExistingHhpanda
      ? 'hhpanda'
      : existing.primary_source || movie.primary_source || 'phimapi';

  const quality =
    /\b4k\b/i.test(String(existing.quality || '')) || /\b4k\b/i.test(String(movie.quality || ''))
      ? '4K'
      : isIncomingHhpanda && movie.quality
        ? movie.quality
        : movie.quality || existing.quality;

  const updated = {
    ...existing,
    ...(detailObj ? detailObj : {}),
    slug: existingSlug,
    name: (isIncomingHhpanda ? movie.name : existing.name) || movie.name || existing.name,
    origin_name: existing.origin_name || movie.origin_name || '',
    type: isIncomingHhpanda || isExistingHhpanda ? 'hoathinh' : existing.type || movie.type || '',
    year: Number(existing.year) || Number(movie.year) || undefined,
    quality,
    episode_current: isIncomingHhpanda
      ? movie.episode_current || existing.episode_current
      : isExistingHhpanda
        ? existing.episode_current || movie.episode_current
        : movie.episode_current || existing.episode_current,
    poster_url:
      (isIncomingHhpanda && movie.poster_url) || existing.poster_url || movie.poster_url || '',
    thumb_url:
      (isIncomingHhpanda && movie.thumb_url) || existing.thumb_url || movie.thumb_url || '',
    category:
      Array.isArray(movie.category) && movie.category.length > 0
        ? movie.category
        : existing.category || [],
    country:
      Array.isArray(movie.country) && movie.country.length > 0
        ? movie.country
        : existing.country || [],
    lists: unionLists(existing.lists, movie.lists),
    primary_source: nextPrimary,
    sources: mergeSources(existing.sources, movie.sources),
    _modifiedTs: Math.max(existing._modifiedTs || 0, parseModifiedTs(movie)),
    _detailUpdatedAt: detailObj ? detailUpdatedAt || now : existing._detailUpdatedAt || 0,
  };
  moviesBySlug.set(existingSlug, updated);
  return existingSlug;
}

function stripInternal(entry) {
  const { _modifiedTs, _detailUpdatedAt, ...rest } = entry;
  return { ...rest };
}

export const localCatalogStore = {
  async upsertMovies({ movies = [] }) {
    let upserted = 0;
    for (const m of movies) {
      if (upsertOne(m)) upserted += 1;
    }
    return { upserted };
  },

  async getMovieBySlug({ slug }) {
    const entry = moviesBySlug.get(String(slug || '').trim());
    return entry ? stripInternal(entry) : null;
  },

  async getMovieDetail({ slug }) {
    const clean = String(slug || '').trim();
    const entry = moviesBySlug.get(clean);
    if (!entry) return null;
    return {
      movie: stripInternal(entry),
      sources: { ...(entry.sources || {}) },
      primarySource: entry.primary_source || 'phimapi',
      episodesBySource: { ...(episodesBySlug.get(clean) || {}) },
      detailUpdatedAt: entry._detailUpdatedAt || 0,
    };
  },

  async saveMovieDetail({ slug, movie, sources = {}, episodesBySource = {} }) {
    const clean = String(slug || movie?.slug || '').trim();
    if (!clean || !movie) return { ok: false };
    const canonicalSlug =
      upsertOne(
        { ...movie, slug: clean, sources: mergeSources(movie.sources, sources) },
        { detailObj: movie, detailUpdatedAt: Date.now(), forceSlug: clean }
      ) || clean;
    const prev = episodesBySlug.get(canonicalSlug) || {};
    episodesBySlug.set(canonicalSlug, { ...prev, ...episodesBySource });
    return { ok: true };
  },

  async searchMovies({ q = '', page = 1, limit = 48, year = '' }) {
    const safePage = Math.max(1, Number(page) || 1);
    const safeLimit = Math.min(48, Math.max(1, Number(limit) || 24));
    const yearNum = /^(19|20)\d{2}$/.test(String(year || '').trim()) ? Number(year) : 0;
    const tokens = normalizeTitleKey(q).split(/\s+/).filter(Boolean);
    const rawLower = String(q || '').trim().toLowerCase();

    const matched = [];
    for (const entry of moviesBySlug.values()) {
      if (yearNum > 0 && Number(entry.year) !== yearNum) continue;
      if (tokens.length > 0) {
        const hay = `${normalizeTitleKey(entry.name)} ${normalizeTitleKey(entry.origin_name)} ${String(entry.slug).replace(/-/g, ' ')}`;
        if (!tokens.every((t) => hay.includes(t))) continue;
      } else if (rawLower) {
        const hay = `${String(entry.name || '').toLowerCase()} ${String(entry.origin_name || '').toLowerCase()}`;
        if (!hay.includes(rawLower)) continue;
      }
      matched.push(entry);
    }

    matched.sort((a, b) => {
      const ha = a.primary_source === 'hhpanda' ? 0 : 1;
      const hb = b.primary_source === 'hhpanda' ? 0 : 1;
      if (ha !== hb) return ha - hb;
      return (b._modifiedTs || 0) - (a._modifiedTs || 0);
    });

    const totalItems = matched.length;
    const offset = (safePage - 1) * safeLimit;
    return {
      items: matched.slice(offset, offset + safeLimit).map(stripInternal),
      pagination: {
        totalItems,
        totalItemsPerPage: safeLimit,
        currentPage: safePage,
        totalPages: Math.max(1, Math.ceil(totalItems / safeLimit)),
      },
    };
  },

  async queryCatalog({
    list = '',
    category = '',
    country = '',
    year = '',
    sortField = 'modified.time',
    sortType = 'desc',
    sortLang = '',
    source = '',
    page = 1,
    limit = 24,
  } = {}) {
    const safePage = Math.max(1, Number(page) || 1);
    const safeLimit = Math.min(64, Math.max(1, Number(limit) || 24));
    const yearNum = /^(19|20)\d{2}$/.test(String(year || '').trim()) ? Number(year) : 0;
    const isDonghua = source === 'hhpanda' || (list === 'hoat-hinh' && country === 'trung-quoc');

    const matched = [];
    for (const entry of moviesBySlug.values()) {
      if (isDonghua) {
        if (entry.primary_source !== 'hhpanda') continue;
      } else {
        if (list) {
          if (list === '4k') {
            if (entry.quality !== '4K' && !(entry.lists || []).includes('4k')) continue;
          } else if (!(entry.lists || []).includes(list)) continue;
        }
        if (country && !(entry.country || []).some((c) => c.slug === country)) continue;
      }
      if (category && !(entry.category || []).some((c) => c.slug === category)) continue;
      if (yearNum > 0 && Number(entry.year) !== yearNum) continue;
      if (sortLang === 'thuyet-minh' && !String(entry.lang || '').toLowerCase().includes('thuyết minh')) continue;
      if (sortLang === 'long-tieng' && !String(entry.lang || '').toLowerCase().includes('lồng tiếng')) continue;
      if (sortLang === 'vietsub' && !String(entry.lang || '').toLowerCase().includes('vietsub')) continue;
      matched.push(entry);
    }

    const dir = String(sortType).toLowerCase() === 'asc' ? 1 : -1;
    matched.sort((a, b) => {
      if (sortField === 'year') {
        const dy = ((Number(a.year) || 0) - (Number(b.year) || 0)) * dir;
        if (dy !== 0) return dy;
      }
      return ((a._modifiedTs || 0) - (b._modifiedTs || 0)) * (sortField === 'year' ? -1 : dir);
    });

    const totalItems = matched.length;
    const offset = (safePage - 1) * safeLimit;
    return {
      items: matched.slice(offset, offset + safeLimit).map(stripInternal),
      pagination: {
        totalItems,
        totalItemsPerPage: safeLimit,
        currentPage: safePage,
        totalPages: Math.max(1, Math.ceil(totalItems / safeLimit)),
      },
    };
  },

  async getAllSourceDomains() {
    return Object.fromEntries(sourceDomains.entries());
  },

  async getSourceDomain({ source }) {
    return sourceDomains.get(String(source || '')) || null;
  },

  async saveSourceDomain({ source, activeBase = '', candidates = [], ok = false }) {
    const src = String(source || '').trim();
    const prev = sourceDomains.get(src);
    const now = Date.now();
    const next = {
      source: src,
      activeBase: activeBase || prev?.activeBase || '',
      candidates: Array.from(new Set([...(prev?.candidates || []), ...(candidates || [])].filter(Boolean))),
      lastCheckedAt: now,
      lastOkAt: ok ? now : prev?.lastOkAt || 0,
      failCount: ok ? 0 : (prev?.failCount || 0) + 1,
    };
    sourceDomains.set(src, next);
    return { ok: true, activeBase: next.activeBase, candidates: next.candidates };
  },

  async getSyncStatus() {
    let donghuaMovies = 0;
    for (const m of moviesBySlug.values()) {
      if (m.primary_source === 'hhpanda') donghuaMovies += 1;
    }
    return {
      totalMovies: moviesBySlug.size,
      donghuaMovies,
      cachedEpisodeRows: episodesBySlug.size,
      activeJob,
      lastSync,
      domains: await this.getAllSourceDomains(),
    };
  },

  async startSyncJob({ mode = 'nightly' } = {}) {
    activeJob = { mode, startedAt: Date.now() };
    lastSync = { mode, startedAt: Date.now(), completedAt: Date.now(), upserted: 0 };
    activeJob = null;
    return { ok: true, mode };
  },
};
