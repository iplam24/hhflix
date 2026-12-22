import { DurableObject } from 'cloudflare:workers';
import {
  discoverAllSources,
  fetchHhpandaCatalogPageRaw,
  fetchHhpandaDetailRawByIdDirect,
  fetchHhpandaDetailRawBySlugDirect,
  fetchPhimApiDetailRawDirect,
  fetchPhimApiLatestPageRaw,
  fetchVsmovDetailRawDirect,
  fetchVsmovListPageRaw,
  isChineseDonghua,
  normalizeTitleKey,
} from '../shared/upstreamSources.mjs';

const ALARM_STEP_DELAY_MS = 4000;
const STALE_DETAIL_REFRESH_MS = 12 * 60 * 60 * 1000;
const MAX_BACKFILL_PAGES = 120;

function safeJsonParse(raw, fallback) {
  if (!raw || typeof raw !== 'string') return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function parseModifiedTs(movie) {
  const raw = movie?.modified?.time;
  if (raw) {
    const t = Date.parse(String(raw));
    if (Number.isFinite(t) && t > 0) return t;
  }
  return Date.now();
}

function truncateUtf8Bytes(str, maxBytes = 40) {
  const encoder = new TextEncoder();
  const s = String(str || '').trim();
  if (encoder.encode(s).length <= maxBytes) return s;
  let out = '';
  for (const ch of s) {
    if (encoder.encode(out + ch).length > maxBytes) break;
    out += ch;
  }
  return out;
}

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
  const set = new Set();
  if (Array.isArray(existing)) {
    for (const item of existing) if (item) set.add(String(item));
  }
  if (Array.isArray(incoming)) {
    for (const item of incoming) if (item) set.add(String(item));
  }
  return Array.from(set);
}

function buildMovieFromRow(row) {
  const detail = safeJsonParse(row.detail_json, null);
  const categories = safeJsonParse(row.categories_json, []);
  const countries = safeJsonParse(row.countries_json, []);
  const lists = safeJsonParse(row.lists_json, []);
  const sources = safeJsonParse(row.sources_json, {});

  const base = {
    ...(detail && typeof detail === 'object' ? detail : {}),
    _id: detail?._id || String(row.slug),
    slug: String(row.slug),
    name: String(row.name || ''),
    origin_name: String(row.origin_name || ''),
    type: String(row.type || ''),
    year: row.year ? Number(row.year) : undefined,
    quality: String(row.quality || '') || undefined,
    lang: String(row.lang || '') || undefined,
    episode_current: String(row.episode_current || '') || undefined,
    poster_url: String(row.poster_url || ''),
    thumb_url: String(row.thumb_url || ''),
    category: categories,
    country: countries,
    lists,
    primary_source: String(row.primary_source || ''),
    sources,
    modified: row.modified_ts ? { time: new Date(Number(row.modified_ts)).toISOString() } : undefined,
  };

  if (row.tmdb_id && !base.tmdb?.id) {
    base.tmdb = { ...(base.tmdb || {}), id: String(row.tmdb_id) };
  }
  if (row.imdb_id && !base.imdb?.id) {
    base.imdb = { ...(base.imdb || {}), id: String(row.imdb_id) };
  }
  return base;
}

function buildSearchText(movie) {
  const parts = [
    normalizeTitleKey(movie?.name),
    normalizeTitleKey(movie?.origin_name),
    String(movie?.slug || '').replace(/-/g, ' '),
  ];
  return parts.filter(Boolean).join(' ').slice(0, 300);
}

export class CatalogDO extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.ctx.blockConcurrencyWhile(async () => {
      const sql = this.ctx.storage.sql;
      sql.exec(`
        CREATE TABLE IF NOT EXISTS movies (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          slug TEXT NOT NULL UNIQUE,
          name TEXT NOT NULL DEFAULT '',
          origin_name TEXT NOT NULL DEFAULT '',
          search_text TEXT NOT NULL DEFAULT '',
          type TEXT NOT NULL DEFAULT '',
          year INTEGER NOT NULL DEFAULT 0,
          quality TEXT NOT NULL DEFAULT '',
          lang TEXT NOT NULL DEFAULT '',
          episode_current TEXT NOT NULL DEFAULT '',
          poster_url TEXT NOT NULL DEFAULT '',
          thumb_url TEXT NOT NULL DEFAULT '',
          tmdb_id TEXT NOT NULL DEFAULT '',
          imdb_id TEXT NOT NULL DEFAULT '',
          categories_json TEXT NOT NULL DEFAULT '[]',
          countries_json TEXT NOT NULL DEFAULT '[]',
          lists_json TEXT NOT NULL DEFAULT '[]',
          primary_source TEXT NOT NULL DEFAULT 'phimapi',
          sources_json TEXT NOT NULL DEFAULT '{}',
          detail_json TEXT NOT NULL DEFAULT '',
          detail_updated_at INTEGER NOT NULL DEFAULT 0,
          modified_ts INTEGER NOT NULL DEFAULT 0,
          updated_at INTEGER NOT NULL DEFAULT 0
        )
      `);
      sql.exec(`
        CREATE VIRTUAL TABLE IF NOT EXISTS movies_fts USING fts5(
          name,
          origin_name,
          search_text,
          tokenize='unicode61 remove_diacritics 2'
        )
      `);
      sql.exec(`
        CREATE TABLE IF NOT EXISTS movie_episodes (
          slug TEXT NOT NULL,
          source TEXT NOT NULL,
          servers_json TEXT NOT NULL,
          updated_at INTEGER NOT NULL,
          PRIMARY KEY (slug, source)
        )
      `);
      sql.exec(`
        CREATE TABLE IF NOT EXISTS source_domains (
          source TEXT PRIMARY KEY,
          active_base TEXT NOT NULL DEFAULT '',
          candidates_json TEXT NOT NULL DEFAULT '[]',
          last_checked_at INTEGER NOT NULL DEFAULT 0,
          last_ok_at INTEGER NOT NULL DEFAULT 0,
          fail_count INTEGER NOT NULL DEFAULT 0
        )
      `);
      sql.exec(`
        CREATE TABLE IF NOT EXISTS sync_state (
          key TEXT PRIMARY KEY,
          value_json TEXT NOT NULL,
          updated_at INTEGER NOT NULL
        )
      `);
      sql.exec('CREATE INDEX IF NOT EXISTS idx_movies_modified ON movies (modified_ts DESC)');
      sql.exec('CREATE INDEX IF NOT EXISTS idx_movies_year_mod ON movies (year DESC, modified_ts DESC)');
      sql.exec('CREATE INDEX IF NOT EXISTS idx_movies_primary_src ON movies (primary_source, modified_ts DESC)');
      sql.exec('CREATE INDEX IF NOT EXISTS idx_movies_tmdb ON movies (tmdb_id)');
      sql.exec('CREATE INDEX IF NOT EXISTS idx_movies_imdb ON movies (imdb_id)');
      sql.exec('CREATE INDEX IF NOT EXISTS idx_movies_detail_upd ON movies (detail_updated_at ASC)');
    });
  }

  _getSyncState(key, fallback = null) {
    const row = this.ctx.storage.sql
      .exec('SELECT value_json FROM sync_state WHERE key = ?', key)
      .toArray()[0];
    return row ? safeJsonParse(row.value_json, fallback) : fallback;
  }

  _setSyncState(key, value) {
    this.ctx.storage.sql.exec(
      `INSERT INTO sync_state (key, value_json, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET
         value_json = excluded.value_json,
         updated_at = excluded.updated_at`,
      key,
      JSON.stringify(value),
      Date.now()
    );
  }

  _deleteSyncState(key) {
    this.ctx.storage.sql.exec('DELETE FROM sync_state WHERE key = ?', key);
  }

  _syncFts(rowid, name, originName, searchText) {
    const sql = this.ctx.storage.sql;
    sql.exec('DELETE FROM movies_fts WHERE rowid = ?', rowid);
    sql.exec(
      'INSERT INTO movies_fts (rowid, name, origin_name, search_text) VALUES (?, ?, ?, ?)',
      rowid,
      name || '',
      originName || '',
      searchText || ''
    );
  }

  _findExistingRow(movie) {
    const sql = this.ctx.storage.sql;
    const slug = String(movie?.slug || '').trim();
    if (slug) {
      const bySlug = sql.exec('SELECT * FROM movies WHERE slug = ?', slug).toArray()[0];
      if (bySlug) return bySlug;
    }

    const imdbId = String(movie?.imdb?.id || '').trim().toLowerCase();
    if (imdbId) {
      const byImdb = sql.exec('SELECT * FROM movies WHERE imdb_id = ? LIMIT 1', imdbId).toArray()[0];
      if (byImdb) return byImdb;
    }

    const tmdbId = String(movie?.tmdb?.id || '').trim();
    if (tmdbId) {
      const byTmdb = sql.exec('SELECT * FROM movies WHERE tmdb_id = ? LIMIT 1', tmdbId).toArray()[0];
      if (byTmdb) return byTmdb;
    }

    const origKey = normalizeTitleKey(movie?.origin_name);
    const year = Number(movie?.year) || 0;
    if (origKey && origKey.length >= 3) {
      const candidates = year
        ? sql
            .exec('SELECT * FROM movies WHERE year = ? AND origin_name != "" LIMIT 200', year)
            .toArray()
        : [];
      for (const cand of candidates) {
        if (normalizeTitleKey(cand.origin_name) === origKey) {
          return cand;
        }
      }
    }

    return null;
  }

  _upsertMovieRow(movie, { detailObj = null, detailUpdatedAt = null, forceSlug = '' } = {}) {
    if (!movie || typeof movie !== 'object') return null;
    const incomingSlug = String(forceSlug || movie.slug || '').trim();
    if (!incomingSlug) return null;

    const sql = this.ctx.storage.sql;
    const now = Date.now();
    const existing = this._findExistingRow({ ...movie, slug: incomingSlug });
    const incomingSrc = String(movie.primary_source || 'phimapi');
    const incomingSources = movie.sources && typeof movie.sources === 'object' ? movie.sources : {};
    const incomingLists = Array.isArray(movie.lists) ? movie.lists : [];
    const incomingYear = Number(movie.year) || 0;
    const incomingModTs = parseModifiedTs(movie);
    const incomingTmdbId = String(movie?.tmdb?.id || '').trim();
    const incomingImdbId = String(movie?.imdb?.id || '').trim().toLowerCase();

    if (!existing) {
      const name = String(movie.name || incomingSlug).trim();
      const originName = String(movie.origin_name || '').trim();
      const searchText = buildSearchText({ ...movie, name, origin_name: originName, slug: incomingSlug });
      const categories = Array.isArray(movie.category) ? movie.category : [];
      const countries = Array.isArray(movie.country) ? movie.country : [];
      const detailJson = detailObj ? JSON.stringify(detailObj) : '';
      const detailTs = detailObj ? detailUpdatedAt || now : 0;

      const inserted = sql
        .exec(
          `INSERT INTO movies (
            slug, name, origin_name, search_text, type, year, quality, lang,
            episode_current, poster_url, thumb_url, tmdb_id, imdb_id,
            categories_json, countries_json, lists_json, primary_source,
            sources_json, detail_json, detail_updated_at, modified_ts, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          RETURNING id, slug`,
          incomingSlug,
          name,
          originName,
          searchText,
          String(movie.type || ''),
          incomingYear,
          String(movie.quality || ''),
          String(movie.lang || ''),
          String(movie.episode_current || ''),
          String(movie.poster_url || ''),
          String(movie.thumb_url || ''),
          incomingTmdbId,
          incomingImdbId,
          JSON.stringify(categories),
          JSON.stringify(countries),
          JSON.stringify(incomingLists),
          incomingSrc,
          JSON.stringify(incomingSources),
          detailJson,
          detailTs,
          incomingModTs,
          now
        )
        .one();

      this._syncFts(Number(inserted.id), name, originName, searchText);
      return String(inserted.slug);
    }

    const existingSources = safeJsonParse(existing.sources_json, {});
    const mergedSources = mergeSources(existingSources, incomingSources);
    const existingLists = safeJsonParse(existing.lists_json, []);
    const mergedLists = unionLists(existingLists, incomingLists);
    const existingCats = safeJsonParse(existing.categories_json, []);
    const mergedCats =
      Array.isArray(movie.category) && movie.category.length > 0 ? movie.category : existingCats;
    const existingCountries = safeJsonParse(existing.countries_json, []);
    const mergedCountries =
      Array.isArray(movie.country) && movie.country.length > 0
        ? movie.country
        : existingCountries;

    const isIncomingHhpanda = incomingSrc === 'hhpanda';
    const isExistingHhpanda = existing.primary_source === 'hhpanda';
    const nextPrimarySource = isIncomingHhpanda
      ? 'hhpanda'
      : isExistingHhpanda
        ? 'hhpanda'
        : String(existing.primary_source || incomingSrc);

    const existingQuality = String(existing.quality || '');
    const incomingQuality = String(movie.quality || '');
    const nextQuality =
      /\b4k\b/i.test(existingQuality) || /\b4k\b/i.test(incomingQuality)
        ? '4K'
        : isIncomingHhpanda && incomingQuality
          ? incomingQuality
          : incomingQuality || existingQuality;

    const nextEpCurrent = isIncomingHhpanda
      ? String(movie.episode_current || existing.episode_current || '')
      : isExistingHhpanda
        ? String(existing.episode_current || movie.episode_current || '')
        : String(movie.episode_current || existing.episode_current || '');

    const nextName = String(
      (isIncomingHhpanda ? movie.name : existing.name) || movie.name || existing.name || existing.slug
    ).trim();
    const nextOriginName = String(existing.origin_name || movie.origin_name || '').trim();
    const nextSearchText = buildSearchText({
      name: nextName,
      origin_name: nextOriginName,
      slug: existing.slug,
    });

    const nextType = isIncomingHhpanda || isExistingHhpanda
      ? 'hoathinh'
      : String(existing.type || movie.type || '');
    const nextYear = Number(existing.year) || incomingYear || 0;
    const nextLang = String(existing.lang || movie.lang || '');
    const nextPoster = String(
      (isIncomingHhpanda && movie.poster_url) ? movie.poster_url : existing.poster_url || movie.poster_url || ''
    );
    const nextThumb = String(
      (isIncomingHhpanda && movie.thumb_url) ? movie.thumb_url : existing.thumb_url || movie.thumb_url || ''
    );
    const nextTmdbId = String(existing.tmdb_id || incomingTmdbId || '');
    const nextImdbId = String(existing.imdb_id || incomingImdbId || '');
    const nextModTs = Math.max(Number(existing.modified_ts) || 0, incomingModTs);

    let nextDetailJson = String(existing.detail_json || '');
    let nextDetailTs = Number(existing.detail_updated_at) || 0;
    if (detailObj) {
      nextDetailJson = JSON.stringify(detailObj);
      nextDetailTs = detailUpdatedAt || now;
    }

    sql.exec(
      `UPDATE movies SET
        name = ?, origin_name = ?, search_text = ?, type = ?, year = ?,
        quality = ?, lang = ?, episode_current = ?, poster_url = ?, thumb_url = ?,
        tmdb_id = ?, imdb_id = ?, categories_json = ?, countries_json = ?,
        lists_json = ?, primary_source = ?, sources_json = ?,
        detail_json = ?, detail_updated_at = ?, modified_ts = ?, updated_at = ?
       WHERE id = ?`,
      nextName,
      nextOriginName,
      nextSearchText,
      nextType,
      nextYear,
      nextQuality,
      nextLang,
      nextEpCurrent,
      nextPoster,
      nextThumb,
      nextTmdbId,
      nextImdbId,
      JSON.stringify(mergedCats),
      JSON.stringify(mergedCountries),
      JSON.stringify(mergedLists),
      nextPrimarySource,
      JSON.stringify(mergedSources),
      nextDetailJson,
      nextDetailTs,
      nextModTs,
      now,
      Number(existing.id)
    );

    this._syncFts(Number(existing.id), nextName, nextOriginName, nextSearchText);
    return String(existing.slug);
  }

  async upsertMovies({ movies = [] }) {
    if (!Array.isArray(movies) || movies.length === 0) return { upserted: 0 };
    let count = 0;
    this.ctx.storage.transactionSync(() => {
      for (const movie of movies) {
        if (this._upsertMovieRow(movie)) count += 1;
      }
    });
    return { upserted: count };
  }

  async getMovieBySlug({ slug }) {
    const clean = String(slug || '').trim();
    if (!clean) return null;
    const row = this.ctx.storage.sql
      .exec('SELECT * FROM movies WHERE slug = ?', clean)
      .toArray()[0];
    return row ? buildMovieFromRow(row) : null;
  }

  async getMovieDetail({ slug }) {
    const clean = String(slug || '').trim();
    if (!clean) return null;
    const row = this.ctx.storage.sql
      .exec('SELECT * FROM movies WHERE slug = ?', clean)
      .toArray()[0];
    if (!row) return null;

    const epRows = this.ctx.storage.sql
      .exec('SELECT source, servers_json, updated_at FROM movie_episodes WHERE slug = ?', clean)
      .toArray();

    const episodesBySource = {};
    for (const er of epRows) {
      episodesBySource[String(er.source)] = safeJsonParse(er.servers_json, []);
    }

    return {
      movie: buildMovieFromRow(row),
      sources: safeJsonParse(row.sources_json, {}),
      primarySource: String(row.primary_source || 'phimapi'),
      episodesBySource,
      detailUpdatedAt: Number(row.detail_updated_at) || 0,
    };
  }

  async saveMovieDetail({ slug, movie, sources = {}, episodesBySource = {} }) {
    const clean = String(slug || movie?.slug || '').trim();
    if (!clean || !movie) return { ok: false };
    const now = Date.now();
    this.ctx.storage.transactionSync(() => {
      const mergedMovie = {
        ...movie,
        slug: clean,
        sources: mergeSources(movie.sources || {}, sources),
      };
      const canonicalSlug =
        this._upsertMovieRow(mergedMovie, {
          detailObj: movie,
          detailUpdatedAt: now,
          forceSlug: clean,
        }) || clean;

      for (const [src, servers] of Object.entries(episodesBySource || {})) {
        if (!Array.isArray(servers)) continue;
        this.ctx.storage.sql.exec(
          `INSERT INTO movie_episodes (slug, source, servers_json, updated_at)
           VALUES (?, ?, ?, ?)
           ON CONFLICT(slug, source) DO UPDATE SET
             servers_json = excluded.servers_json,
             updated_at = excluded.updated_at`,
          canonicalSlug,
          String(src),
          JSON.stringify(servers),
          now
        );
      }
    });
    return { ok: true };
  }

  async searchMovies({ q = '', page = 1, limit = 48, year = '' }) {
    const safePage = Math.max(1, Number(page) || 1);
    const safeLimit = Math.min(48, Math.max(1, Number(limit) || 24));
    const offset = (safePage - 1) * safeLimit;
    const yearNum = /^(19|20)\d{2}$/.test(String(year || '').trim()) ? Number(year) : 0;
    const sql = this.ctx.storage.sql;
    const normalized = normalizeTitleKey(q);
    const tokens = normalized
      .split(/\s+/)
      .map((t) => t.replace(/[^a-z0-9]/g, ''))
      .filter(Boolean)
      .slice(0, 8);

    let rows = [];
    let totalItems = 0;

    if (tokens.length > 0) {
      const matchQuery = tokens.map((t) => `${t}*`).join(' ');
      const whereParts = ['movies_fts MATCH ?'];
      const params = [matchQuery];
      if (yearNum > 0) {
        whereParts.push('m.year = ?');
        params.push(yearNum);
      }
      const whereSql = whereParts.join(' AND ');

      const countRow = sql
        .exec(
          `SELECT COUNT(*) AS cnt
           FROM movies_fts
           JOIN movies m ON m.id = movies_fts.rowid
           WHERE ${whereSql}`,
          ...params
        )
        .toArray()[0];
      totalItems = countRow ? Number(countRow.cnt) || 0 : 0;

      rows = sql
        .exec(
          `SELECT m.*
           FROM movies_fts
           JOIN movies m ON m.id = movies_fts.rowid
           WHERE ${whereSql}
           ORDER BY (CASE WHEN m.primary_source = 'hhpanda' THEN -0.5 ELSE 0 END) + bm25(movies_fts, 3.0, 2.0, 1.0) ASC,
                    m.modified_ts DESC
           LIMIT ? OFFSET ?`,
          ...params,
          safeLimit,
          offset
        )
        .toArray();
    } else if (String(q || '').trim()) {
      // Fallback for non-Latin scripts (CJK, etc.), staying safely under DO SQLite 50-byte LIKE limit
      const safeTerm = truncateUtf8Bytes(String(q).trim(), 40);
      const pattern = `%${safeTerm}%`;
      const whereParts = ['(name LIKE ? OR origin_name LIKE ?)'];
      const params = [pattern, pattern];
      if (yearNum > 0) {
        whereParts.push('year = ?');
        params.push(yearNum);
      }
      const whereSql = whereParts.join(' AND ');

      const countRow = sql
        .exec(`SELECT COUNT(*) AS cnt FROM movies WHERE ${whereSql}`, ...params)
        .toArray()[0];
      totalItems = countRow ? Number(countRow.cnt) || 0 : 0;

      rows = sql
        .exec(
          `SELECT * FROM movies
           WHERE ${whereSql}
           ORDER BY CASE WHEN primary_source = 'hhpanda' THEN 0 ELSE 1 END,
                    modified_ts DESC
           LIMIT ? OFFSET ?`,
          ...params,
          safeLimit,
          offset
        )
        .toArray();
    }

    const items = rows.map(buildMovieFromRow);
    return {
      items,
      pagination: {
        totalItems,
        totalItemsPerPage: safeLimit,
        currentPage: safePage,
        totalPages: Math.max(1, Math.ceil(totalItems / safeLimit)),
      },
    };
  }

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
    const offset = (safePage - 1) * safeLimit;
    const where = [];
    const params = [];

    const isDonghuaQuery =
      source === 'hhpanda' || (list === 'hoat-hinh' && country === 'trung-quoc');

    if (isDonghuaQuery) {
      where.push("primary_source = 'hhpanda'");
    } else {
      if (list) {
        if (list === '4k') {
          where.push("(quality = '4K' OR lists_json LIKE ?)");
          params.push('%"4k"%');
        } else {
          where.push('lists_json LIKE ?');
          params.push(`%"${truncateUtf8Bytes(list, 36)}"%`);
        }
      }
      if (country) {
        where.push('countries_json LIKE ?');
        params.push(`%"${truncateUtf8Bytes(country, 36)}"%`);
      }
    }

    if (category) {
      where.push('categories_json LIKE ?');
      params.push(`%"${truncateUtf8Bytes(category, 36)}"%`);
    }

    const yearNum = /^(19|20)\d{2}$/.test(String(year || '').trim()) ? Number(year) : 0;
    if (yearNum > 0) {
      where.push('year = ?');
      params.push(yearNum);
    }

    if (sortLang === 'thuyet-minh') {
      where.push('(lang LIKE ? OR lists_json LIKE ?)');
      params.push('%Thuy%', '%"phim-thuyet-minh"%');
    } else if (sortLang === 'long-tieng') {
      where.push('(lang LIKE ? OR lists_json LIKE ?)');
      params.push('%ng Ti%', '%"phim-long-tieng"%');
    } else if (sortLang === 'vietsub') {
      where.push('(lang LIKE ? OR lists_json LIKE ?)');
      params.push('%Vietsub%', '%"phim-vietsub"%');
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const dir = String(sortType).toLowerCase() === 'asc' ? 'ASC' : 'DESC';
    const orderBy =
      sortField === 'year'
        ? `ORDER BY year ${dir}, modified_ts DESC`
        : `ORDER BY modified_ts ${dir}`;

    const sql = this.ctx.storage.sql;
    const countRow = sql
      .exec(`SELECT COUNT(*) AS cnt FROM movies ${whereSql}`, ...params)
      .toArray()[0];
    const totalItems = countRow ? Number(countRow.cnt) || 0 : 0;

    const rows = sql
      .exec(`SELECT * FROM movies ${whereSql} ${orderBy} LIMIT ? OFFSET ?`, ...params, safeLimit, offset)
      .toArray();

    return {
      items: rows.map(buildMovieFromRow),
      pagination: {
        totalItems,
        totalItemsPerPage: safeLimit,
        currentPage: safePage,
        totalPages: Math.max(1, Math.ceil(totalItems / safeLimit)),
      },
    };
  }

  async getAllSourceDomains() {
    const rows = this.ctx.storage.sql.exec('SELECT * FROM source_domains').toArray();
    const out = {};
    for (const r of rows) {
      out[String(r.source)] = {
        source: String(r.source),
        activeBase: String(r.active_base || ''),
        candidates: safeJsonParse(r.candidates_json, []),
        lastCheckedAt: Number(r.last_checked_at) || 0,
        lastOkAt: Number(r.last_ok_at) || 0,
        failCount: Number(r.fail_count) || 0,
      };
    }
    return out;
  }

  async getSourceDomain({ source }) {
    const row = this.ctx.storage.sql
      .exec('SELECT * FROM source_domains WHERE source = ?', String(source || ''))
      .toArray()[0];
    if (!row) return null;
    return {
      source: String(row.source),
      activeBase: String(row.active_base || ''),
      candidates: safeJsonParse(row.candidates_json, []),
      lastCheckedAt: Number(row.last_checked_at) || 0,
      lastOkAt: Number(row.last_ok_at) || 0,
      failCount: Number(row.fail_count) || 0,
    };
  }

  async saveSourceDomain({ source, activeBase = '', candidates = [], ok = false }) {
    const src = String(source || '').trim();
    if (!src) return { ok: false };
    const now = Date.now();
    const existing = await this.getSourceDomain({ source: src });
    const mergedCandidates = Array.from(
      new Set([...(existing?.candidates || []), ...(Array.isArray(candidates) ? candidates : [])].filter(Boolean))
    ).slice(0, 24);
    const nextBase = activeBase || existing?.activeBase || '';
    const nextLastOkAt = ok ? now : existing?.lastOkAt || 0;
    const nextFailCount = ok ? 0 : (existing?.failCount || 0) + 1;

    this.ctx.storage.sql.exec(
      `INSERT INTO source_domains (source, active_base, candidates_json, last_checked_at, last_ok_at, fail_count)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(source) DO UPDATE SET
         active_base = excluded.active_base,
         candidates_json = excluded.candidates_json,
         last_checked_at = excluded.last_checked_at,
         last_ok_at = excluded.last_ok_at,
         fail_count = excluded.fail_count`,
      src,
      nextBase,
      JSON.stringify(mergedCandidates),
      now,
      nextLastOkAt,
      nextFailCount
    );
    return { ok: true, activeBase: nextBase, candidates: mergedCandidates };
  }

  async getSyncStatus() {
    const totalMoviesRow = this.ctx.storage.sql
      .exec('SELECT COUNT(*) AS cnt FROM movies')
      .toArray()[0];
    const donghuaRow = this.ctx.storage.sql
      .exec("SELECT COUNT(*) AS cnt FROM movies WHERE primary_source = 'hhpanda'")
      .toArray()[0];
    const epRow = this.ctx.storage.sql
      .exec('SELECT COUNT(*) AS cnt FROM movie_episodes')
      .toArray()[0];

    return {
      totalMovies: totalMoviesRow ? Number(totalMoviesRow.cnt) || 0 : 0,
      donghuaMovies: donghuaRow ? Number(donghuaRow.cnt) || 0 : 0,
      cachedEpisodeRows: epRow ? Number(epRow.cnt) || 0 : 0,
      activeJob: this._getSyncState('active_job', null),
      lastSync: this._getSyncState('last_sync', null),
      domains: await this.getAllSourceDomains(),
    };
  }

  async startSyncJob({ mode = 'nightly' } = {}) {
    const safeMode = mode === 'incremental' ? 'incremental' : 'nightly';
    const isNightly = safeMode === 'nightly';
    const hpBackfill = Number(this._getSyncState('hhpanda_backfill_page', 13)) || 13;
    const phimBackfill = Number(this._getSyncState('phimapi_backfill_page', 13)) || 13;

    const job = {
      mode: safeMode,
      phase: 'discover',
      startedAt: Date.now(),
      upserted: 0,
      episodesRefreshed: 0,
      hpQueue: isNightly
        ? [...Array.from({ length: 12 }, (_, i) => i + 1), ...Array.from({ length: 8 }, (_, i) => hpBackfill + i)]
        : [1, 2, 3],
      phimQueue: isNightly
        ? [...Array.from({ length: 12 }, (_, i) => i + 1), ...Array.from({ length: 8 }, (_, i) => phimBackfill + i)]
        : [1, 2, 3],
      vsmovQueue: isNightly
        ? [
            { list: '4k', page: 1 },
            { list: '4k', page: 2 },
            { list: '4k', page: 3 },
            { list: '4k', page: 4 },
            { list: 'phim-chieu-rap', page: 1 },
            { list: 'phim-chieu-rap', page: 2 },
            { list: 'phim-chieu-rap', page: 3 },
            { list: 'phim-chieu-rap', page: 4 },
          ]
        : [
            { list: '4k', page: 1 },
            { list: 'phim-chieu-rap', page: 1 },
          ],
      refreshSlugs: [],
      nextHpBackfill: isNightly ? (hpBackfill + 8 > MAX_BACKFILL_PAGES ? 13 : hpBackfill + 8) : hpBackfill,
      nextPhimBackfill: isNightly
        ? phimBackfill + 8 > MAX_BACKFILL_PAGES
          ? 13
          : phimBackfill + 8
        : phimBackfill,
    };

    this._setSyncState('active_job', job);
    await this.ctx.storage.setAlarm(Date.now() + 1000);
    return { ok: true, mode: safeMode, startedAt: job.startedAt };
  }

  async alarm() {
    const job = this._getSyncState('active_job', null);
    if (!job) return;

    try {
      if (job.phase === 'discover') {
        const saved = await this.getAllSourceDomains();
        const found = await discoverAllSources(saved);
        for (const [src, info] of Object.entries(found)) {
          await this.saveSourceDomain({
            source: src,
            activeBase: info.activeBase,
            candidates: info.candidates,
            ok: Boolean(info.ok),
          });
        }
        job.phase = 'hhpanda_pages';
        this._setSyncState('active_job', job);
        await this.ctx.storage.setAlarm(Date.now() + ALARM_STEP_DELAY_MS);
        return;
      }

      if (job.phase === 'hhpanda_pages') {
        const batch = job.hpQueue.splice(0, 3);
        if (batch.length > 0) {
          const results = await Promise.allSettled(
            batch.map((page) => fetchHhpandaCatalogPageRaw(page, { timeoutMs: 6000 }))
          );
          const collected = [];
          for (const res of results) {
            if (res.status === 'fulfilled' && Array.isArray(res.value?.items)) {
              collected.push(...res.value.items);
            }
          }
          if (collected.length > 0) {
            const { upserted } = await this.upsertMovies({ movies: collected });
            job.upserted = (job.upserted || 0) + upserted;
          }
        }
        if (job.hpQueue.length === 0) {
          if (job.mode === 'nightly') {
            this._setSyncState('hhpanda_backfill_page', job.nextHpBackfill);
          }
          job.phase = 'phimapi_latest';
        }
        this._setSyncState('active_job', job);
        await this.ctx.storage.setAlarm(Date.now() + ALARM_STEP_DELAY_MS);
        return;
      }

      if (job.phase === 'phimapi_latest') {
        const batch = job.phimQueue.splice(0, 3);
        if (batch.length > 0) {
          const results = await Promise.allSettled(
            batch.map((page) => fetchPhimApiLatestPageRaw(page, 6000))
          );
          const collected = [];
          for (const res of results) {
            if (res.status === 'fulfilled' && Array.isArray(res.value?.items)) {
              collected.push(...res.value.items);
            }
          }
          if (collected.length > 0) {
            const { upserted } = await this.upsertMovies({ movies: collected });
            job.upserted = (job.upserted || 0) + upserted;
          }
        }
        if (job.phimQueue.length === 0) {
          if (job.mode === 'nightly') {
            this._setSyncState('phimapi_backfill_page', job.nextPhimBackfill);
          }
          job.phase = 'vsmov_lists';
        }
        this._setSyncState('active_job', job);
        await this.ctx.storage.setAlarm(Date.now() + ALARM_STEP_DELAY_MS);
        return;
      }

      if (job.phase === 'vsmov_lists') {
        const batch = job.vsmovQueue.splice(0, 2);
        if (batch.length > 0) {
          const results = await Promise.allSettled(
            batch.map(({ list, page }) => fetchVsmovListPageRaw(list, page, 5500))
          );
          const collected = [];
          for (const res of results) {
            if (res.status === 'fulfilled' && Array.isArray(res.value?.items)) {
              collected.push(...res.value.items);
            }
          }
          if (collected.length > 0) {
            const { upserted } = await this.upsertMovies({ movies: collected });
            job.upserted = (job.upserted || 0) + upserted;
          }
        }
        if (job.vsmovQueue.length === 0) {
          if (job.mode === 'nightly') {
            const cutoff = Date.now() - STALE_DETAIL_REFRESH_MS;
            const staleRows = this.ctx.storage.sql
              .exec(
                `SELECT slug FROM movies
                 WHERE detail_updated_at < ?
                 ORDER BY CASE WHEN primary_source = 'hhpanda' THEN 0 ELSE 1 END,
                          modified_ts DESC
                 LIMIT 8`,
                cutoff
              )
              .toArray();
            job.refreshSlugs = staleRows.map((r) => String(r.slug));
            job.phase = job.refreshSlugs.length > 0 ? 'refresh_episodes' : 'done';
          } else {
            job.phase = 'done';
          }
        }
        this._setSyncState('active_job', job);
        await this.ctx.storage.setAlarm(Date.now() + ALARM_STEP_DELAY_MS);
        return;
      }

      if (job.phase === 'refresh_episodes') {
        const batch = job.refreshSlugs.splice(0, 2);
        for (const slug of batch) {
          await this._refreshSingleMovieEpisodes(slug).catch(() => {});
          job.episodesRefreshed = (job.episodesRefreshed || 0) + 1;
        }
        if (job.refreshSlugs.length === 0) {
          job.phase = 'done';
        }
        this._setSyncState('active_job', job);
        await this.ctx.storage.setAlarm(Date.now() + ALARM_STEP_DELAY_MS);
        return;
      }
    } catch (err) {
      console.error(
        JSON.stringify({
          level: 'error',
          component: 'CatalogDO.alarm',
          phase: job.phase,
          error: err instanceof Error ? err.message : String(err),
        })
      );
      this._setSyncState('last_error', {
        phase: job.phase,
        at: Date.now(),
        error: err instanceof Error ? err.message : String(err),
      });
    }

    if (job.phase === 'done') {
      const totalRow = this.ctx.storage.sql.exec('SELECT COUNT(*) AS cnt FROM movies').toArray()[0];
      this._setSyncState('last_sync', {
        mode: job.mode,
        startedAt: job.startedAt,
        completedAt: Date.now(),
        upserted: job.upserted || 0,
        episodesRefreshed: job.episodesRefreshed || 0,
        totalMovies: totalRow ? Number(totalRow.cnt) || 0 : 0,
      });
      this._deleteSyncState('active_job');
    } else {
      await this.ctx.storage.setAlarm(Date.now() + ALARM_STEP_DELAY_MS);
    }
  }

  async _refreshSingleMovieEpisodes(slug) {
    const existing = await this.getMovieDetail({ slug });
    if (!existing) return;
    const sources = existing.sources || {};
    const movie = existing.movie;

    if (existing.primarySource === 'hhpanda' || isChineseDonghua(movie)) {
      const hpId = sources.hhpanda?.id;
      const hpData = hpId
        ? await fetchHhpandaDetailRawByIdDirect(hpId, { timeoutMs: 5500 })
        : await fetchHhpandaDetailRawBySlugDirect(slug, movie?.name || '', { timeoutMs: 5500 });
      if (hpData) {
        await this.saveMovieDetail({
          slug,
          movie: { ...movie, ...hpData.movie, slug },
          sources: mergeSources(sources, hpData.movie.sources),
          episodesBySource: { hhpanda: hpData.episodes },
        });
      }
      return;
    }

    const phimSlug = sources.phimapi?.slug || slug;
    const vsmovSlug = sources.vsmov?.slug || '';
    const [phimData, vsmovData] = await Promise.all([
      fetchPhimApiDetailRawDirect(phimSlug, 5500),
      vsmovSlug ? fetchVsmovDetailRawDirect(vsmovSlug, 4500) : Promise.resolve(null),
    ]);
    if (!phimData && !vsmovData) return;
    const episodesBySource = {};
    if (phimData) episodesBySource.phimapi = phimData.episodes;
    if (vsmovData) episodesBySource.vsmov = vsmovData.episodes;
    const mergedMovie = phimData
      ? { ...movie, ...phimData.movie, slug }
      : { ...movie, ...vsmovData.movie, slug };
    const nextSources = mergeSources(
      mergeSources(sources, phimData?.movie?.sources),
      vsmovData?.movie?.sources
    );
    await this.saveMovieDetail({
      slug,
      movie: mergedMovie,
      sources: nextSources,
      episodesBySource,
    });
  }
}
