import { localWatchTracker } from './localWatchTracker.mjs';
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
  hhpandaCatalog,
  hhpandaFindPostIdBySlug,
  hhpandaMovieById,
  hhpandaPlay,
  hhpandaSearch,
  hhpandaSlugFromPermalink,
} from './hhpanda.mjs';

const PHIMAPI_BASE = 'https://phimapi.com';
const PHIMAPI_CDN = 'https://phimimg.com';
const VSMOV_BASE = 'https://vsmov.com';
const WIRE_SECRET = 'xp_9f3b7d1a4c8e2f60';
const ASSET_MASK = 'xp_a5c9e1b3';
const ALLOWED_IMAGE_HOSTS = new Set([
  'phimimg.com',
  'phimapi.com',
  'vsmov.com',
  ...HHPANDA_DOMAINS.map((base) => {
    try {
      return new URL(base).hostname;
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
const UPSTREAM_TIMEOUT_MS = 7000;
const MAX_CACHE_ENTRIES = 400;
const MAX_RATE_ENTRIES = 1000;
const RATE_WINDOW_MS = 60 * 1000;
const RATE_MAX_REQ = 120;
const ASSET_RATE_MAX_REQ = 600;
const SIGNATURE_TOLERANCE_SEC = 120;
const RETRY_DELAYS_MS = [200, 450];
const RETRYABLE_STATUSES = new Set([408, 429, 500, 502, 503, 504, 520, 521, 522, 523, 524]);
const BROWSER_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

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

async function fetchJsonAttempt(url, ttlSec) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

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

async function fetchJsonCached(url, { ttlMs = CACHE_TTL_MS, ctx = null } = {}) {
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
  let lastError = null;

  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt += 1) {
    try {
      const json = await fetchJsonAttempt(url, ttlSec);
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
      if (attempt < RETRY_DELAYS_MS.length && isRetryableError(err)) {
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
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }
  return `${cdn.replace(/\/+$/, '')}/${trimmed.replace(/^\/+/, '')}`;
}

function toProxyImageUrl(rawUrl, cdn = PHIMAPI_CDN) {
  const resolved = resolveImageUrl(rawUrl, cdn);
  if (!resolved) return '';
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

function stripHtml(html) {
  if (!html) return '';
  return String(html)
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeTmdb(tmdb) {
  if (!tmdb || typeof tmdb !== 'object') return undefined;
  return {
    ...tmdb,
    vote_average: Number(tmdb.vote_average) || 0,
    vote_count: Number(tmdb.vote_count) || 0,
  };
}

function normalizePhimApiItem(item, cdn) {
  if (!item || typeof item !== 'object') return null;
  return {
    ...item,
    poster_url: toProxyImageUrl(item.poster_url, cdn),
    thumb_url: toProxyImageUrl(item.thumb_url, cdn),
    tmdb: item.tmdb ? normalizeTmdb(item.tmdb) : undefined,
  };
}

function normalizeVsmovItem(item, defaultQuality = '') {
  if (!item || typeof item !== 'object') return null;
  // VSMov swaps poster_url (landscape) and thumb_url (portrait) relative to PhimAPI
  return {
    ...item,
    _id: String(item._id ?? item.slug ?? ''),
    poster_url: toProxyImageUrl(item.thumb_url || item.poster_url, VSMOV_BASE),
    thumb_url: toProxyImageUrl(item.poster_url || item.thumb_url, VSMOV_BASE),
    tmdb: item.tmdb ? normalizeTmdb(item.tmdb) : undefined,
    quality: item.quality || defaultQuality || undefined,
    content: item.content ? stripHtml(item.content) : undefined,
  };
}

function normalizeTitleKey(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function isSameMovie(a, b) {
  if (!a || !b) return false;
  if (a.slug && b.slug && a.slug === b.slug) return true;

  const imdbA = String(a.imdb?.id || '').trim().toLowerCase();
  const imdbB = String(b.imdb?.id || '').trim().toLowerCase();
  if (imdbA && imdbB && imdbA === imdbB) return true;

  const tmdbA = String(a.tmdb?.id || '').trim();
  const tmdbB = String(b.tmdb?.id || '').trim();
  if (
    tmdbA &&
    tmdbB &&
    tmdbA === tmdbB &&
    (!a.tmdb?.type || !b.tmdb?.type || a.tmdb.type === b.tmdb.type)
  ) {
    return true;
  }

  const origA = normalizeTitleKey(a.origin_name);
  const origB = normalizeTitleKey(b.origin_name);
  if (origA && origB && origA === origB) {
    if (!a.year || !b.year || Number(a.year) === Number(b.year)) {
      return true;
    }
  }

  return false;
}

function formatAudioLabel(rawServerName) {
  const lower = String(rawServerName || '').toLowerCase();
  if (lower.includes('thuyết minh') || lower.includes('thuyet minh')) return 'Thuyết Minh';
  if (lower.includes('lồng tiếng') || lower.includes('long tieng')) return 'Lồng Tiếng';
  return 'Vietsub';
}

function normalizeVsmovServers(rawEpisodes) {
  const parsed = (Array.isArray(rawEpisodes) ? rawEpisodes : [])
    .map((srv) => {
      const cleanName = String(srv?.server_name || '').replace(/\s+/g, ' ').trim();
      const audioLabel = formatAudioLabel(cleanName);
      const is4k = /\b4k\b|2160p/i.test(cleanName);
      const serverData = (Array.isArray(srv?.server_data) ? srv.server_data : [])
        .map((ep, idx) => {
          const epNameRaw = String(ep?.name || '').trim();
          const epName = /^\d+$/.test(epNameRaw) ? `Tập ${epNameRaw}` : epNameRaw || `Tập ${idx + 1}`;
          return {
            name: epName,
            slug: String(ep?.slug || `tap-${idx + 1}`).trim(),
            filename: String(ep?.filename || epName).trim(),
            link_embed: String(ep?.link_embed || '').trim(),
            link_m3u8: String(ep?.link_m3u8 || '').trim(),
          };
        })
        .filter((ep) => Boolean(ep.link_m3u8) || Boolean(ep.link_embed));

      return { cleanName, audioLabel, is4k, server_data: serverData };
    })
    .filter((srv) => srv.server_data.length > 0)
    .sort((a, b) => Number(b.is4k) - Number(a.is4k));

  let fourKCount = 0;
  let proCount = 0;
  return parsed.map((srv) => {
    if (srv.is4k) {
      fourKCount += 1;
      const prefix = fourKCount === 1 ? 'VIP 4K' : `VIP 4K #${fourKCount}`;
      return {
        server_name: `${prefix} • ${srv.audioLabel}`,
        server_data: srv.server_data,
      };
    }
    proCount += 1;
    const prefix = proCount === 1 ? 'VIP Pro' : `VIP Pro #${proCount}`;
    return {
      server_name: `${prefix} • ${srv.audioLabel}`,
      server_data: srv.server_data,
    };
  });
}

async function fetchVsmovCatalog(listSlug, page = 1, limit = 24, ctx = null) {
  const url = `${VSMOV_BASE}/api/danh-sach/${encodeURIComponent(listSlug)}?page=${page}`;
  const raw = await fetchJsonCached(url, { ttlMs: CACHE_TTL_MS, ctx });
  const rawItems = Array.isArray(raw?.items)
    ? raw.items
    : Array.isArray(raw?.data?.items)
      ? raw.data.items
      : [];
  const defaultQuality = listSlug === '4k' ? '4K' : '';
  const items = rawItems
    .filter((it) => it && typeof it === 'object')
    .slice(0, limit)
    .map((it) => normalizeVsmovItem(it, defaultQuality))
    .filter(Boolean);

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

async function fetchVsmovDetailRaw(slug, ctx = null) {
  try {
    const url = `${VSMOV_BASE}/api/phim/${encodeURIComponent(slug)}`;
    const raw = await fetchJsonCached(url, { ttlMs: CACHE_TTL_MS, ctx });
    if (!raw?.status || !raw?.movie) return null;

    const movie = normalizeVsmovItem(raw.movie);
    const episodes = normalizeVsmovServers(raw.episodes);
    if (!movie) return null;
    if (episodes.some((s) => /\b4k\b/i.test(s.server_name)) || /\b4k\b/i.test(movie.quality || '')) {
      movie.quality = '4K';
    }
    return { movie, episodes };
  } catch {
    return null;
  }
}

async function searchVsmovItems(keyword, limit = 12, ctx = null) {
  try {
    const searchParams = new URLSearchParams({
      keyword: String(keyword || '').trim(),
      limit: String(limit),
    });
    const url = `${VSMOV_BASE}/api/tim-kiem?${searchParams.toString()}`;
    const raw = await fetchJsonCached(url, { ttlMs: SEARCH_CACHE_TTL_MS, ctx });
    const rawItems = Array.isArray(raw?.items)
      ? raw.items
      : Array.isArray(raw?.data?.items)
        ? raw.data.items
        : [];
    return rawItems
      .filter((it) => it && typeof it === 'object')
      .map((it) => normalizeVsmovItem(it))
      .filter(Boolean);
  } catch {
    return [];
  }
}

function normalizeHhpandaItem(item) {
  if (!item || typeof item !== 'object' || item.id === undefined) return null;
  const slug = hhpandaSlugFromPermalink(item.permalink) || `hhpanda-${item.id}`;
  const categories = Array.isArray(item.categories) ? item.categories : [];
  const is4k =
    /\b4k\b/i.test(String(item.quality || '')) ||
    /\b4k\b/i.test(String(item.episodeLabel || ''));
  return {
    _id: `hhpanda_${item.id}`,
    name: String(item.title || '').trim(),
    slug,
    origin_name: String(item.originalTitle || item.title || '').trim(),
    type: 'series',
    poster_url: toProxyImageUrl(item.thumb),
    thumb_url: toProxyImageUrl(item.thumb),
    episode_current: String(item.lastEpisode || '').trim() || undefined,
    episode_total: String(item.episodeLabel || '').trim() || undefined,
    quality: is4k ? '4K' : item.quality ? String(item.quality).trim() : undefined,
    lang: 'Vietsub',
    view: Number(item.views) || undefined,
    category: categories
      .map((name) => String(name || '').trim())
      .filter(Boolean)
      .map((name) => ({ name, slug: normalizeTitleKey(name).replace(/ /g, '-') })),
    modified: item.modified ? { time: String(item.modified) } : undefined,
    content: item.content ? stripHtml(item.content) : undefined,
  };
}

const HHPANDA_QUALITIES = new Set(['tiktik', 'pro', 'vip4k']);

function buildHhpandaEmbedUrl(postId, epSlug, serverId, qualityId) {
  const token = encodeAssetToken(`hp|${postId}|${epSlug}|${serverId}|${qualityId}`);
  return `/api/v1/embed?k=${token}`;
}

function normalizeHhpandaServers(detail) {
  const qualities = Array.isArray(detail.qualities) && detail.qualities.length
    ? detail.qualities
    : [{ id: 'pro', label: '1080P' }];
  const orderedQualities = [...qualities].sort(
    (a, b) =>
      Number(/\b4k\b/i.test(`${b.id} ${b.label}`)) -
      Number(/\b4k\b/i.test(`${a.id} ${a.label}`))
  );
  const rawServers = Array.isArray(detail.servers) ? detail.servers : [];
  const servers = [];

  for (const quality of orderedQualities) {
    const qualityId = String(quality?.id || 'pro');
    const is4k = /\b4k\b/i.test(`${qualityId} ${quality?.label || ''}`);
    const qualityPrefix = is4k
      ? 'HHPanda 4K'
      : qualityId === 'tiktik'
        ? 'HHPanda 1080P V1'
        : 'HHPanda 1080P V2';

    for (const srv of rawServers) {
      const serverId = Number(srv?.id) || 1;
      const serverData = (Array.isArray(srv?.episodes) ? srv.episodes : [])
        .map((ep, idx) => {
          const epSlug = String(ep?.slug || `tap-${idx + 1}`).trim();
          const epName = String(ep?.name || '').trim() || `Tập ${idx + 1}`;
          if (!epSlug) return null;
          return {
            name: epName,
            slug: epSlug,
            filename: epName,
            link_embed: buildHhpandaEmbedUrl(detail.id, epSlug, serverId, qualityId),
            link_m3u8: '',
          };
        })
        .filter(Boolean);

      if (serverData.length === 0) continue;
      servers.push({
        server_name: `${qualityPrefix} • ${formatAudioLabel(srv?.name || '')} (Embed)`,
        server_data: serverData,
      });
    }
  }

  return servers;
}

async function fetchHhpandaDetailRawById(postId) {
  try {
    const detail = await hhpandaMovieById(postId);
    if (!detail) return null;
    const movie = normalizeHhpandaItem(detail);
    if (!movie) return null;
    const episodes = normalizeHhpandaServers(detail);
    if (episodes.length === 0) return null;
    return { movie, episodes };
  } catch {
    return null;
  }
}

async function fetchHhpandaDetailRaw(slug) {
  try {
    const postId = await hhpandaFindPostIdBySlug(slug);
    if (!postId) return null;
    return await fetchHhpandaDetailRawById(postId);
  } catch {
    return null;
  }
}

async function searchHhpandaItems(keyword, limit = 12) {
  try {
    const items = await hhpandaSearch(keyword, limit);
    return items.map((it) => normalizeHhpandaItem(it)).filter(Boolean);
  } catch {
    return [];
  }
}

async function fetchHhpandaCatalogMapped(page = 1, limit = 24) {
  const raw = await hhpandaCatalog(page);
  const allItems = (raw.items || []).map((it) => normalizeHhpandaItem(it)).filter(Boolean);
  const items = allItems.slice(0, limit);
  const totalItems = Number(raw.total) || allItems.length;
  const totalPages = Math.max(1, Number(raw.pages) || 1);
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

async function fetchPhimApiDetailRaw(slug, ctx = null) {
  try {
    const url = `${PHIMAPI_BASE}/phim/${encodeURIComponent(slug)}`;
    const raw = await fetchJsonCached(url, { ttlMs: CACHE_TTL_MS, ctx });
    if (!raw?.status || !raw?.movie) return null;

    const movie = {
      ...raw.movie,
      poster_url: toProxyImageUrl(raw.movie.poster_url, PHIMAPI_CDN),
      thumb_url: toProxyImageUrl(raw.movie.thumb_url, PHIMAPI_CDN),
      tmdb: raw.movie.tmdb ? normalizeTmdb(raw.movie.tmdb) : undefined,
      content: stripHtml(raw.movie.content),
    };

    const episodes = (raw.episodes ?? [])
      .map((srv) => ({
        audioLabel: formatAudioLabel(srv.server_name),
        server_data: (srv.server_data ?? []).filter(
          (ep) => Boolean(ep?.link_m3u8?.trim()) || Boolean(ep?.link_embed?.trim())
        ),
      }))
      .filter((srv) => srv.server_data.length > 0)
      .map((srv, idx) => ({
        server_name: `VIP ${idx + 1} • ${srv.audioLabel} (Không QC • HLS)`,
        server_data: srv.server_data,
      }));

    return { movie, episodes };
  } catch {
    return null;
  }
}

async function searchPhimApiRaw(keyword, page = 1, limit = 48, year = '', ctx = null) {
  const searchParams = new URLSearchParams({
    keyword: String(keyword || '').trim().toLowerCase(),
    page: String(page),
    limit: String(limit),
  });
  if (year) {
    searchParams.set('year', String(year));
  }
  const url = `${PHIMAPI_BASE}/v1/api/tim-kiem?${searchParams.toString()}`;
  const raw = await fetchJsonCached(url, { ttlMs: SEARCH_CACHE_TTL_MS, ctx });
  const cdn = raw?.data?.APP_DOMAIN_CDN_IMAGE || PHIMAPI_CDN;
  const rawItems = Array.isArray(raw?.data?.items)
    ? raw.data.items.filter((item) => item && typeof item === 'object')
    : [];
  const items = rawItems.map((item) => normalizePhimApiItem(item, cdn)).filter(Boolean);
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

async function fetchPhimApiCatalog(searchParams, ctx = null) {
  const page = Math.max(1, Number.parseInt(searchParams.get('page') || '1', 10) || 1);
  const limit = Math.min(64, Math.max(10, Number.parseInt(searchParams.get('limit') || '24', 10) || 24));

  if ((searchParams.get('source') || '').trim().toLowerCase() === 'hhpanda') {
    return fetchHhpandaCatalogMapped(page, limit);
  }

  const list = (searchParams.get('list') || '').trim();
  if (VSMOV_ONLY_LIST_SLUGS.has(list)) {
    return fetchVsmovCatalog(list, page, limit, ctx);
  }
  const category = (searchParams.get('category') || '').trim();
  const country = (searchParams.get('country') || '').trim();
  const year = (searchParams.get('year') || '').trim();
  const sortField = (searchParams.get('sort_field') || '').trim();
  const sortType = (searchParams.get('sort_type') || '').trim();
  const sortLang = (searchParams.get('sort_lang') || '').trim();

  const query = new URLSearchParams();
  query.set('page', String(page));
  query.set('limit', String(limit));
  if (sortField) query.set('sort_field', sortField);
  if (sortType) query.set('sort_type', sortType);

  let endpointPath = '';

  if (VALID_LIST_SLUGS.has(list)) {
    endpointPath = `/v1/api/danh-sach/${encodeURIComponent(list)}`;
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
    endpointPath = `/v1/api/danh-sach/${mapLangToListSlug(sortLang)}`;
  }

  // Default all latest movies across the full 30k+ catalog
  if (!endpointPath) {
    const url = `${PHIMAPI_BASE}/danh-sach/phim-moi-cap-nhat-v3?page=${page}`;
    const raw = await fetchJsonCached(url, { ttlMs: CACHE_TTL_MS, ctx });
    const cdn = raw?.pathImage || PHIMAPI_CDN;
    const rawItems = Array.isArray(raw?.items)
      ? raw.items.filter((it) => it && typeof it === 'object')
      : [];
    const items = rawItems.slice(0, limit).map((it) => normalizePhimApiItem(it, cdn)).filter(Boolean);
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
  const items = rawItems.map((it) => normalizePhimApiItem(it, cdn)).filter(Boolean);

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
}

async function handleTitleDetail(slug, ctx = null) {
  const [phimRes, vsmovRes, hhpandaRes] = await Promise.allSettled([
    fetchPhimApiDetailRaw(slug, ctx),
    fetchVsmovDetailRaw(slug, ctx),
    fetchHhpandaDetailRaw(slug),
  ]);

  let phimData = phimRes.status === 'fulfilled' ? phimRes.value : null;
  let vsmovData = vsmovRes.status === 'fulfilled' ? vsmovRes.value : null;
  let hhpandaData = hhpandaRes.status === 'fulfilled' ? hhpandaRes.value : null;

  if (phimData && !vsmovData) {
    const query = phimData.movie.origin_name || phimData.movie.name;
    if (query) {
      const candidates = await searchVsmovItems(query, 8, ctx);
      const match = candidates.find((cand) => isSameMovie(phimData.movie, cand));
      if (match && match.slug) {
        vsmovData = await fetchVsmovDetailRaw(match.slug, ctx);
      }
    }
  } else if (vsmovData && !phimData) {
    const query = vsmovData.movie.origin_name || vsmovData.movie.name;
    if (query) {
      try {
        const res = await searchPhimApiRaw(query, 1, 8, '', ctx);
        const match = res.items.find((cand) => isSameMovie(vsmovData.movie, cand));
        if (match && match.slug) {
          phimData = await fetchPhimApiDetailRaw(match.slug, ctx);
        }
      } catch {
        // Ignore cross-source lookup error
      }
    }
  }

  if (!phimData && !vsmovData && !hhpandaData) return null;

  const baseMovie = phimData
    ? { ...phimData.movie }
    : vsmovData
      ? { ...vsmovData.movie }
      : { ...hhpandaData.movie };

  if (hhpandaData && baseMovie !== hhpandaData.movie) {
    if (!baseMovie.content && hhpandaData.movie.content) baseMovie.content = hhpandaData.movie.content;
    if (!baseMovie.poster_url && hhpandaData.movie.poster_url) {
      baseMovie.poster_url = hhpandaData.movie.poster_url;
    }
    if (!baseMovie.thumb_url && hhpandaData.movie.thumb_url) {
      baseMovie.thumb_url = hhpandaData.movie.thumb_url;
    }
    if (!baseMovie.episode_current && hhpandaData.movie.episode_current) {
      baseMovie.episode_current = hhpandaData.movie.episode_current;
    }
    if (!baseMovie.category?.length && hhpandaData.movie.category?.length) {
      baseMovie.category = hhpandaData.movie.category;
    }
  }
  if (phimData && vsmovData) {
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

  const vsmovServers = vsmovData ? vsmovData.episodes : [];
  const has4kServer =
    vsmovServers.some((s) => /\b4k\b/i.test(s.server_name)) ||
    /\b4k\b/i.test(vsmovData?.movie?.quality || '');
  if (has4kServer) {
    baseMovie.quality = '4K';
  }

  const episodes = [...(phimData ? phimData.episodes : []), ...vsmovServers];

  if (!hhpandaData) {
    const query = baseMovie.origin_name || baseMovie.name;
    if (query) {
      const candidates = await searchHhpandaItems(query, 8);
      const match = candidates.find((cand) => isSameMovie(baseMovie, cand));
      if (match?._id?.startsWith('hhpanda_')) {
        hhpandaData = await fetchHhpandaDetailRawById(match._id.slice('hhpanda_'.length));
      }
    }
  }

  if (hhpandaData) {
    if (/\b4k\b/i.test(hhpandaData.movie.quality || '')) {
      baseMovie.quality = '4K';
    }
    episodes.push(...hhpandaData.episodes);
  }

  return {
    status: true,
    movie: baseMovie,
    episodes,
  };
}

async function handleFind(keyword, page = 1, limit = 48, year = '', ctx = null) {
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
      ctx
    );
  }

  const normalizedQuery = trimmed.toLowerCase();
  const [phimSearchRes, vsmovSearchRes, hhpandaSearchRes] = await Promise.allSettled([
    searchPhimApiRaw(normalizedQuery, safePage, safeLimit, safeYear, ctx),
    safePage === 1 ? searchVsmovItems(normalizedQuery, Math.min(24, safeLimit), ctx) : Promise.resolve([]),
    safePage === 1 ? searchHhpandaItems(normalizedQuery, Math.min(24, safeLimit)) : Promise.resolve([]),
  ]);

  if (
    phimSearchRes.status === 'rejected' &&
    vsmovSearchRes.status === 'rejected' &&
    hhpandaSearchRes.status === 'rejected'
  ) {
    throw phimSearchRes.reason;
  }

  const phimSearch =
    phimSearchRes.status === 'fulfilled'
      ? phimSearchRes.value
      : { items: [], totalItems: 0, totalItemsPerPage: safeLimit, currentPage: safePage };
  const vsmovItems = vsmovSearchRes.status === 'fulfilled' ? vsmovSearchRes.value : [];
  const hhpandaItems = hhpandaSearchRes.status === 'fulfilled' ? hhpandaSearchRes.value : [];

  const mergedItems = [...phimSearch.items];
  for (const vItem of vsmovItems) {
    const existing = mergedItems.find((pItem) => isSameMovie(pItem, vItem));
    if (existing) {
      if (/\b4k\b/i.test(vItem.quality || '')) {
        existing.quality = '4K';
      }
    } else {
      mergedItems.push(vItem);
    }
  }

  const mergedSlugs = new Set(mergedItems.map((item) => item.slug));
  for (const hItem of hhpandaItems) {
    const existing = mergedItems.find((pItem) => isSameMovie(pItem, hItem));
    if (existing) {
      if (/\b4k\b/i.test(hItem.quality || '')) {
        existing.quality = '4K';
      }
      if (hItem.episode_current && !existing.episode_current) {
        existing.episode_current = hItem.episode_current;
      }
    } else if (!mergedSlugs.has(hItem.slug)) {
      mergedItems.push(hItem);
      mergedSlugs.add(hItem.slug);
    }
  }

  const yearNum = safeYear ? Number(safeYear) : 0;
  const yearFiltered = yearNum
    ? mergedItems.filter((item) => item.year && Number(item.year) === yearNum)
    : mergedItems;

  const items = yearFiltered.slice(0, safeLimit);
  const totalItems = yearNum
    ? items.length
    : Math.max(phimSearch.totalItems, items.length);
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

async function handleHhpandaEmbedRedirect(request, parsedUrl, clientIp) {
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
    !/^[12]$/.test(serverId || '') ||
    !HHPANDA_QUALITIES.has(quality || '')
  ) {
    return new Response(null, { status: 400 });
  }

  const play = await hhpandaPlay(postId, epSlug, serverId, quality).catch(() => null);
  const embedUrl = play?.play?.url;
  if (!embedUrl || !/^https:\/\//i.test(embedUrl)) {
    return new Response(null, { status: 404 });
  }

  return new Response(null, {
    status: 302,
    headers: {
      Location: embedUrl,
      'Cache-Control': 'no-store',
    },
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
  const isPostAllowed = POST_ALLOWED_ROUTES.has(cleanPath);

  if (request.method !== 'GET' && !(request.method === 'POST' && isPostAllowed)) {
    return jsonResponse(405, { error: 'Method Not Allowed' });
  }

  if (cleanPath === '/asset') {
    return handleAssetProxy(request, parsedUrl, clientIp);
  }

  if (cleanPath === '/embed') {
    return handleHhpandaEmbedRedirect(request, parsedUrl, clientIp);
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
            return fetchPhimApiCatalog(p, ctx).catch(() => ({ items: [] }));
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

      const data = await fetchPhimApiCatalog(parsedUrl.searchParams, ctx);
      return encodedJsonResponse(200, data);
    }

    if (cleanPath.startsWith('/title/')) {
      const slug = decodeURIComponent(cleanPath.slice('/title/'.length)).trim();
      if (!slug) {
        return jsonResponse(400, { error: 'Missing title slug' });
      }
      const data = await handleTitleDetail(slug, ctx);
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
      const data = await handleFind(q, page, limit, year, ctx);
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
