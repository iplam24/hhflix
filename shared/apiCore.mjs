const PHIMAPI_BASE = 'https://phimapi.com';
const PHIMAPI_CDN = 'https://phimimg.com';
const NGUONC_BASE = 'https://phim.nguonc.com/api';

const CACHE_TTL_MS = 5 * 60 * 1000;
const RATE_WINDOW_MS = 60 * 1000;
const RATE_MAX_REQ = 120;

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
    memoryCache.set(url, {
      expiresAt: Date.now() + CACHE_TTL_MS,
      value: json,
    });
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

function slugifyVi(input) {
  return String(input || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function extractEpisodeNumber(text) {
  if (!text) return 0;
  const matches = String(text).match(/\d+/g);
  if (!matches || matches.length === 0) return 0;
  const nums = matches.map((m) => Number.parseInt(m, 10)).filter(Number.isFinite);
  return nums.length > 0 ? Math.max(...nums) : 0;
}

function formatEpisodeName(rawName) {
  const trimmed = String(rawName || '').trim();
  if (/^\d+$/.test(trimmed)) {
    return `Tập ${trimmed}`;
  }
  return trimmed;
}

function normalizePhimApiItem(item, cdn) {
  return {
    ...item,
    poster_url: resolveImageUrl(item.poster_url, cdn),
    thumb_url: resolveImageUrl(item.thumb_url, cdn),
  };
}

function isPhimApiChineseDonghua(item) {
  if (!item || item.type !== 'hoathinh') return false;
  if (Array.isArray(item.country) && item.country.length > 0) {
    return item.country.some((c) => c.slug === 'trung-quoc');
  }
  return true;
}

function findNguonCGroup(category, groupName) {
  if (!category || typeof category !== 'object') return [];
  const target = groupName.toLowerCase();
  for (const entry of Object.values(category)) {
    if (entry?.group?.name?.toLowerCase() === target) {
      return Array.isArray(entry.list) ? entry.list : [];
    }
  }
  return [];
}

function isNguonCChineseDonghua(rawMovie) {
  const countries = findNguonCGroup(rawMovie.category, 'Quốc gia');
  const genres = findNguonCGroup(rawMovie.category, 'Thể loại');
  const isChina = countries.some((c) => slugifyVi(c.name) === 'trung-quoc');
  const isAnimation = genres.some((g) => slugifyVi(g.name) === 'hoat-hinh');
  return isChina && isAnimation;
}

function formatAudioLabel(rawServerName) {
  const lower = String(rawServerName || '').toLowerCase();
  if (lower.includes('thuyết minh') || lower.includes('thuyet minh')) return 'Thuyết Minh';
  if (lower.includes('lồng tiếng') || lower.includes('long tieng')) return 'Lồng Tiếng';
  return 'Vietsub';
}

async function fetchPhimApiCatalog(searchParams) {
  const upstreamParams = new URLSearchParams();
  upstreamParams.set('country', 'trung-quoc');
  upstreamParams.set('page', searchParams.get('page') || '1');
  upstreamParams.set('limit', searchParams.get('limit') || '24');

  for (const key of ['category', 'year', 'sort_field', 'sort_type', 'sort_lang']) {
    const val = searchParams.get(key);
    if (val) upstreamParams.set(key, val);
  }

  const url = `${PHIMAPI_BASE}/v1/api/danh-sach/hoat-hinh?${upstreamParams.toString()}`;
  const raw = await fetchJsonCached(url);
  const cdn = raw?.data?.APP_DOMAIN_CDN_IMAGE || PHIMAPI_CDN;
  const rawItems = raw?.data?.items ?? [];
  const items = rawItems
    .filter(isPhimApiChineseDonghua)
    .map((it) => normalizePhimApiItem(it, cdn));

  const rawPag = raw?.data?.params?.pagination;
  const limit = Number.parseInt(upstreamParams.get('limit') || '24', 10) || 24;
  const page = Number.parseInt(upstreamParams.get('page') || '1', 10) || 1;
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

async function fetchPhimApiDetail(slug) {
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
      rawName: srv.server_name,
      audioLabel: formatAudioLabel(srv.server_name),
      server_data: (srv.server_data ?? []).filter(
        (ep) => Boolean(ep?.link_m3u8?.trim()) || Boolean(ep?.link_embed?.trim())
      ),
    }))
    .filter((srv) => srv.server_data.length > 0);

  return { movie, episodes };
}

async function fetchNguonCDetail(slug) {
  try {
    const url = `${NGUONC_BASE}/film/${encodeURIComponent(slug)}`;
    const raw = await fetchJsonCached(url);
    if (raw?.status !== 'success' || !raw?.movie) return null;

    const m = raw.movie;
    const genres = findNguonCGroup(m.category, 'Thể loại').map((g) => ({
      id: g.id,
      name: g.name,
      slug: slugifyVi(g.name),
    }));
    const countries = findNguonCGroup(m.category, 'Quốc gia').map((c) => ({
      id: c.id,
      name: c.name,
      slug: slugifyVi(c.name),
    }));
    const yearList = findNguonCGroup(m.category, 'Năm');
    const parsedYear = yearList[0]?.name ? Number.parseInt(yearList[0].name, 10) : undefined;

    // NguonC swaps thumb_url (portrait) and poster_url (landscape)
    const portraitUrl = m.thumb_url || m.poster_url || '';
    const landscapeUrl = m.poster_url || m.thumb_url || '';

    const movie = {
      _id: m.id,
      name: m.name,
      slug: m.slug,
      origin_name: m.original_name || '',
      type: 'hoathinh',
      poster_url: portraitUrl,
      thumb_url: landscapeUrl,
      time: m.time,
      episode_current: m.current_episode,
      episode_total: m.total_episodes ? String(m.total_episodes) : undefined,
      quality: m.quality,
      lang: m.language,
      year: Number.isFinite(parsedYear) ? parsedYear : undefined,
      category: genres,
      country: countries,
      content: stripHtml(m.description),
      actor: m.casts ? m.casts.split(',').map((s) => s.trim()).filter(Boolean) : [],
      director: m.director ? m.director.split(',').map((s) => s.trim()).filter(Boolean) : [],
      modified: m.modified ? { time: m.modified } : undefined,
    };

    const episodes = (m.episodes ?? [])
      .map((srv) => {
        const items = (srv.items ?? [])
          .map((it) => ({
            name: formatEpisodeName(it.name),
            slug: it.slug,
            filename: it.name,
            link_embed: it.embed?.trim() || '',
            link_m3u8: it.m3u8?.trim() || '',
          }))
          .filter((ep) => Boolean(ep.link_embed) || Boolean(ep.link_m3u8));

        return {
          rawName: srv.server_name,
          audioLabel: formatAudioLabel(srv.server_name),
          server_data: items,
        };
      })
      .filter((srv) => srv.server_data.length > 0);

    return {
      isChineseDonghua: isNguonCChineseDonghua(m),
      movie,
      episodes,
    };
  } catch {
    return null;
  }
}

async function searchNguonC(keyword) {
  try {
    const url = `${NGUONC_BASE}/films/search?keyword=${encodeURIComponent(keyword)}`;
    const raw = await fetchJsonCached(url);
    return Array.isArray(raw?.items) ? raw.items : [];
  } catch {
    return [];
  }
}

/**
 * Always puts Ad-Free HLS servers first (VIP 1 • Không QC • HLS),
 * followed by Embed servers labeled clearly (Ra tập sớm • Embed or Dự phòng • Embed).
 */
function brandServers(phimServers, nguonServers, nguonCHasNewer) {
  const brand = (servers, startVip, tag) =>
    servers.map((srv, idx) => ({
      server_name: `VIP ${startVip + idx} • ${srv.audioLabel} (${tag})`,
      server_data: srv.server_data,
    }));

  if (phimServers.length === 0) {
    return brand(nguonServers, 1, 'Ra tập sớm • Embed');
  }

  const hlsTagged = brand(phimServers, 1, 'Không QC • HLS');
  const embedTag = nguonCHasNewer ? 'Ra tập sớm • Embed' : 'Dự phòng • Embed';
  const embedTagged = brand(nguonServers, hlsTagged.length + 1, embedTag);
  return [...hlsTagged, ...embedTagged];
}

async function handleTitleDetail(slug) {
  const [phimRes, nguonRes] = await Promise.allSettled([
    fetchPhimApiDetail(slug),
    fetchNguonCDetail(slug),
  ]);

  const phim = phimRes.status === 'fulfilled' ? phimRes.value : null;
  const nguon = nguonRes.status === 'fulfilled' ? nguonRes.value : null;

  if (!phim && !nguon) {
    return null;
  }

  if (!phim && nguon) {
    return {
      status: true,
      movie: nguon.movie,
      episodes: brandServers([], nguon.episodes, true),
    };
  }

  if (phim && !nguon) {
    return {
      status: true,
      movie: phim.movie,
      episodes: brandServers(phim.episodes, [], false),
    };
  }

  const phimMax = Math.max(0, ...phim.episodes.map((s) => s.server_data.length));
  const nguonMax = Math.max(0, ...nguon.episodes.map((s) => s.server_data.length));
  const phimEpNum = extractEpisodeNumber(phim.movie.episode_current);
  const nguonEpNum = extractEpisodeNumber(nguon.movie.episode_current);
  const nguonCHasNewer = nguonMax > phimMax || nguonEpNum > phimEpNum;

  return {
    status: true,
    movie: {
      ...phim.movie,
      episode_current: nguonCHasNewer
        ? nguon.movie.episode_current || phim.movie.episode_current
        : phim.movie.episode_current,
    },
    episodes: brandServers(phim.episodes, nguon.episodes, nguonCHasNewer),
  };
}

async function handleFind(keyword, page = 1, limit = 64) {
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
    country: 'trung-quoc',
    page: String(page),
    limit: String(limit),
  });

  const url = `${PHIMAPI_BASE}/v1/api/tim-kiem?${searchParams.toString()}`;
  const [phimRes, nguonRes] = await Promise.allSettled([
    fetchJsonCached(url),
    searchNguonC(trimmed),
  ]);

  const raw = phimRes.status === 'fulfilled' ? phimRes.value : null;
  const cdn = raw?.data?.APP_DOMAIN_CDN_IMAGE || PHIMAPI_CDN;
  const rawItems = raw?.data?.items ?? [];

  const phimItems = rawItems
    .filter(isPhimApiChineseDonghua)
    .map((item) => normalizePhimApiItem(item, cdn));

  const nguonItems = nguonRes.status === 'fulfilled' ? nguonRes.value : [];
  const nguonBySlug = new Map(nguonItems.map((it) => [it.slug, it]));

  const items = phimItems.map((item) => {
    const nc = nguonBySlug.get(item.slug);
    if (!nc?.current_episode) return item;
    if (extractEpisodeNumber(nc.current_episode) > extractEpisodeNumber(item.episode_current)) {
      return { ...item, episode_current: nc.current_episode };
    }
    return item;
  });

  const existingSlugs = new Set(items.map((it) => it.slug));
  const unmatched = nguonItems.filter((it) => !existingSlugs.has(it.slug)).slice(0, 5);
  if (unmatched.length > 0) {
    const details = await Promise.all(unmatched.map((it) => fetchNguonCDetail(it.slug)));
    for (const det of details) {
      if (det && det.isChineseDonghua) {
        items.push(det.movie);
      }
    }
  }

  const rawPag = raw?.data?.params?.pagination;
  return {
    items,
    cdnDomain: '',
    pagination: {
      totalItems: items.length,
      totalItemsPerPage: rawPag?.totalItemsPerPage ?? limit,
      currentPage: rawPag?.currentPage ?? page,
      totalPages: 1,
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
 * Pure Web-Standard handler for /api/v1/* (runs on Cloudflare Pages Functions & Node).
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
      const limit = Number.parseInt(parsedUrl.searchParams.get('limit') || '64', 10) || 64;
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
