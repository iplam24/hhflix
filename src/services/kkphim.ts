import type {
  MovieDetailResponse,
  MovieItem,
  MovieListResult,
} from '../types/movie';

const API_BASE = '/api/v1';
const CACHE_TTL_MS = 5 * 60 * 1000;

interface CacheEntry<T> {
  expiresAt: number;
  value: T;
}

const memoryCache = new Map<string, CacheEntry<unknown>>();
const inflightRequests = new Map<string, Promise<unknown>>();

async function fetchJsonCached<T>(url: string): Promise<T> {
  const now = Date.now();
  const cached = memoryCache.get(url);
  if (cached && cached.expiresAt > now) {
    return cached.value as T;
  }

  const inflight = inflightRequests.get(url);
  if (inflight) {
    return inflight as Promise<T>;
  }

  const promise = (async () => {
    const response = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'X-HH-Client': 'hhflix-web',
      },
    });
    if (!response.ok) {
      throw new Error(`Lỗi tải dữ liệu (${response.status})`);
    }
    const json = (await response.json()) as T;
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

export interface DonghuaQueryParams {
  page?: number;
  limit?: number;
  category?: string;
  year?: string;
  sort_field?: 'modified.time' | '_id' | 'year';
  sort_type?: 'desc' | 'asc';
  sort_lang?: 'vietsub' | 'thuyet-minh' | 'long-tieng';
}

export interface DonghuaCategory {
  slug: string;
  label: string;
  shortLabel: string;
}

export const DONGHUA_CATEGORIES: DonghuaCategory[] = [
  { slug: 'vien-tuong', label: 'Tiên Hiệp & Viễn Tưởng', shortLabel: 'Tiên Hiệp / Viễn Tưởng' },
  { slug: 'phieu-luu', label: 'Phiêu Lưu & Kỳ Ảo', shortLabel: 'Phiêu Lưu' },
  { slug: 'hanh-dong', label: 'Hành Động & Chiến Đấu', shortLabel: 'Hành Động' },
  { slug: 'hai-huoc', label: 'Hài Hước & Giải Trí', shortLabel: 'Hài Hước' },
  { slug: 'bi-an', label: 'Bí Ẩn & Trinh Thám', shortLabel: 'Bí Ẩn' },
  { slug: 'tinh-cam', label: 'Tình Cảm & Ngôn Tình', shortLabel: 'Tình Cảm' },
  { slug: 'co-trang', label: 'Cổ Trang & Kiếm Hiệp', shortLabel: 'Cổ Trang' },
  { slug: 'vo-thuat', label: 'Võ Thuật', shortLabel: 'Võ Thuật' },
  { slug: 'than-thoai', label: 'Thần Thoại', shortLabel: 'Thần Thoại' },
];

export async function fetchDonghuaList(
  params: DonghuaQueryParams = {}
): Promise<MovieListResult> {
  const search = new URLSearchParams();
  search.set('page', String(params.page ?? 1));
  search.set('limit', String(params.limit ?? 24));

  if (params.category) search.set('category', params.category);
  if (params.year) search.set('year', params.year);
  if (params.sort_field) search.set('sort_field', params.sort_field);
  if (params.sort_type) search.set('sort_type', params.sort_type);
  if (params.sort_lang) search.set('sort_lang', params.sort_lang);

  return fetchJsonCached<MovieListResult>(`${API_BASE}/catalog?${search.toString()}`);
}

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

export async function searchDonghua(
  keyword: string,
  page = 1,
  limit = 64
): Promise<MovieListResult> {
  const trimmed = keyword.trim();
  if (!trimmed) {
    return {
      items: [],
      cdnDomain: '',
      pagination: { totalItems: 0, totalItemsPerPage: limit, currentPage: 1, totalPages: 1 },
    };
  }

  const search = new URLSearchParams({
    q: trimmed,
    page: String(page),
    limit: String(limit),
  });

  return fetchJsonCached<MovieListResult>(`${API_BASE}/find?${search.toString()}`);
}
