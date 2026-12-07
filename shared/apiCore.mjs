const PHIMAPI_BASE = 'https://phimapi.com';
const PHIMAPI_CDN = 'https://phimimg.com';

const CACHE_TTL_MS = 5 * 60 * 1000;
const RATE_WINDOW_MS = 60 * 1000;
const RATE_MAX_REQ = 120;

const VALID_LIST_SLUGS = new Set([
  'phim-bo',
  'phim-le',
  'hoat-hinh',
  'tv-shows',
  'phim-thuyet-minh',
  'phim-long-tieng',
  'phim-vietsub',
]);

const memoryCache = new Map();
const inflightRequests = new Map();
const rateMap = new Map();

async function fetchJsonCached(url) {
  const now = Date.now();
  const cached = memoryCache.get(url);
  if (cached && cached.expiresAt > now) {
    return cached.value;
  }

  const inflight = inflightRequests.get(url);
  if (inflight) {
    return inflight;
  }

  const promise = (async () => {
    const res = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'HHFLIX-Edge/1.0',
      },
    });
    if (!res.ok) {
      throw new Error(`Upstream error ${res.status}`);
    }
    const json = await res.json();
    if (json && json.status !== false && json.status !== 'false') {
      memoryCache.set(url, {
        expiresAt: Date.now() + CACHE_TTL_MS,
        value: json,
      });
    }
    return json;
  })();

  inflightRequests.set(url, promise);
  try {
    return await promise;
  } finally {
    inflightRequests.delete(url);
  }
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

function normalizePhimApiItem(item, cdn) {
  return {
    ...item,
    poster_url: resolveImageUrl(item.poster_url, cdn),
    thumb_url: resolveImageUrl(item.thumb_url, cdn),
  };
}

function formatAudioLabel(rawServerName) {
  const lower = String(rawServerName || '').toLowerCase();
  if (lower.includes('thuyết minh') || lower.includes('thuyet minh')) return 'Thuyết Minh';
  if (lower.includes('lồng tiếng') || lower.includes('long tieng')) return 'Lồng Tiếng';
  return 'Vietsub';
}

function mapLangToListSlug(sortLang) {
  if (sortLang === 'thuyet-minh') return 'phim-thuyet-minh';
  if (sortLang === 'long-tieng') return 'phim-long-tieng';
  if (sortLang === 'vietsub') return 'phim-vietsub';
  return '';
}

async function fetchPhimApiCatalog(searchParams) {
  const page = Math.max(1, Number.parseInt(searchParams.get('page') || '1', 10) || 1);
  const limit = Math.min(64, Math.max(10, Number.parseInt(searchParams.get('limit') || '24', 10) || 24));

  const list = (searchParams.get('list') || '').trim();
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
    const raw = await fetchJsonCached(url);
    const cdn = raw?.pathImage || PHIMAPI_CDN;
    const rawItems = Array.isArray(raw?.items) ? raw.items : [];
    const items = rawItems.slice(0, limit).map((it) => normalizePhimApiItem(it, cdn));
    const pag = raw?.pagination || {};
    const totalItems = pag.totalItems ?? items.length;
    const totalItemsPerPage = pag.totalItemsPerPage ?? 24;
    const totalPages = pag.totalPages ?? Math.max(1, Math.ceil(totalItems / Math.max(1, totalItemsPerPage)));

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
  const raw = await fetchJsonCached(url);
  const cdn = raw?.data?.APP_DOMAIN_CDN_IMAGE || PHIMAPI_CDN;
  const rawItems = Array.isArray(raw?.data?.items) ? raw.data.items : [];
  const items = rawItems.map((it) => normalizePhimApiItem(it, cdn));

  const rawPag = raw?.data?.params?.pagination;
  const totalItems = rawPag?.totalItems ?? items.length;
  const totalItemsPerPage = rawPag?.totalItemsPerPage ?? limit;
  const totalPages = Math.max(1, Math.ceil(totalItems / Math.max(1, totalItemsPerPage)));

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

async function handleTitleDetail(slug) {
  const url = `${PHIMAPI_BASE}/phim/${encodeURIComponent(slug)}`;
  const raw = await fetchJsonCached(url);
  if (!raw?.status || !raw?.movie) return null;

  const movie = {
    ...raw.movie,
    poster_url: resolveImageUrl(raw.movie.poster_url, PHIMAPI_CDN),
    thumb_url: resolveImageUrl(raw.movie.thumb_url, PHIMAPI_CDN),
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

  return {
    status: true,
    movie,
    episodes,
  };
}

async function handleFind(keyword, page = 1, limit = 48) {
  const trimmed = String(keyword || '').trim();
  if (!trimmed) {
    return {
      items: [],
      cdnDomain: '',
      pagination: { totalItems: 0, totalItemsPerPage: limit, currentPage: 1, totalPages: 1 },
    };
  }

  const searchParams = new URLSearchParams({
    keyword: trimmed,
    page: String(page),
    limit: String(limit),
  });

  const url = `${PHIMAPI_BASE}/v1/api/tim-kiem?${searchParams.toString()}`;
  const raw = await fetchJsonCached(url);
  const cdn = raw?.data?.APP_DOMAIN_CDN_IMAGE || PHIMAPI_CDN;
  const rawItems = Array.isArray(raw?.data?.items) ? raw.data.items : [];
  const items = rawItems.map((item) => normalizePhimApiItem(item, cdn));

  const rawPag = raw?.data?.params?.pagination;
  const totalItems = rawPag?.totalItems ?? items.length;
  const totalItemsPerPage = rawPag?.totalItemsPerPage ?? limit;
  const totalPages = Math.max(1, Math.ceil(totalItems / Math.max(1, totalItemsPerPage)));

  return {
    items,
    cdnDomain: '',
    pagination: {
      totalItems,
      totalItemsPerPage,
      currentPage: rawPag?.currentPage ?? page,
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

function checkRateLimit(clientIp) {
  const ip = clientIp || 'local';
  const now = Date.now();
  const entry = rateMap.get(ip);
  if (!entry || entry.resetAt <= now) {
    rateMap.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return true;
  }
  entry.count += 1;
  return entry.count <= RATE_MAX_REQ;
}

function isAuthorizedClient(request) {
  const token = request.headers.get('x-hh-client');
  if (token !== 'hhflix-web') return false;

  const reqHost = (
    request.headers.get('host') || new URL(request.url).host
  ).toLowerCase();
  const origin = request.headers.get('origin');
  const referer = request.headers.get('referer');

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

/**
 * Pure Web-Standard handler for /api/v1/* (Cloudflare Workers + Node).
 */
export async function handleWebApiRequest(request, clientIp = 'local') {
  if (request.method !== 'GET') {
    return jsonResponse(405, { error: 'Method Not Allowed' });
  }

  if (!isAuthorizedClient(request)) {
    return jsonResponse(403, { error: 'Forbidden' });
  }

  if (!checkRateLimit(clientIp)) {
    return jsonResponse(429, { error: 'Too Many Requests' });
  }

  try {
    const parsedUrl = new URL(request.url);
    const cleanPath = parsedUrl.pathname.replace(/^\/api\/v1/, '') || '/';

    if (cleanPath === '/catalog') {
      const merged = parsedUrl.searchParams.get('merged');
      if (merged) {
        const cats = merged.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 4);
        const limitPerCat = parsedUrl.searchParams.get('limit') || '14';
        const results = await Promise.all(
          cats.map((cat) => {
            const p = new URLSearchParams({ category: cat, page: '1', limit: limitPerCat });
            return fetchPhimApiCatalog(p).catch(() => ({ items: [] }));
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
        return jsonResponse(200, { items });
      }

      const data = await fetchPhimApiCatalog(parsedUrl.searchParams);
      return jsonResponse(200, data);
    }

    if (cleanPath.startsWith('/title/')) {
      const slug = decodeURIComponent(cleanPath.slice('/title/'.length)).trim();
      if (!slug) {
        return jsonResponse(400, { error: 'Missing title slug' });
      }
      const data = await handleTitleDetail(slug);
      if (!data) {
        return jsonResponse(404, { error: 'Không tìm thấy phim' });
      }
      return jsonResponse(200, data);
    }

    if (cleanPath === '/find') {
      const q = parsedUrl.searchParams.get('q') || '';
      const page = Number.parseInt(parsedUrl.searchParams.get('page') || '1', 10) || 1;
      const limit = Number.parseInt(parsedUrl.searchParams.get('limit') || '48', 10) || 48;
      const data = await handleFind(q, page, limit);
      return jsonResponse(200, data);
    }

    return jsonResponse(404, { error: 'Not Found' });
  } catch (err) {
    return jsonResponse(502, {
      error: err instanceof Error ? err.message : 'Service Unavailable',
    });
  }
}
