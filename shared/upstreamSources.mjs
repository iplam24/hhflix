import {
  discoverHhpandaDomain,
  hhpandaCatalog,
  hhpandaFindPostIdBySlug,
  hhpandaFindPostIdByTitle,
  hhpandaMovieById,
  hhpandaSlugFromPermalink,
  seedHhpandaDomain,
} from './hhpanda.mjs';

export const PHIMAPI_BASE = 'https://phimapi.com';
export const PHIMAPI_CDN = 'https://phimimg.com';
export const VSMOV_BASE = 'https://vsmov.com';
export const HHPANDA_QUALITIES = new Set(['tiktik', 'pro', 'vip4k']);
export const BROWSER_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export function resolveRawImageUrl(url, cdn = PHIMAPI_CDN) {
  if (!url) return '';
  const trimmed = String(url).trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/api/v1/')) return trimmed;
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }
  return `${String(cdn || PHIMAPI_CDN).replace(/\/+$/, '')}/${trimmed.replace(/^\/+/, '')}`;
}

export function stripHtml(html) {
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

export function normalizeTmdb(tmdb) {
  if (!tmdb || typeof tmdb !== 'object') return undefined;
  return {
    ...tmdb,
    vote_average: Number(tmdb.vote_average) || 0,
    vote_count: Number(tmdb.vote_count) || 0,
  };
}

export function normalizeTitleKey(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function isSameMovie(a, b) {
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

export function formatAudioLabel(rawServerName) {
  const lower = String(rawServerName || '').toLowerCase();
  if (lower.includes('thuyết minh') || lower.includes('thuyet minh')) return 'Thuyết Minh';
  if (lower.includes('lồng tiếng') || lower.includes('long tieng')) return 'Lồng Tiếng';
  return 'Vietsub';
}

export function isChineseDonghua(movie) {
  if (!movie || typeof movie !== 'object') return false;
  if (movie.primary_source === 'hhpanda') return true;
  const countries = Array.isArray(movie.country) ? movie.country : [];
  const hasChina = countries.some((c) => {
    const slug = String(c?.slug || '').toLowerCase();
    const name = normalizeTitleKey(c?.name || '');
    return slug === 'trung-quoc' || name === 'trung quoc' || name === 'china';
  });
  const type = String(movie.type || '').toLowerCase();
  const lists = Array.isArray(movie.lists) ? movie.lists : [];
  const isAnim =
    type === 'hoathinh' ||
    lists.includes('hoat-hinh') ||
    lists.includes('donghua');
  if (movie.sources?.hhpanda && (isAnim || !type)) return true;
  return Boolean(isAnim && hasChina);
}

export function normalizePhimApiRawItem(item, cdn = PHIMAPI_CDN, extraLists = []) {
  if (!item || typeof item !== 'object' || !item.slug) return null;
  const lists = new Set(Array.isArray(extraLists) ? extraLists : []);
  if (item.type === 'series') lists.add('phim-bo');
  else if (item.type === 'single') lists.add('phim-le');
  else if (item.type === 'hoathinh') lists.add('hoat-hinh');
  else if (item.type === 'tvshows') lists.add('tv-shows');
  if (item.chieurap) lists.add('phim-chieu-rap');
  const langLower = String(item.lang || '').toLowerCase();
  if (langLower.includes('thuyết minh') || langLower.includes('thuyet minh')) {
    lists.add('phim-thuyet-minh');
  }
  if (langLower.includes('lồng tiếng') || langLower.includes('long tieng')) {
    lists.add('phim-long-tieng');
  }
  if (langLower.includes('vietsub')) {
    lists.add('phim-vietsub');
  }

  return {
    ...item,
    poster_url: resolveRawImageUrl(item.poster_url, cdn),
    thumb_url: resolveRawImageUrl(item.thumb_url, cdn),
    tmdb: item.tmdb ? normalizeTmdb(item.tmdb) : undefined,
    content: item.content ? stripHtml(item.content) : undefined,
    lists: Array.from(lists),
    primary_source: 'phimapi',
    sources: {
      phimapi: { slug: String(item.slug) },
    },
  };
}

export function normalizeVsmovRawItem(item, defaultQuality = '', extraLists = []) {
  if (!item || typeof item !== 'object' || !item.slug) return null;
  const lists = new Set(Array.isArray(extraLists) ? extraLists : []);
  const quality = item.quality || defaultQuality || undefined;
  if (/\b4k\b|2160p/i.test(String(quality || ''))) {
    lists.add('4k');
  }
  // VSMov swaps poster_url (landscape) and thumb_url (portrait) relative to PhimAPI
  return {
    ...item,
    _id: String(item._id ?? item.slug ?? ''),
    poster_url: resolveRawImageUrl(item.thumb_url || item.poster_url, VSMOV_BASE),
    thumb_url: resolveRawImageUrl(item.poster_url || item.thumb_url, VSMOV_BASE),
    tmdb: item.tmdb ? normalizeTmdb(item.tmdb) : undefined,
    quality,
    content: item.content ? stripHtml(item.content) : undefined,
    lists: Array.from(lists),
    primary_source: 'vsmov',
    sources: {
      vsmov: { slug: String(item.slug) },
    },
  };
}

export function normalizeHhpandaRawItem(item) {
  if (!item || typeof item !== 'object' || item.id === undefined) return null;
  const postId = String(item.id);
  const slug = hhpandaSlugFromPermalink(item.permalink) || `dh-${postId}`;
  const categories = Array.isArray(item.categories) ? item.categories : [];
  const is4k =
    /\b4k\b/i.test(String(item.quality || '')) ||
    /\b4k\b/i.test(String(item.episodeLabel || ''));
  return {
    _id: `dh_${postId}`,
    name: String(item.title || '').trim(),
    slug,
    origin_name: String(item.originalTitle || item.title || '').trim(),
    type: 'hoathinh',
    poster_url: resolveRawImageUrl(item.thumb),
    thumb_url: resolveRawImageUrl(item.thumb),
    episode_current: String(item.lastEpisode || '').trim() || undefined,
    episode_total: String(item.episodeLabel || '').trim() || undefined,
    quality: is4k ? '4K' : item.quality ? String(item.quality).trim() : undefined,
    lang: 'Vietsub',
    view: Number(item.views) || undefined,
    country: [{ name: 'Trung Quốc', slug: 'trung-quoc' }],
    category: categories
      .map((name) => String(name || '').trim())
      .filter(Boolean)
      .map((name) => ({ name, slug: normalizeTitleKey(name).replace(/ /g, '-') })),
    lists: ['hoat-hinh', 'donghua'],
    modified: item.modified ? { time: String(item.modified) } : undefined,
    content: item.content ? stripHtml(item.content) : undefined,
    primary_source: 'hhpanda',
    sources: {
      hhpanda: { id: postId, slug },
    },
  };
}

export function normalizePhimApiServersRaw(rawEpisodes) {
  return (Array.isArray(rawEpisodes) ? rawEpisodes : [])
    .map((srv) => ({
      audioLabel: formatAudioLabel(srv?.server_name),
      server_data: (Array.isArray(srv?.server_data) ? srv.server_data : [])
        .map((ep) => ({
          name: String(ep?.name || '').trim(),
          slug: String(ep?.slug || '').trim(),
          filename: String(ep?.filename || ep?.name || '').trim(),
          link_embed: String(ep?.link_embed || '').trim(),
          link_m3u8: String(ep?.link_m3u8 || '').trim(),
        }))
        .filter((ep) => Boolean(ep.link_m3u8) || Boolean(ep.link_embed)),
    }))
    .filter((srv) => srv.server_data.length > 0)
    .map((srv, idx) => ({
      server_name: `VIP ${idx + 1} • ${srv.audioLabel} (Không QC • HLS)`,
      server_data: srv.server_data,
    }));
}

export function normalizeVsmovServersRaw(rawEpisodes) {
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

export function normalizeHhpandaServersRaw(detail) {
  const qualities =
    Array.isArray(detail?.qualities) && detail.qualities.length
      ? detail.qualities
      : [{ id: 'pro', label: '1080P' }];
  const orderedQualities = [...qualities].sort(
    (a, b) =>
      Number(/\b4k\b/i.test(`${b.id} ${b.label}`)) -
      Number(/\b4k\b/i.test(`${a.id} ${a.label}`))
  );
  const rawServers = Array.isArray(detail?.servers) ? detail.servers : [];
  const servers = [];

  for (const quality of orderedQualities) {
    const qualityId = String(quality?.id || 'pro');
    const is4k = /\b4k\b/i.test(`${qualityId} ${quality?.label || ''}`);
    const qualityPrefix = is4k
      ? 'VIP Ultra 4K'
      : qualityId === 'tiktik'
        ? 'VIP HD #1'
        : 'VIP HD #2';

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
            link_embed: '',
            link_m3u8: '',
            hp: {
              postId: String(detail.id),
              epSlug,
              serverId: String(serverId),
              qualityId,
            },
          };
        })
        .filter(Boolean);

      if (serverData.length === 0) continue;
      servers.push({
        server_name: `${qualityPrefix} • ${formatAudioLabel(srv?.name || '')}`,
        server_data: serverData,
      });
    }
  }

  return servers;
}

async function fetchJsonDirect(url, timeoutMs = 7000) {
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
    });
    if (!res.ok) {
      const err = new Error(`Upstream HTTP ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return await res.json();
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function fetchPhimApiLatestPageRaw(page = 1, timeoutMs = 7000) {
  const raw = await fetchJsonDirect(
    `${PHIMAPI_BASE}/danh-sach/phim-moi-cap-nhat-v3?page=${page}`,
    timeoutMs
  );
  const cdn = raw?.pathImage || PHIMAPI_CDN;
  const rawItems = Array.isArray(raw?.items)
    ? raw.items.filter((it) => it && typeof it === 'object')
    : [];
  const items = rawItems.map((it) => normalizePhimApiRawItem(it, cdn)).filter(Boolean);
  const pag = raw?.pagination || {};
  const totalItems = Number(pag.totalItems) || items.length;
  const totalItemsPerPage = Math.max(1, Number(pag.totalItemsPerPage) || 24);
  const totalPages = Number(pag.totalPages) || Math.max(1, Math.ceil(totalItems / totalItemsPerPage));
  return {
    items,
    pagination: {
      totalItems,
      totalItemsPerPage,
      currentPage: Number(pag.currentPage) || page,
      totalPages,
    },
  };
}

export async function fetchVsmovListPageRaw(listSlug, page = 1, timeoutMs = 6000) {
  const raw = await fetchJsonDirect(
    `${VSMOV_BASE}/api/danh-sach/${encodeURIComponent(listSlug)}?page=${page}`,
    timeoutMs
  );
  const rawItems = Array.isArray(raw?.items)
    ? raw.items
    : Array.isArray(raw?.data?.items)
      ? raw.data.items
      : [];
  const defaultQuality = listSlug === '4k' ? '4K' : '';
  const items = rawItems
    .filter((it) => it && typeof it === 'object')
    .map((it) => normalizeVsmovRawItem(it, defaultQuality, [listSlug]))
    .filter(Boolean);
  const pag = raw?.pagination || raw?.data?.params?.pagination || {};
  const totalItems = Number(pag.totalItems) || items.length;
  const totalItemsPerPage = Math.max(1, Number(pag.totalItemsPerPage) || 20);
  const totalPages = Number(pag.totalPages) || Math.max(1, Math.ceil(totalItems / totalItemsPerPage));
  return {
    items,
    pagination: {
      totalItems,
      totalItemsPerPage,
      currentPage: Number(pag.currentPage) || page,
      totalPages,
    },
  };
}

export async function fetchHhpandaCatalogPageRaw(page = 1, { ctx = null, timeoutMs = 7000 } = {}) {
  const raw = await hhpandaCatalog(page, { ctx, timeoutMs });
  const items = (raw.items || []).map((it) => normalizeHhpandaRawItem(it)).filter(Boolean);
  const totalItems = Number(raw.total) || items.length;
  const totalPages = Math.max(1, Number(raw.pages) || 1);
  return {
    items,
    pagination: {
      totalItems,
      totalItemsPerPage: Math.max(1, Math.ceil(totalItems / totalPages)),
      currentPage: Number(raw.page) || page,
      totalPages,
    },
  };
}

export async function fetchPhimApiDetailRawDirect(slug, timeoutMs = 6000) {
  try {
    const raw = await fetchJsonDirect(
      `${PHIMAPI_BASE}/phim/${encodeURIComponent(slug)}`,
      timeoutMs
    );
    if (!raw?.status || !raw?.movie) return null;
    const movie = normalizePhimApiRawItem(raw.movie, PHIMAPI_CDN);
    if (!movie) return null;
    const episodes = normalizePhimApiServersRaw(raw.episodes);
    return { movie, episodes };
  } catch {
    return null;
  }
}

export async function fetchVsmovDetailRawDirect(slug, timeoutMs = 5000) {
  try {
    const raw = await fetchJsonDirect(
      `${VSMOV_BASE}/api/phim/${encodeURIComponent(slug)}`,
      timeoutMs
    );
    if (!raw?.status || !raw?.movie) return null;
    const movie = normalizeVsmovRawItem(raw.movie);
    if (!movie) return null;
    const episodes = normalizeVsmovServersRaw(raw.episodes);
    if (episodes.some((s) => /\b4k\b/i.test(s.server_name)) || /\b4k\b/i.test(movie.quality || '')) {
      movie.quality = '4K';
    }
    return { movie, episodes };
  } catch {
    return null;
  }
}

export async function fetchHhpandaDetailRawByIdDirect(postId, { ctx = null, timeoutMs = 6000 } = {}) {
  try {
    const detail = await hhpandaMovieById(postId, { ctx, timeoutMs });
    if (!detail) return null;
    const movie = normalizeHhpandaRawItem(detail);
    if (!movie) return null;
    const episodes = normalizeHhpandaServersRaw(detail);
    if (episodes.length === 0) return null;
    return { movie, episodes };
  } catch {
    return null;
  }
}

export async function fetchHhpandaDetailRawBySlugDirect(slug, fallbackTitle = '', { ctx = null, timeoutMs = 6000 } = {}) {
  try {
    let postId = await hhpandaFindPostIdBySlug(slug, { ctx, timeoutMs });
    if (!postId && fallbackTitle) {
      postId = await hhpandaFindPostIdByTitle(fallbackTitle, { ctx, timeoutMs });
    }
    if (!postId) return null;
    return await fetchHhpandaDetailRawByIdDirect(postId, { ctx, timeoutMs });
  } catch {
    return null;
  }
}

export async function discoverAllSources(savedDomains = {}) {
  const hpSaved = savedDomains?.hhpanda;
  if (hpSaved?.activeBase || hpSaved?.candidates?.length) {
    seedHhpandaDomain({
      activeBase: hpSaved.activeBase || '',
      candidates: hpSaved.candidates || [],
    });
  }

  const probeSimple = async (base, path) => {
    try {
      await fetchJsonDirect(`${base}${path}`, 4000);
      return { ok: true, activeBase: base, candidates: [base] };
    } catch {
      return { ok: false, activeBase: base, candidates: [base] };
    }
  };

  const [phimRes, vsmovRes, hpRes] = await Promise.allSettled([
    probeSimple(PHIMAPI_BASE, '/danh-sach/phim-moi-cap-nhat-v3?page=1'),
    probeSimple(VSMOV_BASE, '/api/danh-sach/4k?page=1'),
    discoverHhpandaDomain({ extraCandidates: hpSaved?.candidates || [] }),
  ]);

  return {
    phimapi:
      phimRes.status === 'fulfilled'
        ? phimRes.value
        : { ok: false, activeBase: PHIMAPI_BASE, candidates: [PHIMAPI_BASE] },
    vsmov:
      vsmovRes.status === 'fulfilled'
        ? vsmovRes.value
        : { ok: false, activeBase: VSMOV_BASE, candidates: [VSMOV_BASE] },
    hhpanda:
      hpRes.status === 'fulfilled'
        ? hpRes.value
        : { ok: false, activeBase: hpSaved?.activeBase || '', candidates: hpSaved?.candidates || [] },
  };
}
