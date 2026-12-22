import { localWatchTracker } from './localWatchTracker.mjs';
import { localCatalogStore } from './localCatalogStore.mjs';
import {
  buildSessionCookie,
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  parseCookie,
  pickAvatarColor,
  verifyPassword,
} from './authCrypto.mjs';
import {
  HHPANDA_DOMAINS,
  getKnownHhpandaHosts,
  hhpandaPlay,
  hhpandaSearch,
  seedHhpandaDomain,
} from './hhpanda.mjs';
import {
  DEFAULT_STREAM_SECRET,
  SF_EMBED_HOSTS,
  buildFrameWrapperHtml,
  buildHlsFrameHtml,
  buildSfEmbedHtml,
  isSfProxyHost,
  isSafeUpstreamUrl,
  rewriteHlsManifest,
  signStreamToken,
  verifyStreamToken,
  wrapSfAppBundle,
} from './streamCrypto.mjs';
import {
  BROWSER_USER_AGENT,
  PHIMAPI_BASE,
  PHIMAPI_CDN,
  VSMOV_BASE,
  fetchHhpandaCatalogPageRaw,
  fetchHhpandaDetailRawByIdDirect,
  fetchHhpandaDetailRawBySlugDirect,
  fetchPhimApiDetailRawDirect,
  fetchVsmovDetailRawDirect,
  isChineseDonghua,
  isSameMovie,
  normalizeHhpandaRawItem,
  normalizePhimApiRawItem,
  normalizeTmdb,
  normalizeVsmovRawItem,
  stripHtml,
} from './upstreamSources.mjs';

const WIRE_SECRET = 'xp_9f3b7d1a4c8e2f60';
const ASSET_MASK = 'xp_a5c9e1b3';
const ALLOWED_IMAGE_HOSTS = new Set([
  'phimimg.com',
  'phimapi.com',
  'vsmov.com',
  ...HHPANDA_DOMAINS.map((base) => {
    try {
      return new URL(base).hostname.toLowerCase();
    } catch {
      return '';
    }
  }).filter(Boolean),
]);
const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

const CACHE_TTL_MS = 5 * 60 * 1000;
const SEARCH_CACHE_TTL_MS = 3 * 60 * 1000;
const STALE_TTL_MS = 30 * 60 * 1000;
const DETAIL_FRESH_MS = 60 * 60 * 1000;
const DETAIL_STALE_MS = 24 * 60 * 60 * 1000;
const SEARCH_BG_REFRESH_MS = 30 * 60 * 1000;
const DOMAIN_SYNC_TTL_MS = 5 * 60 * 1000;
const UPSTREAM_TIMEOUT_MS = 7000;
const SEARCH_PRIMARY_TIMEOUT_MS = 4500;
const SEARCH_SECONDARY_TIMEOUT_MS = 1200;
const CANONICAL_SEARCH_LIMIT = 48;
const CANONICAL_SECONDARY_SEARCH_LIMIT = 24;
const MAX_CACHE_ENTRIES = 400;
const MAX_RATE_ENTRIES = 1000;
const RATE_WINDOW_MS = 60 * 1000;
const RATE_MAX_REQ = 120;
const ASSET_RATE_MAX_REQ = 600;
const STREAM_RATE_MAX_REQ = 1200;
const SIGNATURE_TOLERANCE_SEC = 120;
const RETRY_DELAYS_MS = [200, 450];
const RETRYABLE_STATUSES = new Set([408, 429, 500, 502, 503, 504, 520, 521, 522, 523, 524]);

let lastDomainSyncMs = 0;
const streamRateMap = new Map();
const searchRefreshedMap = new Map();

function getCatalog(env) {
  if (env?.MOVIE_CATALOG) {
    return typeof env.MOVIE_CATALOG.getByName === 'function'
      ? env.MOVIE_CATALOG.getByName('global-catalog')
      : env.MOVIE_CATALOG.get(env.MOVIE_CATALOG.idFromName('global-catalog'));
  }
  return localCatalogStore;
}

function getStreamSecret(env) {
  return (env && typeof env.STREAM_SECRET === 'string' && env.STREAM_SECRET.trim()) || DEFAULT_STREAM_SECRET;
}

async function ensureHhpandaSeeded(catalog) {
  const now = Date.now();
  if (lastDomainSyncMs && now - lastDomainSyncMs < DOMAIN_SYNC_TTL_MS) return;
  lastDomainSyncMs = now;
  try {
    const saved = await catalog.getSourceDomain({ source: 'hhpanda' });
    if (saved && (saved.activeBase || saved.candidates?.length)) {
      seedHhpandaDomain({
        activeBase: saved.activeBase || '',
        candidates: saved.candidates || [],
      });
    }
  } catch {
    // Ignore domain seed read error
  }
}

function scheduleBg(ctx, promise) {
  if (!promise) return;
  const safe = Promise.resolve(promise).catch(() => {});
  if (ctx && typeof ctx.waitUntil === 'function') {
    ctx.waitUntil(safe);
  }
}

const VALID_LIST_SLUGS = new Set([
  'phim-bo',
  'phim-le',
  'hoat-hinh',
  'tv-shows',
  'phim-thuyet-minh',
  'phim-long-tieng',
  'phim-vietsub',
]);

const VSMOV_ONLY_LIST_SLUGS = new Set(['4k', 'phim-chieu-rap', 'subteam']);

const memoryCache = new Map();
const rateMap = new Map();
const assetRateMap = new Map();

function hashStr32(input, seed = 0x811c9dc5) {
  let h = seed >>> 0;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

function deriveKeyByteStream(salt, length) {
  const seedStr = `${salt}:${WIRE_SECRET}`;
  let s0 = hashStr32(seedStr, 0x811c9dc5) || 1;
  let s1 = hashStr32(seedStr, 0x9e3779b1) || 2;
  const out = new Uint8Array(length);
  for (let i = 0; i < length; i += 1) {
    s0 ^= s0 << 13;
    s0 ^= s0 >>> 17;
    s0 ^= s0 << 5;
    s1 = (Math.imul(s1, 1664525) + 1013904223) >>> 0;
    out[i] = ((s0 ^ s1) >>> ((i & 3) * 8)) & 0xff;
  }
  return out;
}

function bytesToBase64(bytes) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToBytes(b64) {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function signRequest(pathAndQuery, ts) {
  const base = `${ts}:${pathAndQuery}:${WIRE_SECRET}`;
  const a = hashStr32(base, 0x811c9dc5).toString(16).padStart(8, '0');
  const b = hashStr32(base, 0x9e3779b1).toString(16).padStart(8, '0');
  return `${a}${b}`;
}

function encodePayload(payload) {
  const rand = new Uint8Array(4);
  crypto.getRandomValues(rand);
  const s = Array.from(rand, (b) => b.toString(16).padStart(2, '0')).join('');
  const plainBytes = textEncoder.encode(JSON.stringify(payload));
  const key = deriveKeyByteStream(s, plainBytes.length);
  const xored = new Uint8Array(plainBytes.length);
  for (let i = 0; i < plainBytes.length; i += 1) {
    xored[i] = plainBytes[i] ^ key[i];
  }
  return { s, d: bytesToBase64(xored) };
}

function encodeAssetToken(rawUrl) {
  const bytes = textEncoder.encode(rawUrl);
  const key = deriveKeyByteStream(ASSET_MASK, bytes.length);
  const xored = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i += 1) {
    xored[i] = bytes[i] ^ key[i];
  }
  return bytesToBase64(xored).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function decodeAssetToken(token) {
  const padded = String(token || '').replace(/-/g, '+').replace(/_/g, '/');
  const mod = padded.length % 4;
  const b64 = mod ? padded + '='.repeat(4 - mod) : padded;
  const xored = base64ToBytes(b64);
  const key = deriveKeyByteStream(ASSET_MASK, xored.length);
  const bytes = new Uint8Array(xored.length);
  for (let i = 0; i < xored.length; i += 1) {
    bytes[i] = xored[i] ^ key[i];
  }
  return textDecoder.decode(bytes);
}

function isAllowedImageHost(hostname) {
  const host = String(hostname || '').toLowerCase();
  if (ALLOWED_IMAGE_HOSTS.has(host)) return true;
  for (const allowed of ALLOWED_IMAGE_HOSTS) {
    if (host.endsWith(`.${allowed}`)) return true;
  }
  const dynamicHosts = getKnownHhpandaHosts();
  if (dynamicHosts.has(host)) return true;
  for (const allowed of dynamicHosts) {
    if (allowed && host.endsWith(`.${allowed}`)) return true;
  }
  return false;
}

function pruneMemoryCache(now) {
  if (memoryCache.size < MAX_CACHE_ENTRIES) return;
  for (const [key, entry] of memoryCache) {
    if (!entry || entry.staleUntil <= now) {
      memoryCache.delete(key);
    }
  }
  while (memoryCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = memoryCache.keys().next().value;
    if (oldestKey === undefined) break;
    memoryCache.delete(oldestKey);
  }
}

function pruneRateMap(now) {
  if (rateMap.size < MAX_RATE_ENTRIES) return;
  for (const [key, entry] of rateMap) {
    if (!entry || entry.resetAt <= now) {
      rateMap.delete(key);
    }
  }
  while (rateMap.size >= MAX_RATE_ENTRIES) {
    const oldestKey = rateMap.keys().next().value;
    if (oldestKey === undefined) break;
    rateMap.delete(oldestKey);
  }
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function withSoftTimeout(promise, ms, fallback) {
  let timerId = null;
  const timeoutPromise = new Promise((resolve) => {
    timerId = setTimeout(() => resolve(fallback), ms);
  });
  return Promise.race([
    promise.finally(() => {
      if (timerId !== null) clearTimeout(timerId);
    }),
    timeoutPromise,
  ]);
}

function isRetryableError(err) {
  if (!err) return false;
  if (err.name === 'AbortError' || err.name === 'TimeoutError' || err instanceof SyntaxError) {
    return true;
  }
  if (typeof err.status === 'number') {
    return RETRYABLE_STATUSES.has(err.status);
  }
  return err instanceof TypeError;
}

async function fetchJsonAttempt(url, ttlSec, timeoutMs = UPSTREAM_TIMEOUT_MS) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'Accept-Language': 'vi-VN,vi;q=0.9,en;q=0.8',
        'User-Agent': BROWSER_USER_AGENT,
      },
      signal: controller.signal,
      cf: {
        cacheTtl: ttlSec,
        cacheEverything: true,
      },
    });

    if (!res.ok) {
      const err = new Error(`Upstream error ${res.status}`);
      err.status = res.status;
      throw err;
    }

    return await res.json();
  } finally {
    clearTimeout(timeoutId);
  }
}

async function fetchJsonCached(
  url,
  {
    ttlMs = CACHE_TTL_MS,
    ctx = null,
    timeoutMs = UPSTREAM_TIMEOUT_MS,
    retries = RETRY_DELAYS_MS.length,
  } = {}
) {
  const now = Date.now();
  const cached = memoryCache.get(url);
  if (cached && cached.freshUntil > now) {
    return cached.value;
  }

  const edgeCache = typeof caches !== 'undefined' && caches.default ? caches.default : null;
  const cacheReq = edgeCache ? new Request(url, { method: 'GET' }) : null;

  if (edgeCache && cacheReq) {
    try {
      const edgeHit = await edgeCache.match(cacheReq);
      if (edgeHit) {
        const edgeJson = await edgeHit.json();
        if (edgeJson && edgeJson.status !== false && edgeJson.status !== 'false') {
          pruneMemoryCache(now);
          memoryCache.set(url, {
            value: edgeJson,
            freshUntil: now + ttlMs,
            staleUntil: now + STALE_TTL_MS,
          });
          return edgeJson;
        }
      }
    } catch {
      // Ignore edge cache read/parse errors and continue to upstream
    }
  }

  const ttlSec = Math.max(60, Math.floor(ttlMs / 1000));
  const maxRetries = Math.max(0, Math.min(retries, RETRY_DELAYS_MS.length));
  let lastError = null;

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      const json = await fetchJsonAttempt(url, ttlSec, timeoutMs);
      if (json && json.status !== false && json.status !== 'false') {
        const writeTime = Date.now();
        pruneMemoryCache(writeTime);
        memoryCache.set(url, {
          value: json,
          freshUntil: writeTime + ttlMs,
          staleUntil: writeTime + STALE_TTL_MS,
        });

        if (edgeCache && cacheReq) {
          const cacheRes = new Response(JSON.stringify(json), {
            headers: {
              'Content-Type': 'application/json; charset=utf-8',
              'Cache-Control': `public, max-age=${ttlSec}`,
            },
          });
          const putPromise = edgeCache.put(cacheReq, cacheRes).catch(() => {});
          if (ctx && typeof ctx.waitUntil === 'function') {
            ctx.waitUntil(putPromise);
          } else {
            await putPromise;
          }
        }
      }
      return json;
    } catch (err) {
      lastError = err;
      if (attempt < maxRetries && isRetryableError(err)) {
        await delay(RETRY_DELAYS_MS[attempt]);
        continue;
      }
      break;
    }
  }

  if (cached && cached.staleUntil > Date.now()) {
    return cached.value;
  }

  throw lastError;
}

function resolveImageUrl(url, cdn = PHIMAPI_CDN) {
  if (!url) return '';
  const trimmed = String(url).trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/api/v1/')) return trimmed;
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }
  return `${cdn.replace(/\/+$/, '')}/${trimmed.replace(/^\/+/, '')}`;
}

function toProxyImageUrl(rawUrl, cdn = PHIMAPI_CDN) {
  const resolved = resolveImageUrl(rawUrl, cdn);
  if (!resolved) return '';
  if (resolved.startsWith('/api/v1/')) return resolved;
  try {
    const parsed = new URL(resolved);
    if (parsed.protocol === 'https:' && isAllowedImageHost(parsed.hostname)) {
      return `/api/v1/asset?k=${encodeAssetToken(resolved)}`;
    }
  } catch {
    // Fall through to resolved URL
  }
  return resolved;
}

function presentMovieItem(rawMovie) {
  if (!rawMovie || typeof rawMovie !== 'object') return null;
  const {
    sources: _sources,
    primary_source: _primarySource,
    lists: _lists,
    search_text: _searchText,
    ...publicFields
  } = rawMovie;
  return {
    ...publicFields,
    poster_url: toProxyImageUrl(rawMovie.poster_url),
    thumb_url: toProxyImageUrl(rawMovie.thumb_url),
    tmdb: rawMovie.tmdb ? normalizeTmdb(rawMovie.tmdb) : undefined,
    content: rawMovie.content ? stripHtml(rawMovie.content) : undefined,
  };
}

function safeOriginReferer(rawUrl) {
  try {
    return `${new URL(rawUrl).origin}/`;
  } catch {
    return '';
  }
}

async function presentEpisodes(serversBySource, streamSecret, { donghuaOnly = false } = {}) {
  const orderedServers = donghuaOnly
    ? Array.isArray(serversBySource?.hhpanda) && serversBySource.hhpanda.length > 0
      ? serversBySource.hhpanda
      : Array.isArray(serversBySource?.phimapi)
        ? serversBySource.phimapi
        : []
    : [
        ...(Array.isArray(serversBySource?.phimapi) ? serversBySource.phimapi : []),
        ...(Array.isArray(serversBySource?.vsmov) ? serversBySource.vsmov : []),
        ...(Array.isArray(serversBySource?.hhpanda) ? serversBySource.hhpanda : []),
      ];

  const out = [];
  for (const srv of orderedServers) {
    if (!srv || !Array.isArray(srv.server_data)) continue;
    const cleanName = String(srv.server_name || 'VIP')
      .replace(/hhpanda/gi, 'VIP')
      .replace(/\s+/g, ' ')
      .trim();

    const signedEps = await Promise.all(
      srv.server_data.map(async (ep) => {
        if (!ep || typeof ep !== 'object') return null;
        if (ep.hp && ep.hp.postId && ep.hp.epSlug) {
          const token = await signStreamToken(
            {
              k: 'hp',
              p: String(ep.hp.postId),
              e: String(ep.hp.epSlug),
              s: String(ep.hp.serverId || '1'),
              q: String(ep.hp.qualityId || 'pro'),
            },
            streamSecret
          );
          return {
            name: String(ep.name || ''),
            slug: String(ep.slug || ''),
            filename: String(ep.filename || ep.name || ''),
            link_embed: `/api/v1/frame?t=${token}`,
            link_m3u8: '',
          };
        }

        const rawM3u8 = String(ep.link_m3u8 || '').trim();
        const rawEmbed = String(ep.link_embed || '').trim();
        let linkM3u8 = '';
        let linkEmbed = '';

        if (rawM3u8 && isSafeUpstreamUrl(rawM3u8)) {
          const token = await signStreamToken(
            {
              k: 'm3u8',
              u: rawM3u8,
              r: safeOriginReferer(rawM3u8),
            },
            streamSecret
          );
          linkM3u8 = `/api/v1/stream/p.m3u8?t=${token}`;
        }

        if (rawEmbed && isSafeUpstreamUrl(rawEmbed)) {
          const token = await signStreamToken(
            {
              k: 'embed',
              u: rawEmbed,
            },
            streamSecret
          );
          linkEmbed = `/api/v1/frame?t=${token}`;
        }

        if (!linkM3u8 && !linkEmbed) return null;
        return {
          name: String(ep.name || ''),
          slug: String(ep.slug || ''),
          filename: String(ep.filename || ep.name || ''),
          link_embed: linkEmbed,
          link_m3u8: linkM3u8,
        };
      })
    );

    const validEps = signedEps.filter(Boolean);
    if (validEps.length > 0) {
      out.push({
        server_name: cleanName,
        server_data: validEps,
      });
    }
  }
  return out;
}

function normalizePhimApiItem(item, cdn) {
  return presentMovieItem(normalizePhimApiRawItem(item, cdn));
}

function normalizeVsmovItem(item, defaultQuality = '') {
  return presentMovieItem(normalizeVsmovRawItem(item, defaultQuality));
}

async function fetchVsmovCatalog(listSlug, page = 1, limit = 24, ctx = null, catalog = null) {
  const url = `${VSMOV_BASE}/api/danh-sach/${encodeURIComponent(listSlug)}?page=${page}`;
  const raw = await fetchJsonCached(url, { ttlMs: CACHE_TTL_MS, ctx });
  const rawItems = Array.isArray(raw?.items)
    ? raw.items
    : Array.isArray(raw?.data?.items)
      ? raw.data.items
      : [];
  const defaultQuality = listSlug === '4k' ? '4K' : '';
  const rawNormalized = rawItems
    .filter((it) => it && typeof it === 'object')
    .map((it) => normalizeVsmovRawItem(it, defaultQuality, [listSlug]))
    .filter(Boolean);

  if (catalog && rawNormalized.length > 0) {
    scheduleBg(ctx, catalog.upsertMovies({ movies: rawNormalized }));
  }

  const items = rawNormalized.slice(0, limit).map(presentMovieItem).filter(Boolean);
  const pag = raw?.pagination || raw?.data?.params?.pagination || {};
  const totalItems = Number(pag.totalItems) || items.length;
  const totalItemsPerPage = Math.max(1, Number(pag.totalItemsPerPage) || 20);
  const totalPages = Number(pag.totalPages) || Math.max(1, Math.ceil(totalItems / totalItemsPerPage));

  return {
    items,
    cdnDomain: '',
    pagination: {
      totalItems,
      totalItemsPerPage,
      currentPage: Number(pag.currentPage) || page,
      totalPages,
    },
  };
}

async function searchVsmovItems(
  keyword,
  limit = 12,
  ctx = null,
  { timeoutMs = UPSTREAM_TIMEOUT_MS, retries = RETRY_DELAYS_MS.length } = {}
) {
  try {
    const searchParams = new URLSearchParams({
      keyword: String(keyword || '').trim(),
      limit: String(limit),
    });
    const url = `${VSMOV_BASE}/api/tim-kiem?${searchParams.toString()}`;
    const raw = await fetchJsonCached(url, { ttlMs: SEARCH_CACHE_TTL_MS, ctx, timeoutMs, retries });
    const rawItems = Array.isArray(raw?.items)
      ? raw.items
      : Array.isArray(raw?.data?.items)
        ? raw.data.items
        : [];
    return rawItems
      .filter((it) => it && typeof it === 'object')
      .map((it) => normalizeVsmovRawItem(it))
      .filter(Boolean);
  } catch {
    return [];
  }
}

async function searchHhpandaItems(
  keyword,
  limit = 12,
  { timeoutMs = UPSTREAM_TIMEOUT_MS, allowReprobe = true, ctx = null } = {}
) {
  try {
    const items = await hhpandaSearch(keyword, limit, { timeoutMs, allowReprobe, ctx });
    return items.map((it) => normalizeHhpandaRawItem(it)).filter(Boolean);
  } catch {
    return [];
  }
}

async function fetchHhpandaCatalogMapped(page = 1, limit = 24, ctx = null, catalog = null) {
  const raw = await fetchHhpandaCatalogPageRaw(page, { ctx, timeoutMs: UPSTREAM_TIMEOUT_MS });
  const rawItems = raw.items || [];
  if (catalog && rawItems.length > 0) {
    scheduleBg(ctx, catalog.upsertMovies({ movies: rawItems }));
  }
  const items = rawItems.slice(0, limit).map(presentMovieItem).filter(Boolean);
  const totalItems = Number(raw.pagination?.totalItems) || rawItems.length;
  const totalPages = Math.max(1, Number(raw.pagination?.totalPages) || 1);
  return {
    items,
    cdnDomain: '',
    pagination: {
      totalItems,
      totalItemsPerPage: Math.max(1, Math.ceil(totalItems / totalPages)),
      currentPage: page,
      totalPages,
    },
  };
}

async function searchPhimApiRaw(
  keyword,
  page = 1,
  limit = 48,
  year = '',
  ctx = null,
  { timeoutMs = UPSTREAM_TIMEOUT_MS, retries = RETRY_DELAYS_MS.length } = {}
) {
  const searchParams = new URLSearchParams({
    keyword: String(keyword || '').trim().toLowerCase(),
    page: String(page),
    limit: String(limit),
  });
  if (year) {
    searchParams.set('year', String(year));
  }
  const url = `${PHIMAPI_BASE}/v1/api/tim-kiem?${searchParams.toString()}`;
  const raw = await fetchJsonCached(url, { ttlMs: SEARCH_CACHE_TTL_MS, ctx, timeoutMs, retries });
  const cdn = raw?.data?.APP_DOMAIN_CDN_IMAGE || PHIMAPI_CDN;
  const rawItems = Array.isArray(raw?.data?.items)
    ? raw.data.items.filter((item) => item && typeof item === 'object')
    : [];
  const items = rawItems.map((item) => normalizePhimApiRawItem(item, cdn)).filter(Boolean);
  const rawPag = raw?.data?.params?.pagination;
  return {
    items,
    itemSlugs: new Set(items.map((item) => item.slug)),
    totalItems: rawPag?.totalItems ?? items.length,
    totalItemsPerPage: Math.max(1, Number(rawPag?.totalItemsPerPage) || limit),
    currentPage: rawPag?.currentPage ?? page,
  };
}

function mapLangToListSlug(sortLang) {
  if (sortLang === 'thuyet-minh') return 'phim-thuyet-minh';
  if (sortLang === 'long-tieng') return 'phim-long-tieng';
  if (sortLang === 'vietsub') return 'phim-vietsub';
  return '';
}

async function fetchPhimApiCatalog(searchParams, ctx = null, env = null) {
  const catalog = getCatalog(env);
  const page = Math.max(1, Number.parseInt(searchParams.get('page') || '1', 10) || 1);
  const limit = Math.min(64, Math.max(10, Number.parseInt(searchParams.get('limit') || '24', 10) || 24));
  const list = (searchParams.get('list') || '').trim();
  const category = (searchParams.get('category') || '').trim();
  const country = (searchParams.get('country') || '').trim();
  const year = (searchParams.get('year') || '').trim();
  const sortField = (searchParams.get('sort_field') || '').trim();
  const sortType = (searchParams.get('sort_type') || '').trim();
  const sortLang = (searchParams.get('sort_lang') || '').trim();
  const sourceParam = (searchParams.get('source') || '').trim().toLowerCase();

  // 100% HHPanda source for Chinese Donghua (hoat-hinh + trung-quoc)
  const isDonghuaOnly =
    sourceParam === 'hhpanda' || (list === 'hoat-hinh' && country === 'trung-quoc');

  if (isDonghuaOnly) {
    await ensureHhpandaSeeded(catalog);
    const hasExtraFilters = Boolean(category || year || (sortField && sortField !== 'modified.time') || sortType === 'asc');
    try {
      const dbRes = await catalog.queryCatalog({
        source: 'hhpanda',
        list: 'hoat-hinh',
        country: 'trung-quoc',
        category,
        year,
        sortField: sortField || 'modified.time',
        sortType: sortType || 'desc',
        sortLang,
        page,
        limit,
      });
      if (hasExtraFilters && dbRes.items.length > 0) {
        return {
          items: dbRes.items.map(presentMovieItem).filter(Boolean),
          cdnDomain: '',
          pagination: dbRes.pagination,
        };
      }
      if (!hasExtraFilters && dbRes.items.length >= Math.min(limit, 12)) {
        return {
          items: dbRes.items.map(presentMovieItem).filter(Boolean),
          cdnDomain: '',
          pagination: dbRes.pagination,
        };
      }
    } catch {
      // Fall through to live HHPanda fetch
    }

    try {
      return await fetchHhpandaCatalogMapped(page, limit, ctx, catalog);
    } catch (err) {
      const fallback = await catalog.queryCatalog({
        source: 'hhpanda',
        category,
        year,
        sortField: sortField || 'modified.time',
        sortType: sortType || 'desc',
        sortLang,
        page,
        limit,
      }).catch(() => null);
      if (fallback && fallback.items.length > 0) {
        return {
          items: fallback.items.map(presentMovieItem).filter(Boolean),
          cdnDomain: '',
          pagination: fallback.pagination,
        };
      }
      throw err;
    }
  }

  if (VSMOV_ONLY_LIST_SLUGS.has(list)) {
    try {
      return await fetchVsmovCatalog(list, page, limit, ctx, catalog);
    } catch (err) {
      const fallback = await catalog.queryCatalog({ list, page, limit }).catch(() => null);
      if (fallback && fallback.items.length > 0) {
        return {
          items: fallback.items.map(presentMovieItem).filter(Boolean),
          cdnDomain: '',
          pagination: fallback.pagination,
        };
      }
      throw err;
    }
  }

  const query = new URLSearchParams();
  query.set('page', String(page));
  query.set('limit', String(limit));
  if (sortField) query.set('sort_field', sortField);
  if (sortType) query.set('sort_type', sortType);

  let endpointPath = '';
  const extraLists = [];

  if (VALID_LIST_SLUGS.has(list)) {
    endpointPath = `/v1/api/danh-sach/${encodeURIComponent(list)}`;
    extraLists.push(list);
    if (category) query.set('category', category);
    if (country) query.set('country', country);
    if (year) query.set('year', year);
    if (sortLang) query.set('sort_lang', sortLang);
  } else if (category) {
    endpointPath = `/v1/api/the-loai/${encodeURIComponent(category)}`;
    if (country) query.set('country', country);
    if (year) query.set('year', year);
    if (sortLang) query.set('sort_lang', sortLang);
  } else if (country) {
    endpointPath = `/v1/api/quoc-gia/${encodeURIComponent(country)}`;
    if (year) query.set('year', year);
    if (sortLang) query.set('sort_lang', sortLang);
  } else if (year) {
    endpointPath = `/v1/api/nam/${encodeURIComponent(year)}`;
    if (sortLang) query.set('sort_lang', sortLang);
  } else if (sortLang && mapLangToListSlug(sortLang)) {
    const mapped = mapLangToListSlug(sortLang);
    endpointPath = `/v1/api/danh-sach/${mapped}`;
    extraLists.push(mapped);
  }

  try {
    // Default all latest movies across the full 30k+ catalog
    if (!endpointPath) {
      const url = `${PHIMAPI_BASE}/danh-sach/phim-moi-cap-nhat-v3?page=${page}`;
      const raw = await fetchJsonCached(url, { ttlMs: CACHE_TTL_MS, ctx });
      const cdn = raw?.pathImage || PHIMAPI_CDN;
      const rawItems = Array.isArray(raw?.items)
        ? raw.items.filter((it) => it && typeof it === 'object')
        : [];
      const rawNormalized = rawItems
        .map((it) => normalizePhimApiRawItem(it, cdn, extraLists))
        .filter(Boolean);
      if (rawNormalized.length > 0) {
        scheduleBg(ctx, catalog.upsertMovies({ movies: rawNormalized }));
      }
      const items = rawNormalized.slice(0, limit).map(presentMovieItem).filter(Boolean);
      const pag = raw?.pagination || {};
      const totalItems = pag.totalItems ?? items.length;
      const totalItemsPerPage = Math.max(1, Number(pag.totalItemsPerPage) || 24);
      const totalPages = pag.totalPages ?? Math.max(1, Math.ceil(totalItems / totalItemsPerPage));

      return {
        items,
        cdnDomain: '',
        pagination: {
          totalItems,
          totalItemsPerPage,
          currentPage: pag.currentPage ?? page,
          totalPages,
        },
      };
    }

    const url = `${PHIMAPI_BASE}${endpointPath}?${query.toString()}`;
    const raw = await fetchJsonCached(url, { ttlMs: CACHE_TTL_MS, ctx });
    const cdn = raw?.data?.APP_DOMAIN_CDN_IMAGE || PHIMAPI_CDN;
    const rawItems = Array.isArray(raw?.data?.items)
      ? raw.data.items.filter((it) => it && typeof it === 'object')
      : [];
    const rawNormalized = rawItems
      .map((it) => normalizePhimApiRawItem(it, cdn, extraLists))
      .filter(Boolean);
    if (rawNormalized.length > 0) {
      scheduleBg(ctx, catalog.upsertMovies({ movies: rawNormalized }));
    }
    const items = rawNormalized.map(presentMovieItem).filter(Boolean);

    const rawPag = raw?.data?.params?.pagination;
    const totalItems = rawPag?.totalItems ?? items.length;
    const totalItemsPerPage = Math.max(1, Number(rawPag?.totalItemsPerPage) || limit);
    const totalPages = Math.max(1, Math.ceil(totalItems / totalItemsPerPage));

    return {
      items,
      cdnDomain: '',
      pagination: {
        totalItems,
        totalItemsPerPage,
        currentPage: rawPag?.currentPage ?? page,
        totalPages,
        pageRanges: rawPag?.pageRanges,
      },
    };
  } catch (err) {
    const fallback = await catalog
      .queryCatalog({
        list,
        category,
        country,
        year,
        sortField: sortField || 'modified.time',
        sortType: sortType || 'desc',
        sortLang,
        page,
        limit,
      })
      .catch(() => null);
    if (fallback && fallback.items.length > 0) {
      return {
        items: fallback.items.map(presentMovieItem).filter(Boolean),
        cdnDomain: '',
        pagination: fallback.pagination,
      };
    }
    throw err;
  }
}

async function refreshMovieDetailFromSources(slug, existing, catalog, ctx = null) {
  await ensureHhpandaSeeded(catalog);
  const savedSources = existing?.sources || {};
  const savedMovie = existing?.movie || null;
  const knownDonghua =
    existing?.primarySource === 'hhpanda' || (savedMovie ? isChineseDonghua(savedMovie) : false);

  let phimData = null;
  let vsmovData = null;
  let hhpandaData = null;

  if (knownDonghua) {
    const hpId = savedSources.hhpanda?.id;
    hhpandaData = hpId
      ? await fetchHhpandaDetailRawByIdDirect(hpId, { ctx, timeoutMs: 6000 })
      : await fetchHhpandaDetailRawBySlugDirect(slug, savedMovie?.name || '', {
          ctx,
          timeoutMs: 6000,
        });

    if (!hhpandaData) {
      // Only fall back to PhimAPI if HHPanda genuinely does not have this title
      const phimSlug = savedSources.phimapi?.slug || slug;
      phimData = await fetchPhimApiDetailRawDirect(phimSlug, 5500);
    }
  } else {
    const phimSlug = savedSources.phimapi?.slug || slug;
    const vsmovSlug = savedSources.vsmov?.slug || '';
    const hasKnownSources = Boolean(savedSources.phimapi || savedSources.vsmov || savedSources.hhpanda);

    if (hasKnownSources) {
      const [pRes, vRes, hRes] = await Promise.allSettled([
        savedSources.phimapi || !savedSources.vsmov
          ? fetchPhimApiDetailRawDirect(phimSlug, 6000)
          : Promise.resolve(null),
        vsmovSlug ? fetchVsmovDetailRawDirect(vsmovSlug, 5000) : Promise.resolve(null),
        savedSources.hhpanda?.id
          ? fetchHhpandaDetailRawByIdDirect(savedSources.hhpanda.id, { ctx, timeoutMs: 5000 })
          : Promise.resolve(null),
      ]);
      phimData = pRes.status === 'fulfilled' ? pRes.value : null;
      vsmovData = vRes.status === 'fulfilled' ? vRes.value : null;
      hhpandaData = hRes.status === 'fulfilled' ? hRes.value : null;
    } else {
      // Unknown slug: probe all 3 sources once and remember exact source mapping in SQLite
      const [pRes, vRes, hRes] = await Promise.allSettled([
        fetchPhimApiDetailRawDirect(slug, 6000),
        fetchVsmovDetailRawDirect(slug, 5000),
        fetchHhpandaDetailRawBySlugDirect(slug, '', { ctx, timeoutMs: 5000 }),
      ]);
      phimData = pRes.status === 'fulfilled' ? pRes.value : null;
      vsmovData = vRes.status === 'fulfilled' ? vRes.value : null;
      hhpandaData = hRes.status === 'fulfilled' ? hRes.value : null;
    }

    // If newly discovered movie turns out to be Chinese Donghua, prefer 100% HHPanda
    const probeMovie = hhpandaData?.movie || phimData?.movie || vsmovData?.movie;
    if (probeMovie && isChineseDonghua(probeMovie) && !hhpandaData) {
      hhpandaData = await fetchHhpandaDetailRawBySlugDirect(
        slug,
        probeMovie.name || probeMovie.origin_name || '',
        { ctx, timeoutMs: 5000 }
      );
    }

    // Cross-source lookup for non-Donghua only if VSMov or PhimAPI wasn't remembered yet
    if (probeMovie && !isChineseDonghua(probeMovie)) {
      if (phimData && !vsmovData && !savedSources.vsmov) {
        const query = phimData.movie.origin_name || phimData.movie.name;
        if (query) {
          const candidates = await searchVsmovItems(query, 8, ctx, {
            timeoutMs: 2200,
            retries: 0,
          });
          const match = candidates.find((cand) => isSameMovie(phimData.movie, cand));
          if (match?.slug) {
            vsmovData = await fetchVsmovDetailRawDirect(match.slug, 4500);
          }
        }
      } else if (vsmovData && !phimData && !savedSources.phimapi) {
        const query = vsmovData.movie.origin_name || vsmovData.movie.name;
        if (query) {
          try {
            const res = await searchPhimApiRaw(query, 1, 8, '', ctx, {
              timeoutMs: 2500,
              retries: 0,
            });
            const match = res.items.find((cand) => isSameMovie(vsmovData.movie, cand));
            if (match?.slug) {
              phimData = await fetchPhimApiDetailRawDirect(match.slug, 5000);
            }
          } catch {
            // Ignore cross-source lookup error
          }
        }
      }
    }
  }

  if (!phimData && !vsmovData && !hhpandaData) {
    return null;
  }

  const candidateMovie = hhpandaData?.movie || phimData?.movie || vsmovData?.movie;
  const isDonghuaFinal =
    knownDonghua ||
    Boolean(hhpandaData && isChineseDonghua(hhpandaData.movie)) ||
    isChineseDonghua(candidateMovie);

  const baseMovie = isDonghuaFinal && hhpandaData
    ? { ...(savedMovie || {}), ...hhpandaData.movie, slug, primary_source: 'hhpanda' }
    : phimData
      ? { ...(savedMovie || {}), ...phimData.movie, slug }
      : vsmovData
        ? { ...(savedMovie || {}), ...vsmovData.movie, slug }
        : { ...(savedMovie || {}), ...hhpandaData.movie, slug };

  if (!isDonghuaFinal && phimData && vsmovData) {
    if (!baseMovie.content && vsmovData.movie.content) baseMovie.content = vsmovData.movie.content;
    if ((!baseMovie.tmdb || !baseMovie.tmdb.vote_average) && vsmovData.movie.tmdb) {
      baseMovie.tmdb = vsmovData.movie.tmdb;
    }
    if (!baseMovie.imdb?.id && vsmovData.movie.imdb?.id) baseMovie.imdb = vsmovData.movie.imdb;
    if (!baseMovie.trailer_url && vsmovData.movie.trailer_url) {
      baseMovie.trailer_url = vsmovData.movie.trailer_url;
    }
    if (!baseMovie.poster_url && vsmovData.movie.poster_url) {
      baseMovie.poster_url = vsmovData.movie.poster_url;
    }
    if (!baseMovie.thumb_url && vsmovData.movie.thumb_url) {
      baseMovie.thumb_url = vsmovData.movie.thumb_url;
    }
  }

  const nextSources = {
    ...(savedSources || {}),
    ...(phimData?.movie?.sources || {}),
    ...(vsmovData?.movie?.sources || {}),
    ...(hhpandaData?.movie?.sources || {}),
  };

  const episodesBySource = {};
  if (isDonghuaFinal && hhpandaData) {
    // 100% HHPanda episodes for Chinese Donghua
    episodesBySource.hhpanda = hhpandaData.episodes;
    if (/\b4k\b/i.test(hhpandaData.movie.quality || '')) {
      baseMovie.quality = '4K';
    }
  } else {
    if (phimData?.episodes?.length) episodesBySource.phimapi = phimData.episodes;
    if (vsmovData?.episodes?.length) {
      episodesBySource.vsmov = vsmovData.episodes;
      if (
        vsmovData.episodes.some((s) => /\b4k\b/i.test(s.server_name)) ||
        /\b4k\b/i.test(vsmovData.movie.quality || '')
      ) {
        baseMovie.quality = '4K';
      }
    }
    if (hhpandaData?.episodes?.length) {
      episodesBySource.hhpanda = hhpandaData.episodes;
      if (/\b4k\b/i.test(hhpandaData.movie.quality || '')) {
        baseMovie.quality = '4K';
      }
    }
  }

  baseMovie.sources = nextSources;
  const savePromise = catalog.saveMovieDetail({
    slug,
    movie: baseMovie,
    sources: nextSources,
    episodesBySource,
  });
  scheduleBg(ctx, savePromise);

  return {
    movie: baseMovie,
    episodesBySource,
    donghuaOnly: isDonghuaFinal && Boolean(episodesBySource.hhpanda?.length),
  };
}

async function handleTitleDetail(slug, ctx = null, env = null) {
  const catalog = getCatalog(env);
  const streamSecret = getStreamSecret(env);
  const now = Date.now();

  let existing = null;
  try {
    existing = await catalog.getMovieDetail({ slug });
  } catch {
    existing = null;
  }

  const cachedEpSources = existing?.episodesBySource || {};
  const hasCachedEpisodes = Object.values(cachedEpSources).some(
    (arr) => Array.isArray(arr) && arr.length > 0
  );

  if (existing?.movie && hasCachedEpisodes) {
    const age = now - (existing.detailUpdatedAt || 0);
    const donghuaOnly =
      (existing.primarySource === 'hhpanda' || isChineseDonghua(existing.movie)) &&
      Boolean(cachedEpSources.hhpanda?.length);

    if (age >= DETAIL_FRESH_MS && age < DETAIL_STALE_MS) {
      scheduleBg(ctx, refreshMovieDetailFromSources(slug, existing, catalog, ctx));
    }

    if (age < DETAIL_STALE_MS) {
      const episodes = await presentEpisodes(cachedEpSources, streamSecret, { donghuaOnly });
      if (episodes.length > 0) {
        return {
          status: true,
          movie: presentMovieItem(existing.movie),
          episodes,
        };
      }
    }
  }

  const refreshed = await refreshMovieDetailFromSources(slug, existing, catalog, ctx);
  if (!refreshed) {
    if (existing?.movie && hasCachedEpisodes) {
      const donghuaOnly =
        (existing.primarySource === 'hhpanda' || isChineseDonghua(existing.movie)) &&
        Boolean(cachedEpSources.hhpanda?.length);
      return {
        status: true,
        movie: presentMovieItem(existing.movie),
        episodes: await presentEpisodes(cachedEpSources, streamSecret, { donghuaOnly }),
      };
    }
    return null;
  }

  return {
    status: true,
    movie: presentMovieItem(refreshed.movie),
    episodes: await presentEpisodes(refreshed.episodesBySource, streamSecret, {
      donghuaOnly: refreshed.donghuaOnly,
    }),
  };
}

async function refreshSearchIntoCatalog(normalizedQuery, safeYear, catalog, ctx) {
  await ensureHhpandaSeeded(catalog);
  const [phimRes, vsmovRes, hpRes] = await Promise.allSettled([
    searchPhimApiRaw(normalizedQuery, 1, CANONICAL_SEARCH_LIMIT, safeYear, ctx, {
      timeoutMs: SEARCH_PRIMARY_TIMEOUT_MS,
      retries: 1,
    }),
    withSoftTimeout(
      searchVsmovItems(normalizedQuery, CANONICAL_SECONDARY_SEARCH_LIMIT, ctx, {
        timeoutMs: SEARCH_SECONDARY_TIMEOUT_MS,
        retries: 0,
      }),
      SEARCH_SECONDARY_TIMEOUT_MS,
      []
    ),
    withSoftTimeout(
      searchHhpandaItems(normalizedQuery, CANONICAL_SECONDARY_SEARCH_LIMIT, {
        timeoutMs: SEARCH_SECONDARY_TIMEOUT_MS,
        allowReprobe: false,
        ctx,
      }),
      SEARCH_SECONDARY_TIMEOUT_MS,
      []
    ),
  ]);

  const phimItems = phimRes.status === 'fulfilled' ? phimRes.value.items : [];
  const vsmovItems = vsmovRes.status === 'fulfilled' ? vsmovRes.value : [];
  const hpItems = hpRes.status === 'fulfilled' ? hpRes.value : [];

  const toUpsert = [...hpItems, ...phimItems, ...vsmovItems];
  if (toUpsert.length > 0) {
    await catalog.upsertMovies({ movies: toUpsert }).catch(() => {});
  }
  return { phimRes, phimItems, vsmovItems, hpItems };
}

async function handleFind(keyword, page = 1, limit = 48, year = '', ctx = null, env = null) {
  const trimmed = String(keyword || '').replace(/\s+/g, ' ').trim().slice(0, 100);
  const safePage = Math.max(1, Number.isFinite(page) ? page : 1);
  const safeLimit = Math.min(48, Math.max(1, Number.isFinite(limit) ? limit : 24));
  const rawYear = String(year || '').trim();
  const safeYear = /^(19|20)\d{2}$/.test(rawYear) ? rawYear : '';

  if (!trimmed && !safeYear) {
    return {
      items: [],
      cdnDomain: '',
      pagination: {
        totalItems: 0,
        totalItemsPerPage: safeLimit,
        currentPage: 1,
        totalPages: 1,
      },
    };
  }

  // Year-only search (either explicit ?year=YYYY or pure 4-digit year typed in keyword)
  const isPureYearQuery = !safeYear && /^(19|20)\d{2}$/.test(trimmed);
  if ((!trimmed && safeYear) || isPureYearQuery) {
    const targetYear = safeYear || trimmed;
    return fetchPhimApiCatalog(
      new URLSearchParams({
        year: targetYear,
        page: String(safePage),
        limit: String(safeLimit),
      }),
      ctx,
      env
    );
  }

  const catalog = getCatalog(env);
  const normalizedQuery = trimmed.toLowerCase();
  const yearNum = safeYear ? Number(safeYear) : 0;
  const minHitThreshold = Math.min(safeLimit, 6);

  // 1. SQLite FTS5 first — instant millisecond responses
  let dbResult = null;
  try {
    dbResult = await catalog.searchMovies({
      q: normalizedQuery,
      page: safePage,
      limit: CANONICAL_SEARCH_LIMIT,
      year: safeYear,
    });
  } catch {
    dbResult = null;
  }

  if (
    dbResult &&
    (dbResult.items.length >= minHitThreshold || (safePage > 1 && dbResult.items.length > 0))
  ) {
    if (safePage === 1) {
      const bgKey = `${normalizedQuery}|${safeYear}`;
      const lastRef = searchRefreshedMap.get(bgKey) || 0;
      if (Date.now() - lastRef > SEARCH_BG_REFRESH_MS) {
        if (searchRefreshedMap.size > 500) searchRefreshedMap.clear();
        searchRefreshedMap.set(bgKey, Date.now());
        scheduleBg(ctx, refreshSearchIntoCatalog(normalizedQuery, safeYear, catalog, ctx));
      }
    }

    const items = dbResult.items.slice(0, safeLimit).map(presentMovieItem).filter(Boolean);
    const totalItems = dbResult.pagination?.totalItems ?? dbResult.items.length;
    const totalItemsPerPage = safeLimit;
    return {
      items,
      cdnDomain: '',
      pagination: {
        totalItems,
        totalItemsPerPage,
        currentPage: safePage,
        totalPages: Math.max(1, Math.ceil(totalItems / totalItemsPerPage)),
      },
    };
  }

  // 2. Fallback / cold cache: query upstreams in parallel and write-through to SQLite
  await ensureHhpandaSeeded(catalog);
  const [phimSearchRes, vsmovSearchRes, hhpandaSearchRes] = await Promise.allSettled([
    searchPhimApiRaw(normalizedQuery, safePage, CANONICAL_SEARCH_LIMIT, safeYear, ctx, {
      timeoutMs: SEARCH_PRIMARY_TIMEOUT_MS,
      retries: 1,
    }),
    safePage === 1
      ? withSoftTimeout(
          searchVsmovItems(normalizedQuery, CANONICAL_SECONDARY_SEARCH_LIMIT, ctx, {
            timeoutMs: SEARCH_SECONDARY_TIMEOUT_MS,
            retries: 0,
          }),
          SEARCH_SECONDARY_TIMEOUT_MS,
          []
        )
      : Promise.resolve([]),
    safePage === 1
      ? withSoftTimeout(
          searchHhpandaItems(normalizedQuery, CANONICAL_SECONDARY_SEARCH_LIMIT, {
            timeoutMs: SEARCH_SECONDARY_TIMEOUT_MS,
            allowReprobe: false,
            ctx,
          }),
          SEARCH_SECONDARY_TIMEOUT_MS,
          []
        )
      : Promise.resolve([]),
  ]);

  const phimSearch =
    phimSearchRes.status === 'fulfilled'
      ? phimSearchRes.value
      : { items: [], totalItems: 0, totalItemsPerPage: safeLimit, currentPage: safePage };
  const vsmovItems = vsmovSearchRes.status === 'fulfilled' ? vsmovSearchRes.value : [];
  const hhpandaItems = hhpandaSearchRes.status === 'fulfilled' ? hhpandaSearchRes.value : [];

  if (
    phimSearchRes.status === 'rejected' &&
    vsmovItems.length === 0 &&
    hhpandaItems.length === 0 &&
    (!dbResult || dbResult.items.length === 0)
  ) {
    throw phimSearchRes.reason;
  }

  // Persist raw items with source tags into SQLite in background
  const rawToSave = [...hhpandaItems, ...phimSearch.items, ...vsmovItems];
  if (rawToSave.length > 0) {
    scheduleBg(ctx, catalog.upsertMovies({ movies: rawToSave }));
  }

  // Merge giving HHPanda priority for Chinese Donghua
  const mergedItems = [...(dbResult?.items || [])];
  const pushUniquePreferDonghua = (candidate) => {
    const existingIdx = mergedItems.findIndex((it) => isSameMovie(it, candidate));
    if (existingIdx >= 0) {
      const existing = mergedItems[existingIdx];
      if (candidate.primary_source === 'hhpanda' && existing.primary_source !== 'hhpanda') {
        mergedItems[existingIdx] = candidate;
      } else {
        if (/\b4k\b/i.test(candidate.quality || '')) existing.quality = '4K';
        if (candidate.episode_current && !existing.episode_current) {
          existing.episode_current = candidate.episode_current;
        }
      }
    } else {
      mergedItems.push(candidate);
    }
  };

  for (const hItem of hhpandaItems) pushUniquePreferDonghua(hItem);
  for (const pItem of phimSearch.items) pushUniquePreferDonghua(pItem);
  for (const vItem of vsmovItems) pushUniquePreferDonghua(vItem);

  const yearFiltered = yearNum
    ? mergedItems.filter((item) => item.year && Number(item.year) === yearNum)
    : mergedItems;

  const fullItems = yearFiltered.slice(0, CANONICAL_SEARCH_LIMIT);
  const items = fullItems.slice(0, safeLimit).map(presentMovieItem).filter(Boolean);
  const totalItems = yearNum
    ? fullItems.length
    : Math.max(phimSearch.totalItems, fullItems.length);
  const totalItemsPerPage = Math.max(1, phimSearch.totalItemsPerPage || safeLimit);
  const totalPages = Math.max(1, Math.ceil(totalItems / totalItemsPerPage));

  return {
    items,
    cdnDomain: '',
    pagination: {
      totalItems,
      totalItemsPerPage,
      currentPage: phimSearch.currentPage ?? safePage,
      totalPages,
    },
  };
}

function jsonResponse(status, payload) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function encodedJsonResponse(status, payload, extraHeaders = {}) {
  return new Response(JSON.stringify(encodePayload(payload)), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-XP-Enc': '1',
      ...extraHeaders,
    },
  });
}

function checkRateLimit(clientIp, map = rateMap, maxReq = RATE_MAX_REQ) {
  const ip = clientIp || 'local';
  const now = Date.now();
  const entry = map.get(ip);
  if (!entry || entry.resetAt <= now) {
    if (map === rateMap) pruneRateMap(now);
    else if (map.size >= MAX_RATE_ENTRIES) {
      for (const [k, v] of map) {
        if (!v || v.resetAt <= now) map.delete(k);
      }
      if (map.size >= MAX_RATE_ENTRIES) {
        const oldest = map.keys().next().value;
        if (oldest !== undefined) map.delete(oldest);
      }
    }
    map.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return true;
  }
  entry.count += 1;
  return entry.count <= maxReq;
}

function isSameOriginHeaders(request) {
  const reqHost = (
    request.headers.get('host') || new URL(request.url).host
  ).toLowerCase();
  const origin = request.headers.get('origin');
  const referer = request.headers.get('referer');
  const secFetchSite = (request.headers.get('sec-fetch-site') || '').toLowerCase();

  if (secFetchSite && secFetchSite !== 'same-origin' && secFetchSite !== 'same-site') {
    return false;
  }

  if (origin) {
    try {
      if (new URL(origin).host.toLowerCase() !== reqHost) return false;
    } catch {
      return false;
    }
  }

  if (referer) {
    try {
      if (new URL(referer).host.toLowerCase() !== reqHost) return false;
    } catch {
      return false;
    }
  }

  return true;
}

function isAuthorizedClient(request) {
  const token = request.headers.get('x-hh-client');
  if (token !== 'hhflix-web') return false;
  if (!isSameOriginHeaders(request)) return false;

  const ts = Number.parseInt(request.headers.get('x-xp-ts') || '', 10);
  const sig = request.headers.get('x-xp-sig') || '';
  if (!Number.isFinite(ts) || !sig) return false;

  const nowSec = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSec - ts) > SIGNATURE_TOLERANCE_SEC) return false;

  const parsed = new URL(request.url);
  const expectedSig = signRequest(`${parsed.pathname}${parsed.search}`, ts);
  return sig === expectedSig;
}

async function handleAssetProxy(request, parsedUrl, clientIp) {
  const secFetchSite = (request.headers.get('sec-fetch-site') || '').toLowerCase();
  if (secFetchSite === 'cross-site') {
    return new Response(null, { status: 403 });
  }

  const reqHost = (request.headers.get('host') || parsedUrl.host).toLowerCase();
  const referer = request.headers.get('referer');
  if (referer) {
    try {
      if (new URL(referer).host.toLowerCase() !== reqHost) {
        return new Response(null, { status: 403 });
      }
    } catch {
      return new Response(null, { status: 403 });
    }
  }

  if (!checkRateLimit(clientIp, assetRateMap, ASSET_RATE_MAX_REQ)) {
    return new Response(null, { status: 429 });
  }

  const token = parsedUrl.searchParams.get('k');
  if (!token) return new Response(null, { status: 400 });

  let targetUrl = '';
  try {
    targetUrl = decodeAssetToken(token);
  } catch {
    return new Response(null, { status: 400 });
  }

  let parsedTarget;
  try {
    parsedTarget = new URL(targetUrl);
  } catch {
    return new Response(null, { status: 400 });
  }

  if (parsedTarget.protocol !== 'https:' || !isAllowedImageHost(parsedTarget.hostname)) {
    return new Response(null, { status: 403 });
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  let upstreamRes;
  try {
    upstreamRes = await fetch(parsedTarget.toString(), {
      headers: {
        Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
        'User-Agent': BROWSER_USER_AGENT,
      },
      signal: controller.signal,
      cf: {
        cacheTtl: 86400,
        cacheEverything: true,
      },
    });
  } catch {
    return new Response(null, { status: 502 });
  } finally {
    clearTimeout(timeoutId);
  }

  if (!upstreamRes.ok) {
    return new Response(null, { status: upstreamRes.status });
  }

  return new Response(upstreamRes.body, {
    status: 200,
    headers: {
      'Content-Type': upstreamRes.headers.get('content-type') || 'image/jpeg',
      'Cache-Control': 'public, max-age=86400, immutable',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

function checkSameOriginMediaRequest(request, parsedUrl) {
  const secFetchSite = (request.headers.get('sec-fetch-site') || '').toLowerCase();
  if (secFetchSite === 'cross-site') return false;
  const reqHost = (request.headers.get('host') || parsedUrl.host).toLowerCase();
  const referer = request.headers.get('referer');
  if (referer) {
    try {
      if (new URL(referer).host.toLowerCase() !== reqHost) return false;
    } catch {
      return false;
    }
  }
  return true;
}

async function handleStreamProxy(request, parsedUrl, clientIp, env) {
  if (!checkSameOriginMediaRequest(request, parsedUrl)) {
    return new Response(null, { status: 403 });
  }
  if (!checkRateLimit(clientIp, streamRateMap, STREAM_RATE_MAX_REQ)) {
    return new Response(null, { status: 429 });
  }

  const token = parsedUrl.searchParams.get('t') || '';
  const streamSecret = getStreamSecret(env);
  const payload = await verifyStreamToken(token, streamSecret);
  if (!payload || !payload.u || !isSafeUpstreamUrl(payload.u)) {
    return new Response(null, { status: 403 });
  }

  const fetchHeaders = {
    Accept: '*/*',
    'Accept-Language': 'vi-VN,vi;q=0.9,en;q=0.8',
    'User-Agent': BROWSER_USER_AGENT,
  };
  if (payload.r && isSafeUpstreamUrl(payload.r)) {
    fetchHeaders.Referer = payload.r;
  }
  const rangeHeader = request.headers.get('range');
  if (rangeHeader) {
    fetchHeaders.Range = rangeHeader;
  }

  const isManifestHint = payload.k === 'm3u8' || parsedUrl.pathname.endsWith('.m3u8');
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), isManifestHint ? 9000 : 15000);
  let upstreamRes;
  try {
    upstreamRes = await fetch(payload.u, {
      method: 'GET',
      redirect: 'follow',
      headers: fetchHeaders,
      signal: controller.signal,
      ...(isManifestHint
        ? {}
        : {
            cf: {
              cacheTtl: 3600,
              cacheEverything: true,
            },
          }),
    });
  } catch {
    return new Response(null, { status: 502 });
  } finally {
    clearTimeout(timeoutId);
  }

  if (!upstreamRes.ok && upstreamRes.status !== 206) {
    return new Response(null, { status: upstreamRes.status });
  }

  const finalUrl = upstreamRes.url || payload.u;
  if (!isSafeUpstreamUrl(finalUrl)) {
    return new Response(null, { status: 403 });
  }

  const ct = (upstreamRes.headers.get('content-type') || '').toLowerCase();
  const looksLikeManifest =
    isManifestHint || ct.includes('mpegurl') || ct.includes('x-mpegurl');

  if (looksLikeManifest) {
    const text = await upstreamRes.text();
    if (text.trimStart().startsWith('#EXTM3U')) {
      const rewritten = await rewriteHlsManifest(text, finalUrl, payload.r || '', streamSecret);
      return new Response(rewritten, {
        status: 200,
        headers: {
          'Content-Type': 'application/vnd.apple.mpegurl; charset=utf-8',
          'Cache-Control': 'private, max-age=30',
          'X-Content-Type-Options': 'nosniff',
          'Referrer-Policy': 'no-referrer',
        },
      });
    }
    return new Response(text, {
      status: upstreamRes.status,
      headers: {
        'Content-Type': upstreamRes.headers.get('content-type') || 'application/octet-stream',
        'Cache-Control': 'public, max-age=3600',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }

  const outHeaders = new Headers({
    'Content-Type': upstreamRes.headers.get('content-type') || 'application/octet-stream',
    'Cache-Control': 'public, max-age=3600',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
  });
  for (const h of ['content-range', 'accept-ranges', 'content-length']) {
    const val = upstreamRes.headers.get(h);
    if (val) outHeaders.set(h, val);
  }
  return new Response(upstreamRes.body, {
    status: upstreamRes.status,
    headers: outHeaders,
  });
}

async function handleFrameProxy(request, parsedUrl, clientIp, env) {
  if (!checkSameOriginMediaRequest(request, parsedUrl)) {
    return new Response(null, { status: 403 });
  }
  if (!checkRateLimit(clientIp, assetRateMap, ASSET_RATE_MAX_REQ)) {
    return new Response(null, { status: 429 });
  }

  const token = parsedUrl.searchParams.get('t') || '';
  const streamSecret = getStreamSecret(env);
  const payload = await verifyStreamToken(token, streamSecret);
  if (!payload) {
    return new Response(null, { status: 403 });
  }

  const htmlHeaders = {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
    'X-Robots-Tag': 'noindex, nofollow',
    'X-Content-Type-Options': 'nosniff',
  };

  if (payload.k === 'hp') {
    const catalog = getCatalog(env);
    await ensureHhpandaSeeded(catalog);
    const play = await hhpandaPlay(payload.p, payload.e, payload.s, payload.q).catch(() => null);
    const targetUrl = play?.play?.url;
    if (!targetUrl || !isSafeUpstreamUrl(targetUrl)) {
      return new Response(null, { status: 404 });
    }
    if (/\.m3u8(\?|$)/i.test(targetUrl)) {
      const m3u8Token = await signStreamToken(
        { k: 'm3u8', u: targetUrl, r: safeOriginReferer(targetUrl) },
        streamSecret
      );
      return new Response(buildHlsFrameHtml(`/api/v1/stream/p.m3u8?t=${m3u8Token}`), {
        status: 200,
        headers: htmlHeaders,
      });
    }
    try {
      const parsedTarget = new URL(targetUrl);
      if (
        parsedTarget.protocol === 'https:' &&
        SF_EMBED_HOSTS.has(parsedTarget.hostname.toLowerCase()) &&
        parsedTarget.pathname.startsWith('/embed/')
      ) {
        let fallbackUrl = '';
        const curQuality = String(payload.q || 'pro');
        if (curQuality !== 'pro') {
          try {
            const fbToken = await signStreamToken(
              { k: 'hp', p: payload.p, e: payload.e, s: payload.s, q: 'pro' },
              streamSecret
            );
            fallbackUrl = `/api/v1/frame?t=${fbToken}`;
          } catch {
            fallbackUrl = '';
          }
        }
        const html = await fetchSfEmbedHtml(
          parsedTarget,
          request.headers.get('user-agent') || '',
          fallbackUrl
        );
        if (!html) return new Response(null, { status: 502 });
        return new Response(html, { status: 200, headers: htmlHeaders });
      }
    } catch {
      // Fall through to the generic wrapper
    }
    return new Response(buildFrameWrapperHtml(targetUrl), {
      status: 200,
      headers: htmlHeaders,
    });
  }

  if (payload.k === 'embed' && payload.u && isSafeUpstreamUrl(payload.u)) {
    return new Response(buildFrameWrapperHtml(payload.u), {
      status: 200,
      headers: htmlHeaders,
    });
  }

  return new Response(null, { status: 400 });
}

async function handleHhpandaEmbedRedirect(request, parsedUrl, clientIp, env) {
  if (!checkSameOriginMediaRequest(request, parsedUrl)) {
    return new Response(null, { status: 403 });
  }
  if (!checkRateLimit(clientIp, assetRateMap, ASSET_RATE_MAX_REQ)) {
    return new Response(null, { status: 429 });
  }

  const token = parsedUrl.searchParams.get('k');
  if (!token) return new Response(null, { status: 400 });

  let decoded = '';
  try {
    decoded = decodeAssetToken(token);
  } catch {
    return new Response(null, { status: 400 });
  }

  const [tag, postId, epSlug, serverId, quality] = decoded.split('|');
  if (
    tag !== 'hp' ||
    !/^\d{1,10}$/.test(postId || '') ||
    !/^[a-zA-Z0-9_-]{1,40}$/.test(epSlug || '') ||
    !/^[12]$/.test(serverId || '')
  ) {
    return new Response(null, { status: 400 });
  }

  const streamSecret = getStreamSecret(env);
  const signed = await signStreamToken(
    { k: 'hp', p: postId, e: epSlug, s: serverId, q: quality || 'pro' },
    streamSecret
  );
  return new Response(null, {
    status: 302,
    headers: {
      Location: `/api/v1/frame?t=${signed}`,
      'Cache-Control': 'no-store',
    },
  });
}

async function fetchSfEmbedHtml(targetUrl, userAgent = '', fallbackUrl = '') {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch(targetUrl.toString(), {
      headers: {
        'User-Agent': String(userAgent || '').trim() || BROWSER_USER_AGENT,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'vi-VN,vi;q=0.9,en;q=0.8',
        Referer: `${targetUrl.origin}/`,
      },
      redirect: 'follow',
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const html = await res.text();
    return buildSfEmbedHtml(html, {
      host: targetUrl.hostname.toLowerCase(),
      path: targetUrl.pathname,
      fallbackUrl,
    });
  } catch {
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
}

async function handleSfProxy(request, parsedUrl, clientIp) {
  if (!checkSameOriginMediaRequest(request, parsedUrl)) {
    return new Response(null, { status: 403 });
  }
  if (!checkRateLimit(clientIp, streamRateMap, STREAM_RATE_MAX_REQ)) {
    return new Response(null, { status: 429 });
  }

  const cleanPath = parsedUrl.pathname.replace(/^\/api\/v1\/sf\//, '');
  const slash = cleanPath.indexOf('/');
  if (slash <= 0) return new Response(null, { status: 400 });
  const host = cleanPath.slice(0, slash).toLowerCase();
  const rest = cleanPath.slice(slash + 1);
  if (!isSfProxyHost(host) || !rest) {
    return new Response(null, { status: 404 });
  }

  const method = request.method === 'POST' ? 'POST' : 'GET';
  let body;
  if (method === 'POST') {
    const buf = await request.arrayBuffer();
    if (buf.byteLength > 64 * 1024) {
      return new Response(null, { status: 413 });
    }
    body = buf;
  }

  const isEmbedHost = SF_EMBED_HOSTS.has(host);
  const clientUa = request.headers.get('user-agent') || '';
  const headers = {
    Accept: request.headers.get('accept') || '*/*',
    'Accept-Language': request.headers.get('accept-language') || 'vi-VN,vi;q=0.9,en;q=0.8',
    'User-Agent': String(clientUa).trim() || BROWSER_USER_AGENT,
    Referer: isEmbedHost ? `https://${host}/` : 'https://streamfree.vip/',
  };
  if (!isEmbedHost) {
    headers.Origin = 'https://streamfree.vip';
  }
  const range = request.headers.get('range');
  if (range) headers.Range = range;
  const contentType = request.headers.get('content-type');
  if (contentType) headers['Content-Type'] = contentType;

  const isStaticAsset = /^public\//i.test(rest);
  const isMediaSegment = /\.(ts|m4s)$/i.test(rest) || (!isEmbedHost && /\.html$/i.test(rest));
  const target = `https://${host}/${rest}${parsedUrl.search}`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 15000);
  let upstream;
  try {
    upstream = await fetch(target, {
      method,
      headers,
      body,
      redirect: 'follow',
      signal: controller.signal,
      ...(isStaticAsset && method === 'GET' && !range
        ? { cf: { cacheTtl: 86400, cacheEverything: true } }
        : {}),
    });
  } catch {
    return new Response(null, { status: 502 });
  } finally {
    clearTimeout(timeoutId);
  }

  const ct = upstream.headers.get('content-type') || 'application/octet-stream';
  const isAppBundle = /^public\/static\/app\.[0-9a-f]+\.js$/i.test(rest) && method === 'GET';
  if (isAppBundle && upstream.ok) {
    const text = await upstream.text();
    return new Response(wrapSfAppBundle(text), {
      status: 200,
      headers: {
        'Content-Type': 'application/javascript; charset=utf-8',
        'Cache-Control': 'public, max-age=86400, immutable',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }

  const cacheControl = isStaticAsset
    ? 'public, max-age=86400, immutable'
    : isMediaSegment
      ? 'private, max-age=3600'
      : 'no-store';
  const outHeaders = new Headers({
    'Content-Type': ct,
    'Cache-Control': cacheControl,
    'X-Content-Type-Options': 'nosniff',
  });
  for (const h of ['content-range', 'accept-ranges']) {
    const val = upstream.headers.get(h);
    if (val) outHeaders.set(h, val);
  }
  return new Response(upstream.body, {
    status: upstream.status,
    headers: outHeaders,
  });
}

const MAX_POST_BODY_BYTES = 4096;
const SESSION_TTL_SEC = 30 * 24 * 60 * 60;
const USERNAME_REGEX = /^[a-zA-Z0-9_]{3,24}$/;
const POST_ALLOWED_ROUTES = new Set([
  '/stats/ping',
  '/stats/leave',
  '/auth/register',
  '/auth/login',
  '/auth/logout',
  '/ratings',
  '/comments',
  '/comments/like',
  '/comments/delete',
]);

function getTracker(env) {
  if (env?.WATCH_TRACKER) {
    return typeof env.WATCH_TRACKER.getByName === 'function'
      ? env.WATCH_TRACKER.getByName('global-stats')
      : env.WATCH_TRACKER.get(env.WATCH_TRACKER.idFromName('global-stats'));
  }
  return localWatchTracker;
}

function sanitizeStatsStr(val, maxLen) {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function sanitizeThumbUrl(val) {
  const s = sanitizeStatsStr(val, 512);
  if (!s) return '';
  if (s.startsWith('/api/v1/asset?') || s.startsWith('https://')) {
    return s;
  }
  return '';
}

async function readBoundedJsonBody(request) {
  const raw = await request.text();
  if (textEncoder.encode(raw).length > MAX_POST_BODY_BYTES) {
    throw new Error('Payload too large');
  }
  const parsed = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Invalid JSON object');
  }
  return parsed;
}

function isHttpsRequest(request) {
  try {
    if (new URL(request.url).protocol === 'https:') return true;
  } catch {
    // Ignore URL parse error
  }
  if ((request.headers.get('x-forwarded-proto') || '').toLowerCase() === 'https') {
    return true;
  }
  const cfVisitor = request.headers.get('cf-visitor') || '';
  return cfVisitor.includes('"https"');
}

async function resolveCurrentUser(request, tracker) {
  const token = parseCookie(request.headers.get('cookie') || '', 'xp_sid');
  if (!token) return null;
  const tokenHash = await hashSessionToken(token);
  return tracker.getSessionUser({ tokenHash });
}

/**
 * Pure Web-Standard handler for /api/v1/* (Cloudflare Workers + Node).
 */
export async function handleWebApiRequest(request, clientIp = 'local', ctx = null, env = null) {
  const parsedUrl = new URL(request.url);
  const cleanPath = parsedUrl.pathname.replace(/^\/api\/v1/, '') || '/';
  const isPostAllowed = POST_ALLOWED_ROUTES.has(cleanPath) || cleanPath.startsWith('/sf/');

  if (request.method !== 'GET' && !(request.method === 'POST' && isPostAllowed)) {
    return jsonResponse(405, { error: 'Method Not Allowed' });
  }

  if (cleanPath === '/asset') {
    return handleAssetProxy(request, parsedUrl, clientIp);
  }

  if (cleanPath === '/stream' || cleanPath.startsWith('/stream/')) {
    return handleStreamProxy(request, parsedUrl, clientIp, env);
  }

  if (cleanPath === '/frame') {
    return handleFrameProxy(request, parsedUrl, clientIp, env);
  }

  if (cleanPath === '/embed') {
    return handleHhpandaEmbedRedirect(request, parsedUrl, clientIp, env);
  }

  if (cleanPath.startsWith('/sf/')) {
    return handleSfProxy(request, parsedUrl, clientIp);
  }

  if (!isAuthorizedClient(request)) {
    return jsonResponse(403, { error: 'Forbidden' });
  }

  if (!checkRateLimit(clientIp)) {
    return jsonResponse(429, { error: 'Too Many Requests' });
  }

  try {
    if (cleanPath === '/auth/me' && request.method === 'GET') {
      const tracker = getTracker(env);
      const user = await resolveCurrentUser(request, tracker);
      return encodedJsonResponse(200, { user });
    }

    if (cleanPath === '/auth/register' && request.method === 'POST') {
      let body;
      try {
        body = await readBoundedJsonBody(request);
      } catch (err) {
        return jsonResponse(400, {
          error: err instanceof Error ? err.message : 'Dữ liệu không hợp lệ',
        });
      }

      const username = sanitizeStatsStr(body.username, 32);
      const displayName = sanitizeStatsStr(body.displayName, 32) || username;
      const password = typeof body.password === 'string' ? body.password : '';

      if (!USERNAME_REGEX.test(username)) {
        return jsonResponse(400, {
          error: 'Tên đăng nhập dài 3–24 ký tự, chỉ gồm chữ, số và dấu gạch dưới (_)',
        });
      }
      if (displayName.length < 2 || displayName.length > 32) {
        return jsonResponse(400, { error: 'Tên hiển thị phải từ 2–32 ký tự' });
      }
      if (password.length < 6 || password.length > 72) {
        return jsonResponse(400, { error: 'Mật khẩu phải từ 6–72 ký tự' });
      }

      const tracker = getTracker(env);
      const passwordHash = await hashPassword(password);
      const token = generateSessionToken();
      const tokenHash = await hashSessionToken(token);
      const expiresAt = Date.now() + SESSION_TTL_SEC * 1000;
      const id = `u_${crypto.randomUUID()}`;
      const avatarColor = pickAvatarColor(username);

      const res = await tracker.registerUser({
        id,
        username,
        displayName,
        passwordHash,
        avatarColor,
        tokenHash,
        expiresAt,
      });

      if (!res.ok) {
        return jsonResponse(res.status || 409, { error: res.error || 'Đăng ký thất bại' });
      }

      const cookie = buildSessionCookie(token, isHttpsRequest(request), SESSION_TTL_SEC);
      return encodedJsonResponse(201, { user: res.user }, { 'Set-Cookie': cookie });
    }

    if (cleanPath === '/auth/login' && request.method === 'POST') {
      let body;
      try {
        body = await readBoundedJsonBody(request);
      } catch (err) {
        return jsonResponse(400, {
          error: err instanceof Error ? err.message : 'Dữ liệu không hợp lệ',
        });
      }

      const username = sanitizeStatsStr(body.username, 32);
      const password = typeof body.password === 'string' ? body.password : '';
      if (!username || !password) {
        return jsonResponse(400, { error: 'Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu' });
      }

      const tracker = getTracker(env);
      const found = await tracker.getUserByUsername({ username });
      if (!found || !(await verifyPassword(password, found.passwordHash))) {
        return jsonResponse(401, { error: 'Sai tên đăng nhập hoặc mật khẩu' });
      }

      const token = generateSessionToken();
      const tokenHash = await hashSessionToken(token);
      const expiresAt = Date.now() + SESSION_TTL_SEC * 1000;
      await tracker.createAuthSession({ userId: found.id, tokenHash, expiresAt });

      const cookie = buildSessionCookie(token, isHttpsRequest(request), SESSION_TTL_SEC);
      return encodedJsonResponse(
        200,
        {
          user: {
            id: found.id,
            username: found.username,
            displayName: found.displayName,
            avatarColor: found.avatarColor,
            createdAt: found.createdAt,
          },
        },
        { 'Set-Cookie': cookie }
      );
    }

    if (cleanPath === '/auth/logout' && request.method === 'POST') {
      const tracker = getTracker(env);
      const token = parseCookie(request.headers.get('cookie') || '', 'xp_sid');
      if (token) {
        const tokenHash = await hashSessionToken(token);
        await tracker.deleteAuthSession({ tokenHash });
      }
      const clearCookie = buildSessionCookie('', isHttpsRequest(request), 0);
      return encodedJsonResponse(200, { ok: true }, { 'Set-Cookie': clearCookie });
    }

    if (cleanPath === '/ratings' && request.method === 'GET') {
      const slug = sanitizeStatsStr(parsedUrl.searchParams.get('slug') || '', 160);
      if (!slug) {
        return jsonResponse(400, { error: 'Missing slug' });
      }
      const tracker = getTracker(env);
      const user = await resolveCurrentUser(request, tracker);
      const data = await tracker.getRatingSummary({ slug, userId: user?.id || '' });
      return encodedJsonResponse(200, data);
    }

    if (cleanPath === '/ratings' && request.method === 'POST') {
      const tracker = getTracker(env);
      const user = await resolveCurrentUser(request, tracker);
      if (!user) {
        return jsonResponse(401, { error: 'Vui lòng đăng nhập để đánh giá phim' });
      }

      let body;
      try {
        body = await readBoundedJsonBody(request);
      } catch (err) {
        return jsonResponse(400, {
          error: err instanceof Error ? err.message : 'Dữ liệu không hợp lệ',
        });
      }

      const slug = sanitizeStatsStr(body.slug, 160);
      const score = Number(body.score);
      if (!slug || !Number.isInteger(score) || score < 0 || score > 5) {
        return jsonResponse(400, { error: 'Điểm đánh giá không hợp lệ (1–5 sao)' });
      }

      const data = await tracker.setMovieRating({ slug, userId: user.id, score });
      return encodedJsonResponse(200, data);
    }

    if (cleanPath === '/comments' && request.method === 'GET') {
      const slug = sanitizeStatsStr(parsedUrl.searchParams.get('slug') || '', 160);
      if (!slug) {
        return jsonResponse(400, { error: 'Missing slug' });
      }
      const sortRaw = sanitizeStatsStr(parsedUrl.searchParams.get('sort') || 'newest', 16);
      const sort = sortRaw === 'top' ? 'top' : 'newest';
      const limit = Number.parseInt(parsedUrl.searchParams.get('limit') || '20', 10) || 20;
      const offset = Number.parseInt(parsedUrl.searchParams.get('offset') || '0', 10) || 0;

      const tracker = getTracker(env);
      const user = await resolveCurrentUser(request, tracker);
      const data = await tracker.getComments({
        slug,
        userId: user?.id || '',
        sort,
        limit,
        offset,
      });
      return encodedJsonResponse(200, data);
    }

    if (cleanPath === '/comments' && request.method === 'POST') {
      const tracker = getTracker(env);
      const user = await resolveCurrentUser(request, tracker);
      if (!user) {
        return jsonResponse(401, { error: 'Vui lòng đăng nhập để bình luận' });
      }

      let body;
      try {
        body = await readBoundedJsonBody(request);
      } catch (err) {
        return jsonResponse(400, {
          error: err instanceof Error ? err.message : 'Dữ liệu không hợp lệ',
        });
      }

      const slug = sanitizeStatsStr(body.slug, 160);
      const episodeName = sanitizeStatsStr(body.episodeName, 80);
      const content = sanitizeStatsStr(body.content, 500);
      if (!slug) {
        return jsonResponse(400, { error: 'Missing slug' });
      }
      if (content.length < 2) {
        return jsonResponse(400, { error: 'Bình luận phải có ít nhất 2 ký tự' });
      }

      const res = await tracker.addComment({
        id: `c_${crypto.randomUUID()}`,
        slug,
        user,
        episodeName,
        content,
      });
      if (!res.ok) {
        return jsonResponse(res.status || 429, { error: res.error || 'Không thể gửi bình luận' });
      }
      return encodedJsonResponse(201, { comment: res.comment });
    }

    if (cleanPath === '/comments/like' && request.method === 'POST') {
      const tracker = getTracker(env);
      const user = await resolveCurrentUser(request, tracker);
      if (!user) {
        return jsonResponse(401, { error: 'Vui lòng đăng nhập để thích bình luận' });
      }

      let body;
      try {
        body = await readBoundedJsonBody(request);
      } catch (err) {
        return jsonResponse(400, {
          error: err instanceof Error ? err.message : 'Dữ liệu không hợp lệ',
        });
      }

      const commentId = sanitizeStatsStr(body.commentId, 160);
      if (!commentId) {
        return jsonResponse(400, { error: 'Missing commentId' });
      }

      const res = await tracker.toggleCommentLike({ commentId, userId: user.id });
      if (!res.ok) {
        return jsonResponse(res.status || 404, { error: res.error || 'Không tìm thấy bình luận' });
      }
      return encodedJsonResponse(200, { liked: res.liked, likesCount: res.likesCount });
    }

    if (cleanPath === '/comments/delete' && request.method === 'POST') {
      const tracker = getTracker(env);
      const user = await resolveCurrentUser(request, tracker);
      if (!user) {
        return jsonResponse(401, { error: 'Vui lòng đăng nhập' });
      }

      let body;
      try {
        body = await readBoundedJsonBody(request);
      } catch (err) {
        return jsonResponse(400, {
          error: err instanceof Error ? err.message : 'Dữ liệu không hợp lệ',
        });
      }

      const commentId = sanitizeStatsStr(body.commentId, 160);
      if (!commentId) {
        return jsonResponse(400, { error: 'Missing commentId' });
      }

      const res = await tracker.deleteComment({ commentId, userId: user.id });
      if (!res.ok) {
        return jsonResponse(res.status || 403, { error: res.error || 'Không thể xóa bình luận' });
      }
      return encodedJsonResponse(200, { ok: true });
    }

    if (cleanPath === '/stats' && request.method === 'GET') {
      const slug = sanitizeStatsStr(parsedUrl.searchParams.get('slug') || '', 160);
      const tracker = getTracker(env);
      const data = await tracker.getStats({ slug });
      return encodedJsonResponse(200, data);
    }

    if (cleanPath === '/stats/ping' && request.method === 'POST') {
      let body;
      try {
        body = await readBoundedJsonBody(request);
      } catch (err) {
        return jsonResponse(400, {
          error: err instanceof Error ? err.message : 'Invalid request body',
        });
      }
      const sessionId = sanitizeStatsStr(body.sessionId, 160);
      const viewerId = sanitizeStatsStr(body.viewerId, 160);
      const slug = sanitizeStatsStr(body.slug, 160);
      if (!sessionId || !viewerId || !slug) {
        return jsonResponse(400, { error: 'Missing required fields' });
      }
      const title = sanitizeStatsStr(body.title, 200) || slug;
      const episode = sanitizeStatsStr(body.episode, 80);
      const thumbUrl = sanitizeThumbUrl(body.thumbUrl);
      const isNewView = Boolean(body.isNewView);

      const tracker = getTracker(env);
      const data = await tracker.ping({
        sessionId,
        viewerId,
        slug,
        title,
        episode,
        thumbUrl,
        isNewView,
      });
      return encodedJsonResponse(200, data);
    }

    if (cleanPath === '/stats/leave' && request.method === 'POST') {
      let body;
      try {
        body = await readBoundedJsonBody(request);
      } catch (err) {
        return jsonResponse(400, {
          error: err instanceof Error ? err.message : 'Invalid request body',
        });
      }
      const sessionId = sanitizeStatsStr(body.sessionId, 160);
      if (!sessionId) {
        return jsonResponse(400, { error: 'Missing sessionId' });
      }
      const tracker = getTracker(env);
      const data = await tracker.leave({ sessionId });
      return encodedJsonResponse(200, data);
    }

    if (cleanPath === '/catalog') {
      const merged = parsedUrl.searchParams.get('merged');
      if (merged) {
        const cats = merged.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 4);
        const limitPerCat = parsedUrl.searchParams.get('limit') || '14';
        const results = await Promise.all(
          cats.map((cat) => {
            const p = new URLSearchParams({ category: cat, page: '1', limit: limitPerCat });
            return fetchPhimApiCatalog(p, ctx, env).catch(() => ({ items: [] }));
          })
        );
        const seen = new Set();
        const items = [];
        for (const r of results) {
          for (const it of r.items) {
            if (!seen.has(it.slug)) {
              seen.add(it.slug);
              items.push(it);
            }
          }
        }
        return encodedJsonResponse(200, { items });
      }

      const data = await fetchPhimApiCatalog(parsedUrl.searchParams, ctx, env);
      return encodedJsonResponse(200, data);
    }

    if (cleanPath.startsWith('/title/')) {
      const slug = decodeURIComponent(cleanPath.slice('/title/'.length)).trim();
      if (!slug) {
        return jsonResponse(400, { error: 'Missing title slug' });
      }
      const data = await handleTitleDetail(slug, ctx, env);
      if (!data) {
        return jsonResponse(404, { error: 'Không tìm thấy phim' });
      }
      return encodedJsonResponse(200, data);
    }

    if (cleanPath === '/find') {
      const q = parsedUrl.searchParams.get('q') || '';
      const page = Number.parseInt(parsedUrl.searchParams.get('page') || '1', 10) || 1;
      const limit = Number.parseInt(parsedUrl.searchParams.get('limit') || '48', 10) || 48;
      const year = parsedUrl.searchParams.get('year') || '';
      const data = await handleFind(q, page, limit, year, ctx, env);
      return encodedJsonResponse(200, data);
    }

    return jsonResponse(404, { error: 'Not Found' });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Service Unavailable';
    console.error(JSON.stringify({ level: 'error', path: cleanPath, error: message }));
    return jsonResponse(502, {
      error: message,
    });
  }
}
