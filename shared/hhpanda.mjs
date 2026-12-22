// Client cho hhpanda (WordPress REST API: /wp-json/yan/tv/v1/*).
// Tự dò domain khi site đổi miền: probe lần lượt các ứng viên, cache domain sống.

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
const RESOLVE_TTL_MS = 60 * 60 * 1000;
const JSON_TTL_MS = 5 * 60 * 1000;
const SEARCH_TTL_MS = 3 * 60 * 1000;

let resolvedBase = '';
let resolvedAt = 0;
const jsonCache = new Map();

async function fetchJson(url, { method = 'GET', body = null, headers = {} } = {}) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), HHPANDA_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method,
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

async function probe(base) {
  try {
    const data = await fetchJson(`${base}/wp-json/yan/tv/v1/catalog?page=1`);
    return data?.ok === true;
  } catch {
    return false;
  }
}

export async function getHhpandaBase(force = false) {
  if (!force && resolvedBase && Date.now() - resolvedAt < RESOLVE_TTL_MS) {
    return resolvedBase;
  }
  for (const base of HHPANDA_DOMAINS) {
    if (await probe(base)) {
      resolvedBase = base;
      resolvedAt = Date.now();
      return base;
    }
  }
  if (resolvedBase) {
    resolvedAt = Date.now();
    return resolvedBase;
  }
  throw new Error('Không tìm thấy domain HHPanda đang hoạt động');
}

async function requestJson(path, { method = 'GET', body = null, ttlMs = JSON_TTL_MS, searchParams = null } = {}) {
  const key = `${method}:${path}:${searchParams ? searchParams.toString() : ''}:${body ? JSON.stringify(body) : ''}`;
  const cached = cacheGet(key);
  if (cached !== undefined) return cached;

  let base = await getHhpandaBase();
  const query = searchParams && [...searchParams.keys()].length ? `?${searchParams.toString()}` : '';
  const url = `${base}${path}${query}`;
  const headers = { Referer: `${base}/` };
  try {
    const data = await fetchJson(url, { method, body, headers });
    return cacheSet(key, data, ttlMs);
  } catch (err) {
    // domain có thể chết giữa chừng -> dò lại 1 lần rồi thử lại
    const nextBase = await getHhpandaBase(true).catch(() => '');
    if (!nextBase || nextBase === base) throw err;
    const retryUrl = `${nextBase}${path}${query}`;
    const data = await fetchJson(retryUrl, { method, body, headers: { Referer: `${nextBase}/` } });
    return cacheSet(key, data, ttlMs);
  }
}

export async function hhpandaCatalog(page = 1) {
  const data = await requestJson('/wp-json/yan/tv/v1/catalog', {
    searchParams: new URLSearchParams({ page: String(page) }),
  });
  return {
    page: data?.page ?? page,
    pages: data?.pages ?? 1,
    total: data?.total ?? 0,
    items: Array.isArray(data?.items) ? data.items : [],
  };
}

export async function hhpandaSearch(keyword, limit = 12) {
  const q = String(keyword || '').trim();
  if (!q) return [];
  const data = await requestJson('/wp-json/yan/tv/v1/search', {
    searchParams: new URLSearchParams({ q }),
    ttlMs: SEARCH_TTL_MS,
  });
  const items = Array.isArray(data?.items) ? data.items : [];
  return items.slice(0, limit);
}

export async function hhpandaMovieById(postId) {
  const data = await requestJson(`/wp-json/yan/tv/v1/movie/${encodeURIComponent(postId)}`);
  return data?.ok ? data.movie : null;
}

export function hhpandaSlugFromPermalink(permalink) {
  try {
    return new URL(permalink).pathname.replace(/^\/+|\/+$/g, '');
  } catch {
    return '';
  }
}

export async function hhpandaFindPostIdBySlug(slug) {
  const cleanSlug = String(slug || '').trim();
  if (!cleanSlug) return null;
  // search của hhpanda không khớp gạch nối -> đổi về khoảng trắng
  const keyword = cleanSlug.replace(/-/g, ' ').trim();
  if (!keyword) return null;
  const items = await hhpandaSearch(keyword, 12).catch(() => []);
  const exact = items.find((item) => hhpandaSlugFromPermalink(item?.permalink) === cleanSlug);
  return exact?.id ?? null;
}

export async function hhpandaFindPostIdByTitle(title) {
  const keyword = String(title || '').trim();
  if (!keyword) return null;
  const items = await hhpandaSearch(keyword, 12).catch(() => []);
  return items[0]?.id ?? null;
}

export async function hhpandaPlay(postId, epSlug, server, quality) {
  const data = await requestJson('/wp-json/yan/tv/v1/play', {
    method: 'POST',
    body: { postId: Number(postId), epSlug: String(epSlug), server: Number(server), quality: String(quality) },
    ttlMs: 60 * 1000,
  });
  return data?.ok ? data : null;
}

export { HHPANDA_DOMAINS };
