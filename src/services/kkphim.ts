import type {
  MovieDetailResponse,
  MovieItem,
  MovieListResult,
} from '../types/movie';
import { decodePayload, signRequest, type EncodedEnvelope } from '../utils/wire';

const API_BASE = '/api/v1';
const CACHE_TTL_MS = 5 * 60 * 1000;
const TRANSIENT_HTTP_STATUSES = new Set([429, 502, 503, 504]);
const RETRY_DELAY_MS = 350;

interface CacheEntry<T> {
  expiresAt: number;
  value: T;
}

interface InflightEntry<T> {
  promise: Promise<T>;
  controller: AbortController;
  subscribers: number;
}

const memoryCache = new Map<string, CacheEntry<unknown>>();
const inflightRequests = new Map<string, InflightEntry<unknown>>();

function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = window.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      window.clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function fetchJsonOnce<T>(url: string, signal?: AbortSignal): Promise<T> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const ts = Math.floor(Date.now() / 1000);
      const sig = signRequest(url, ts);
      const response = await fetch(url, {
        headers: {
          Accept: 'application/json',
          'X-HH-Client': 'hhflix-web',
          'X-XP-Ts': String(ts),
          'X-XP-Sig': sig,
        },
        signal,
      });

      if (!response.ok) {
        if (attempt === 0 && TRANSIENT_HTTP_STATUSES.has(response.status) && !signal?.aborted) {
          await sleepWithAbort(RETRY_DELAY_MS, signal);
          continue;
        }
        throw new Error(`Lỗi tải dữ liệu (${response.status})`);
      }

      const raw = (await response.json()) as unknown;
      const json =
        response.headers.get('X-XP-Enc') === '1'
          ? decodePayload<T>(raw as EncodedEnvelope)
          : (raw as T);
      memoryCache.set(url, {
        expiresAt: Date.now() + CACHE_TTL_MS,
        value: json,
      });
      return json;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }
      if (attempt === 0 && err instanceof TypeError && !signal?.aborted) {
        await sleepWithAbort(RETRY_DELAY_MS, signal);
        continue;
      }
      throw err;
    }
  }
  throw new Error('Lỗi tải dữ liệu');
}

async function fetchJsonCached<T>(url: string, signal?: AbortSignal): Promise<T> {
  const now = Date.now();
  const cached = memoryCache.get(url);
  if (cached && cached.expiresAt > now) {
    return cached.value as T;
  }

  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  let entry = inflightRequests.get(url) as InflightEntry<T> | undefined;
  if (!entry) {
    const controller = new AbortController();
    const promise = fetchJsonOnce<T>(url, controller.signal).finally(() => {
      if (inflightRequests.get(url)?.controller === controller) {
        inflightRequests.delete(url);
      }
    });
    entry = { promise, controller, subscribers: 0 };
    inflightRequests.set(url, entry as InflightEntry<unknown>);
  }

  entry.subscribers += 1;

  if (!signal) {
    try {
      return await entry.promise;
    } finally {
      entry.subscribers -= 1;
    }
  }

  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const onAbort = () => {
      if (settled) return;
      settled = true;
      entry!.subscribers -= 1;
      if (entry!.subscribers <= 0) {
        entry!.controller.abort();
        if (inflightRequests.get(url)?.controller === entry!.controller) {
          inflightRequests.delete(url);
        }
      }
      reject(new DOMException('Aborted', 'AbortError'));
    };

    signal.addEventListener('abort', onAbort, { once: true });

    entry!.promise.then(
      (value) => {
        if (settled) return;
        settled = true;
        signal.removeEventListener('abort', onAbort);
        entry!.subscribers -= 1;
        resolve(value);
      },
      (err) => {
        if (settled) return;
        settled = true;
        signal.removeEventListener('abort', onAbort);
        entry!.subscribers -= 1;
        reject(err);
      }
    );
  });
}

export interface MovieQueryParams {
  page?: number;
  limit?: number;
  list?: string;
  category?: string;
  country?: string;
  year?: string;
  sort_field?: 'modified.time' | '_id' | 'year';
  sort_type?: 'desc' | 'asc';
  sort_lang?: 'vietsub' | 'thuyet-minh' | 'long-tieng';
}

export type DonghuaQueryParams = MovieQueryParams;

export interface FilterOption {
  slug: string;
  label: string;
  shortLabel?: string;
}

export const MOVIE_LIST_TYPES: FilterOption[] = [
  { slug: 'phim-bo', label: 'Phim Bộ' },
  { slug: 'phim-le', label: 'Phim Lẻ' },
  { slug: 'hoat-hinh', label: 'Hoạt Hình' },
  { slug: 'tv-shows', label: 'TV Shows' },
  { slug: 'phim-thuyet-minh', label: 'Thuyết Minh' },
  { slug: 'phim-long-tieng', label: 'Lồng Tiếng' },
  { slug: '4k', label: 'Phim 4K' },
  { slug: 'phim-chieu-rap', label: 'Phim Chiếu Rạp' },
];

export const MOVIE_CATEGORIES: FilterOption[] = [
  { slug: 'hanh-dong', label: 'Hành Động', shortLabel: 'Hành Động' },
  { slug: 'tinh-cam', label: 'Tình Cảm', shortLabel: 'Tình Cảm' },
  { slug: 'hai-huoc', label: 'Hài Hước', shortLabel: 'Hài Hước' },
  { slug: 'co-trang', label: 'Cổ Trang', shortLabel: 'Cổ Trang' },
  { slug: 'tam-ly', label: 'Tâm Lý', shortLabel: 'Tâm Lý' },
  { slug: 'hinh-su', label: 'Hình Sự', shortLabel: 'Hình Sự' },
  { slug: 'vien-tuong', label: 'Viễn Tưởng', shortLabel: 'Viễn Tưởng' },
  { slug: 'phieu-luu', label: 'Phiêu Lưu', shortLabel: 'Phiêu Lưu' },
  { slug: 'kinh-di', label: 'Kinh Dị', shortLabel: 'Kinh Dị' },
  { slug: 'bi-an', label: 'Bí Ẩn', shortLabel: 'Bí Ẩn' },
  { slug: 'vo-thuat', label: 'Võ Thuật', shortLabel: 'Võ Thuật' },
  { slug: 'chinh-kich', label: 'Chính Kịch', shortLabel: 'Chính Kịch' },
  { slug: 'khoa-hoc', label: 'Khoa Học', shortLabel: 'Khoa Học' },
  { slug: 'than-thoai', label: 'Thần Thoại', shortLabel: 'Thần Thoại' },
  { slug: 'chien-tranh', label: 'Chiến Tranh', shortLabel: 'Chiến Tranh' },
  { slug: 'gia-dinh', label: 'Gia Đình', shortLabel: 'Gia Đình' },
  { slug: 'hoc-duong', label: 'Học Đường', shortLabel: 'Học Đường' },
  { slug: 'lich-su', label: 'Lịch Sử', shortLabel: 'Lịch Sử' },
  { slug: 'kinh-dien', label: 'Kinh Điển', shortLabel: 'Kinh Điển' },
  { slug: 'tai-lieu', label: 'Tài Liệu', shortLabel: 'Tài Liệu' },
  { slug: 'am-nhac', label: 'Âm Nhạc', shortLabel: 'Âm Nhạc' },
  { slug: 'phim-18', label: 'Phim 18+', shortLabel: '18+' },
];

export const MOVIE_COUNTRIES: FilterOption[] = [
  { slug: 'a-rap-xe-ut', label: 'Ả Rập Xê Út' },
  { slug: 'an-do', label: 'Ấn Độ' },
  { slug: 'anh', label: 'Anh' },
  { slug: 'au-my', label: 'Âu Mỹ' },
  { slug: 'ba-lan', label: 'Ba Lan' },
  { slug: 'bo-dao-nha', label: 'Bồ Đào Nha' },
  { slug: 'brazil', label: 'Brazil' },
  { slug: 'canada', label: 'Canada' },
  { slug: 'chau-phi', label: 'Châu Phi' },
  { slug: 'dai-loan', label: 'Đài Loan' },
  { slug: 'dan-mach', label: 'Đan Mạch' },
  { slug: 'duc', label: 'Đức' },
  { slug: 'ha-lan', label: 'Hà Lan' },
  { slug: 'han-quoc', label: 'Hàn Quốc' },
  { slug: 'hong-kong', label: 'Hồng Kông' },
  { slug: 'indonesia', label: 'Indonesia' },
  { slug: 'malaysia', label: 'Malaysia' },
  { slug: 'mexico', label: 'Mexico' },
  { slug: 'na-uy', label: 'Na Uy' },
  { slug: 'nam-phi', label: 'Nam Phi' },
  { slug: 'nga', label: 'Nga' },
  { slug: 'nhat-ban', label: 'Nhật Bản' },
  { slug: 'phap', label: 'Pháp' },
  { slug: 'philippines', label: 'Philippines' },
  { slug: 'quoc-gia-khac', label: 'Quốc Gia Khác' },
  { slug: 'tay-ban-nha', label: 'Tây Ban Nha' },
  { slug: 'thai-lan', label: 'Thái Lan' },
  { slug: 'tho-nhi-ky', label: 'Thổ Nhĩ Kỳ' },
  { slug: 'thuy-dien', label: 'Thụy Điển' },
  { slug: 'thuy-si', label: 'Thụy Sĩ' },
  { slug: 'trung-quoc', label: 'Trung Quốc' },
  { slug: 'uae', label: 'UAE' },
  { slug: 'uc', label: 'Úc' },
  { slug: 'ukraina', label: 'Ukraina' },
  { slug: 'viet-nam', label: 'Việt Nam' },
  { slug: 'y', label: 'Ý' },
];

export const MOVIE_YEARS: string[] = [
  '2026',
  '2025',
  '2024',
  '2023',
  '2022',
  '2021',
  '2020',
  '2019',
  '2018',
  '2017',
  '2016',
  '2015',
  '2014',
  '2013',
  '2012',
  '2011',
  '2010',
];

export async function fetchMovieList(
  params: MovieQueryParams = {}
): Promise<MovieListResult> {
  const search = new URLSearchParams();
  search.set('page', String(params.page ?? 1));
  search.set('limit', String(params.limit ?? 24));

  if (params.list) search.set('list', params.list);
  if (params.category) search.set('category', params.category);
  if (params.country) search.set('country', params.country);
  if (params.year) search.set('year', params.year);
  if (params.sort_field) search.set('sort_field', params.sort_field);
  if (params.sort_type) search.set('sort_type', params.sort_type);
  if (params.sort_lang) search.set('sort_lang', params.sort_lang);

  return fetchJsonCached<MovieListResult>(`${API_BASE}/catalog?${search.toString()}`);
}

export const fetchDonghuaList = fetchMovieList;

export async function fetchMergedCategories(
  categories: string[],
  limitPerCat = 14
): Promise<MovieItem[]> {
  const search = new URLSearchParams({
    merged: categories.join(','),
    limit: String(limitPerCat),
  });
  const res = await fetchJsonCached<{ items: MovieItem[] }>(
    `${API_BASE}/catalog?${search.toString()}`
  );
  return res.items ?? [];
}

export async function fetchMovieDetail(slug: string): Promise<MovieDetailResponse> {
  return fetchJsonCached<MovieDetailResponse>(
    `${API_BASE}/title/${encodeURIComponent(slug)}`
  );
}

function normalizeSearchParams(keyword: string, year?: string) {
  return {
    normalized: keyword.replace(/\s+/g, ' ').trim().slice(0, 100),
    cleanYear: (year || '').trim(),
  };
}

function buildSearchUrl(normalized: string, page: number, limit: number, cleanYear: string): string {
  const search = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });
  if (normalized) search.set('q', normalized.toLowerCase());
  if (cleanYear) search.set('year', cleanYear);
  return `${API_BASE}/find?${search.toString()}`;
}

export function getCachedSearchMovies(
  keyword: string,
  page = 1,
  limit = 48,
  year?: string
): MovieListResult | null {
  const { normalized, cleanYear } = normalizeSearchParams(keyword, year);
  if (!normalized && !cleanYear) {
    return {
      items: [],
      cdnDomain: '',
      pagination: { totalItems: 0, totalItemsPerPage: limit, currentPage: 1, totalPages: 1 },
    };
  }

  const now = Date.now();
  const exactUrl = buildSearchUrl(normalized, page, limit, cleanYear);
  const exactCached = memoryCache.get(exactUrl);
  if (exactCached && exactCached.expiresAt > now) {
    const val = exactCached.value as MovieListResult;
    return {
      ...val,
      items: val.items.slice(0, limit),
    };
  }

  if (limit < 48) {
    const canonicalUrl = buildSearchUrl(normalized, page, 48, cleanYear);
    const canonicalCached = memoryCache.get(canonicalUrl);
    if (canonicalCached && canonicalCached.expiresAt > now) {
      const val = canonicalCached.value as MovieListResult;
      return {
        ...val,
        items: val.items.slice(0, limit),
      };
    }
  }

  return null;
}

export async function searchMovies(
  keyword: string,
  page = 1,
  limit = 48,
  signal?: AbortSignal,
  year?: string
): Promise<MovieListResult> {
  const { normalized, cleanYear } = normalizeSearchParams(keyword, year);
  if (!normalized && !cleanYear) {
    return {
      items: [],
      cdnDomain: '',
      pagination: { totalItems: 0, totalItemsPerPage: limit, currentPage: 1, totalPages: 1 },
    };
  }

  const cached = getCachedSearchMovies(normalized, page, limit, cleanYear);
  if (cached) {
    return cached;
  }

  return fetchJsonCached<MovieListResult>(buildSearchUrl(normalized, page, limit, cleanYear), signal);
}

export const searchDonghua = searchMovies;
