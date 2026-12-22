// Client cho hhpanda (WordPress REST API: /wp-json/yan/tv/v1/*).
// Tự dò domain khi site đổi miền: probe song song các ứng viên + bắt redirect 301/302.

const HHPANDA_DOMAINS = [
  'https://hhpanda.st',
  'https://hhpanda.tv',
  'https://hhpanda.ee',
  'https://hhkungfu.ee',
  'https://hoathinh3d.ee',
];

const HHPANDA_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const HHPANDA_TIMEOUT_MS = 7000;
const HHPANDA_PROBE_TIMEOUT_MS = 2500;
const PROBE_FAIL_COOLDOWN_MS = 2 * 60 * 1000;
const RESOLVE_TTL_MS = 60 * 60 * 1000;
const JSON_TTL_MS = 5 * 60 * 1000;
const SEARCH_TTL_MS = 3 * 60 * 1000;
const MAX_CANDIDATES = 24;

let resolvedBase = '';
let resolvedAt = 0;
let lastProbeFailedAt = 0;
const jsonCache = new Map();
const knownCandidates = new Set(HHPANDA_DOMAINS);
const knownHostnames = new Set(
  HHPANDA_DOMAINS.map((base) => {
    try {
      return new URL(base).hostname.toLowerCase();
    } catch {
      return '';
    }
  }).filter(Boolean)
);

function normalizeHttpsOrigin(raw) {
  if (!raw || typeof raw !== 'string') return '';
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'https:') return '';
    return parsed.origin;
  } catch {
    return '';
  }
}

function registerCandidate(rawOrigin) {
  const origin = normalizeHttpsOrigin(rawOrigin);
  if (!origin) return '';
  if (!knownCandidates.has(origin) && knownCandidates.size < MAX_CANDIDATES) {
    knownCandidates.add(origin);
  }
  try {
    knownHostnames.add(new URL(origin).hostname.toLowerCase());
  } catch {
    // Ignore invalid URL
  }
  return origin;
}

export function seedHhpandaDomain({ activeBase = '', candidates = [] } = {}) {
  if (Array.isArray(candidates)) {
    for (const c of candidates) {
      registerCandidate(c);
    }
  }
  const cleanActive = registerCandidate(activeBase);
  if (cleanActive && !resolvedBase) {
    resolvedBase = cleanActive;
    resolvedAt = Date.now();
    lastProbeFailedAt = 0;
  }
  return resolvedBase;
}

export function getKnownHhpandaHosts() {
  return knownHostnames;
}

export function getKnownHhpandaCandidates() {
  return Array.from(knownCandidates);
}

async function fetchJson(
  url,
  { method = 'GET', body = null, headers = {}, timeoutMs = HHPANDA_TIMEOUT_MS } = {}
) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method,
      redirect: 'follow',
      headers: {
        Accept: 'application/json',
        'Accept-Language': 'vi-VN,vi;q=0.9,en;q=0.8',
        'User-Agent': HHPANDA_UA,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    if (!res.ok) {
      const err = new Error(`HHPanda upstream ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return await res.json();
  } finally {
    clearTimeout(timeoutId);
  }
}

function cacheGet(key) {
  const hit = jsonCache.get(key);
  if (hit && hit.expiresAt > Date.now()) return hit.value;
  if (hit) jsonCache.delete(key);
  return undefined;
}

function cacheSet(key, value, ttlMs) {
  if (jsonCache.size >= 200) jsonCache.clear();
  jsonCache.set(key, { value, expiresAt: Date.now() + ttlMs });
  return value;
}

async function probe(base, timeoutMs = HHPANDA_PROBE_TIMEOUT_MS) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${base}/wp-json/yan/tv/v1/catalog?page=1`, {
      method: 'GET',
      redirect: 'follow',
      headers: {
        Accept: 'application/json',
        'Accept-Language': 'vi-VN,vi;q=0.9,en;q=0.8',
        'User-Agent': HHPANDA_UA,
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Probe HTTP ${res.status} for ${base}`);
    }
    const finalOrigin = normalizeHttpsOrigin(res.url) || base;
    const data = await res.json();
    if (data?.ok === true) {
      registerCandidate(finalOrigin);
      return finalOrigin;
    }
    throw new Error(`Probe invalid payload for ${base}`);
  } finally {
    clearTimeout(timeoutId);
  }
}

async function probeRootRedirect(base, timeoutMs = HHPANDA_PROBE_TIMEOUT_MS) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${base}/`, {
      method: 'GET',
      redirect: 'follow',
      headers: {
        Accept: 'text/html,*/*;q=0.8',
        'Accept-Language': 'vi-VN,vi;q=0.9,en;q=0.8',
        'User-Agent': HHPANDA_UA,
      },
      signal: controller.signal,
    });
    const finalOrigin = normalizeHttpsOrigin(res.url);
    if (!finalOrigin || finalOrigin === base) {
      throw new Error(`No redirect mirror from ${base}`);
    }
    registerCandidate(finalOrigin);
    return await probe(finalOrigin, timeoutMs);
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function discoverHhpandaDomain({
  extraCandidates = [],
  timeoutMs = HHPANDA_PROBE_TIMEOUT_MS,
} = {}) {
  for (const c of extraCandidates) {
    registerCandidate(c);
  }
  const candidates = Array.from(knownCandidates);
  try {
    const winner = await Promise.any(candidates.map((base) => probe(base, timeoutMs)));
    resolvedBase = winner;
    resolvedAt = Date.now();
    lastProbeFailedAt = 0;
    return { ok: true, activeBase: winner, candidates: Array.from(knownCandidates) };
  } catch {
    // Fallback: follow root redirects to discover a newly migrated mirror domain
    try {
      const winner = await Promise.any(
        candidates.slice(0, 6).map((base) => probeRootRedirect(base, timeoutMs))
      );
      resolvedBase = winner;
      resolvedAt = Date.now();
      lastProbeFailedAt = 0;
      return { ok: true, activeBase: winner, candidates: Array.from(knownCandidates) };
    } catch {
      lastProbeFailedAt = Date.now();
      if (resolvedBase) {
        resolvedAt = Date.now();
      }
      return { ok: false, activeBase: resolvedBase, candidates: Array.from(knownCandidates) };
    }
  }
}

export async function getHhpandaBase(force = false) {
  const now = Date.now();
  if (!force && resolvedBase && now - resolvedAt < RESOLVE_TTL_MS) {
    return resolvedBase;
  }
  if (
    !force &&
    !resolvedBase &&
    lastProbeFailedAt &&
    now - lastProbeFailedAt < PROBE_FAIL_COOLDOWN_MS
  ) {
    throw new Error('Không tìm thấy domain nguồn đang hoạt động');
  }
  const result = await discoverHhpandaDomain({ timeoutMs: HHPANDA_PROBE_TIMEOUT_MS });
  if (result.activeBase && (result.ok || resolvedBase)) {
    return result.activeBase;
  }
  throw new Error('Không tìm thấy domain nguồn đang hoạt động');
}

async function requestJson(
  path,
  {
    method = 'GET',
    body = null,
    ttlMs = JSON_TTL_MS,
    searchParams = null,
    timeoutMs = HHPANDA_TIMEOUT_MS,
    allowReprobe = true,
    ctx = null,
  } = {}
) {
  const key = `${method}:${path}:${searchParams ? searchParams.toString() : ''}:${body ? JSON.stringify(body) : ''}`;
  const cached = cacheGet(key);
  if (cached !== undefined) return cached;

  let base = await getHhpandaBase();
  const query = searchParams && [...searchParams.keys()].length ? `?${searchParams.toString()}` : '';
  const url = `${base}${path}${query}`;
  const headers = { Referer: `${base}/` };
  const edgeCache =
    method === 'GET' && typeof caches !== 'undefined' && caches.default ? caches.default : null;
  const cacheReq = edgeCache ? new Request(url, { method: 'GET' }) : null;

  if (edgeCache && cacheReq) {
    try {
      const edgeHit = await edgeCache.match(cacheReq);
      if (edgeHit) {
        const edgeJson = await edgeHit.json();
        return cacheSet(key, edgeJson, ttlMs);
      }
    } catch {
      // Ignore edge cache read/parse errors and continue to upstream
    }
  }

  const writeEdgeCache = async (targetUrl, data) => {
    if (!edgeCache) return;
    const ttlSec = Math.max(60, Math.floor(ttlMs / 1000));
    const cacheRes = new Response(JSON.stringify(data), {
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': `public, max-age=${ttlSec}`,
      },
    });
    const putPromise = edgeCache
      .put(new Request(targetUrl, { method: 'GET' }), cacheRes)
      .catch(() => {});
    if (ctx && typeof ctx.waitUntil === 'function') {
      ctx.waitUntil(putPromise);
    } else {
      await putPromise;
    }
  };

  try {
    const data = await fetchJson(url, { method, body, headers, timeoutMs });
    await writeEdgeCache(url, data);
    return cacheSet(key, data, ttlMs);
  } catch (err) {
    if (!allowReprobe) throw err;
    // domain có thể chết giữa chừng -> dò lại 1 lần rồi thử lại
    const nextBase = await getHhpandaBase(true).catch(() => '');
    if (!nextBase || nextBase === base) throw err;
    const retryUrl = `${nextBase}${path}${query}`;
    const data = await fetchJson(retryUrl, {
      method,
      body,
      headers: { Referer: `${nextBase}/` },
      timeoutMs,
    });
    await writeEdgeCache(retryUrl, data);
    return cacheSet(key, data, ttlMs);
  }
}

export async function hhpandaCatalog(page = 1, { ctx = null, timeoutMs = HHPANDA_TIMEOUT_MS } = {}) {
  const data = await requestJson('/wp-json/yan/tv/v1/catalog', {
    searchParams: new URLSearchParams({ page: String(page) }),
    timeoutMs,
    ctx,
  });
  return {
    page: data?.page ?? page,
    pages: data?.pages ?? 1,
    total: data?.total ?? 0,
    items: Array.isArray(data?.items) ? data.items : [],
  };
}

export async function hhpandaSearch(
  keyword,
  limit = 12,
  { timeoutMs = HHPANDA_TIMEOUT_MS, allowReprobe = true, ctx = null } = {}
) {
  const q = String(keyword || '').trim();
  if (!q) return [];
  const data = await requestJson('/wp-json/yan/tv/v1/search', {
    searchParams: new URLSearchParams({ q }),
    ttlMs: SEARCH_TTL_MS,
    timeoutMs,
    allowReprobe,
    ctx,
  });
  const items = Array.isArray(data?.items) ? data.items : [];
  return items.slice(0, limit);
}

export async function hhpandaMovieById(postId, { ctx = null, timeoutMs = HHPANDA_TIMEOUT_MS } = {}) {
  const data = await requestJson(`/wp-json/yan/tv/v1/movie/${encodeURIComponent(postId)}`, {
    timeoutMs,
    ctx,
  });
  return data?.ok ? data.movie : null;
}

export function hhpandaSlugFromPermalink(permalink) {
  try {
    return new URL(permalink).pathname.replace(/^\/+|\/+$/g, '');
  } catch {
    return '';
  }
}

export async function hhpandaFindPostIdBySlug(slug, { ctx = null, timeoutMs = HHPANDA_TIMEOUT_MS } = {}) {
  const cleanSlug = String(slug || '').trim();
  if (!cleanSlug) return null;
  // search của hhpanda không khớp gạch nối -> đổi về khoảng trắng
  const keyword = cleanSlug.replace(/-/g, ' ').trim();
  if (!keyword) return null;
  const items = await hhpandaSearch(keyword, 12, { ctx, timeoutMs }).catch(() => []);
  const exact = items.find((item) => hhpandaSlugFromPermalink(item?.permalink) === cleanSlug);
  return exact?.id ?? null;
}

export async function hhpandaFindPostIdByTitle(title, { ctx = null, timeoutMs = HHPANDA_TIMEOUT_MS } = {}) {
  const keyword = String(title || '').trim();
  if (!keyword) return null;
  const items = await hhpandaSearch(keyword, 12, { ctx, timeoutMs }).catch(() => []);
  return items[0]?.id ?? null;
}

export async function hhpandaPlay(postId, epSlug, server, quality) {
  const data = await requestJson('/wp-json/yan/tv/v1/play', {
    method: 'POST',
    body: {
      postId: Number(postId),
      epSlug: String(epSlug),
      server: Number(server),
      quality: String(quality),
    },
    ttlMs: 60 * 1000,
  });
  return data?.ok ? data : null;
}

export { HHPANDA_DOMAINS };
