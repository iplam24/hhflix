import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react';
import { MovieCard } from '../components/MovieCard';
import {
  fetchMovieList,
  MOVIE_CATEGORIES,
  MOVIE_COUNTRIES,
  MOVIE_LIST_TYPES,
} from '../services/kkphim';
import type { MovieItem, PaginationInfo } from '../types/movie';

const YEAR_OPTIONS = ['2026', '2025', '2024', '2023', '2022', '2021', '2020', '2019', '2018'];

export function BrowsePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const list = searchParams.get('list') || '';
  const category = searchParams.get('category') || '';
  const country = searchParams.get('country') || '';
  const lang = (searchParams.get('lang') || '') as '' | 'vietsub' | 'thuyet-minh' | 'long-tieng';
  const year = searchParams.get('year') || '';
  const sort = searchParams.get('sort') || 'modified.time:desc';
  const page = Math.max(1, Number(searchParams.get('page') || '1') || 1);

  const [items, setItems] = useState<MovieItem[]>([]);
  const [pagination, setPagination] = useState<PaginationInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    const [sortFieldRaw, sortTypeRaw] = sort.split(':');
    const sort_field =
      sortFieldRaw === 'year' || sortFieldRaw === '_id' ? sortFieldRaw : 'modified.time';
    const sort_type = sortTypeRaw === 'asc' ? 'asc' : 'desc';

    fetchMovieList({
      page,
      limit: 24,
      list: list || undefined,
      category: category || undefined,
      country: country || undefined,
      year: year || undefined,
      sort_lang: lang || undefined,
      sort_field,
      sort_type,
    })
      .then((res) => {
        if (!cancelled) {
          setItems(res.items);
          setPagination(res.pagination);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Lỗi tải danh sách phim');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [list, category, country, lang, year, sort, page]);

  const updateParam = (key: string, value: string) => {
    const next = new URLSearchParams(searchParams);
    if (value) {
      next.set(key, value);
    } else {
      next.delete(key);
    }
    if (key !== 'page') {
      next.delete('page');
    }
    setSearchParams(next);
  };

  const resetFilters = () => {
    setSearchParams({});
  };

  const headingTitle = useMemo(() => {
    const parts: string[] = [];
    const listLabel = MOVIE_LIST_TYPES.find((l) => l.slug === list)?.label;
    const catLabel = MOVIE_CATEGORIES.find((c) => c.slug === category)?.label;
    const countryLabel = MOVIE_COUNTRIES.find((c) => c.slug === country)?.label;
    if (listLabel) parts.push(listLabel);
    if (catLabel) parts.push(catLabel);
    if (countryLabel) parts.push(countryLabel);
    if (year) parts.push(`Năm ${year}`);
    return parts.length > 0 ? parts.join(' • ') : 'Kho Phim Tổng Hợp';
  }, [list, category, country, year]);

  const hasFilters = Boolean(
    list || category || country || lang || year || sort !== 'modified.time:desc'
  );
  const totalPages = pagination?.totalPages ?? 1;

  return (
    <main className="mx-auto min-h-screen max-w-[1600px] px-4 pt-24 pb-12 sm:px-8 lg:px-12">
      <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-cyan-400">
            VXPHIM Full Catalog
          </p>
          <h1 className="mt-1 text-2xl sm:text-3xl font-extrabold text-white">
            {headingTitle}
          </h1>
          {pagination && !loading && (
            <p className="mt-1 text-xs sm:text-sm text-neutral-400">
              Tìm thấy{' '}
              <strong className="text-neutral-200">
                {pagination.totalItems.toLocaleString('vi-VN')}
              </strong>{' '}
              bộ phim
            </p>
          )}
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={list}
            onChange={(e) => updateParam('list', e.target.value)}
            aria-label="Lọc theo loại phim"
            className="rounded-md border border-cyan-400/20 bg-[#0D1420] px-3 py-2 text-xs sm:text-sm text-white outline-none focus:border-cyan-400 cursor-pointer"
          >
            <option value="">Tất cả định dạng</option>
            {MOVIE_LIST_TYPES.map((t) => (
              <option key={t.slug} value={t.slug}>
                {t.label}
              </option>
            ))}
          </select>

          <select
            value={category}
            onChange={(e) => updateParam('category', e.target.value)}
            aria-label="Lọc theo thể loại"
            className="rounded-md border border-cyan-400/20 bg-[#0D1420] px-3 py-2 text-xs sm:text-sm text-white outline-none focus:border-cyan-400 cursor-pointer"
          >
            <option value="">Tất cả thể loại</option>
            {MOVIE_CATEGORIES.map((cat) => (
              <option key={cat.slug} value={cat.slug}>
                {cat.label}
              </option>
            ))}
          </select>

          <select
            value={country}
            onChange={(e) => updateParam('country', e.target.value)}
            aria-label="Lọc theo quốc gia"
            className="rounded-md border border-cyan-400/20 bg-[#0D1420] px-3 py-2 text-xs sm:text-sm text-white outline-none focus:border-cyan-400 cursor-pointer"
          >
            <option value="">Tất cả quốc gia</option>
            {MOVIE_COUNTRIES.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.label}
              </option>
            ))}
          </select>

          <select
            value={lang}
            onChange={(e) => updateParam('lang', e.target.value)}
            aria-label="Lọc theo ngôn ngữ"
            className="rounded-md border border-cyan-400/20 bg-[#0D1420] px-3 py-2 text-xs sm:text-sm text-white outline-none focus:border-cyan-400 cursor-pointer"
          >
            <option value="">Tất cả bản dịch</option>
            <option value="vietsub">Vietsub</option>
            <option value="thuyet-minh">Thuyết Minh</option>
            <option value="long-tieng">Lồng Tiếng</option>
          </select>

          <select
            value={year}
            onChange={(e) => updateParam('year', e.target.value)}
            aria-label="Lọc theo năm"
            className="rounded-md border border-cyan-400/20 bg-[#0D1420] px-3 py-2 text-xs sm:text-sm text-white outline-none focus:border-cyan-400 cursor-pointer"
          >
            <option value="">Tất cả năm</option>
            {YEAR_OPTIONS.map((y) => (
              <option key={y} value={y}>
                Năm {y}
              </option>
            ))}
          </select>

          <select
            value={sort}
            onChange={(e) => updateParam('sort', e.target.value)}
            aria-label="Sắp xếp"
            className="rounded-md border border-cyan-400/20 bg-[#0D1420] px-3 py-2 text-xs sm:text-sm text-white outline-none focus:border-cyan-400 cursor-pointer"
          >
            <option value="modified.time:desc">Mới cập nhật</option>
            <option value="year:desc">Năm phát hành mới nhất</option>
            <option value="year:asc">Năm phát hành cũ nhất</option>
          </select>

          {hasFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-white/10 px-3 py-2 text-xs sm:text-sm font-medium text-neutral-200 hover:bg-white/20 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Đặt lại</span>
            </button>
          )}
        </div>
      </div>

      {/* Category quick chips */}
      <div className="mb-6 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => updateParam('category', '')}
          className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
            !category
              ? 'bg-gradient-to-r from-emerald-400 to-cyan-400 text-slate-950 font-bold'
              : 'bg-white/10 text-neutral-300 hover:bg-white/20 hover:text-white'
          }`}
        >
          Tất cả
        </button>
        {MOVIE_CATEGORIES.slice(0, 12).map((cat) => (
          <button
            key={cat.slug}
            type="button"
            onClick={() => updateParam('category', cat.slug)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
              category === cat.slug
                ? 'bg-gradient-to-r from-emerald-400 to-cyan-400 text-slate-950 font-bold'
                : 'bg-white/10 text-neutral-300 hover:bg-white/20 hover:text-white'
            }`}
          >
            {cat.shortLabel || cat.label}
          </button>
        ))}
      </div>

      {error ? (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-5 text-sm text-red-300">
          {error}
        </div>
      ) : loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {Array.from({ length: 12 }).map((_, i) => (
            <div key={i} className="aspect-video animate-pulse rounded-md bg-neutral-800/80" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-cyan-400/15 bg-[#0D1420] py-16 text-center">
          <p className="text-base font-semibold text-neutral-200">
            Không có bộ phim nào khớp bộ lọc này.
          </p>
          <button
            type="button"
            onClick={resetFilters}
            className="mt-4 rounded-full bg-gradient-to-r from-emerald-400 to-cyan-400 px-5 py-2 text-sm font-extrabold text-slate-950 cursor-pointer"
          >
            Xem tất cả phim
          </button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {items.map((movie) => (
              <div key={movie.slug} className="[&>div]:w-full">
                <MovieCard movie={movie} />
              </div>
            ))}
          </div>

          {totalPages > 1 && (
            <div className="mt-10 flex items-center justify-center gap-3">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => updateParam('page', String(page - 1))}
                className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-[#1b1b1b] px-3.5 py-2 text-sm font-medium text-white disabled:opacity-40 hover:bg-white/15 cursor-pointer disabled:cursor-not-allowed"
              >
                <ChevronLeft className="h-4 w-4" />
                <span>Trang trước</span>
              </button>

              <span className="px-3 text-sm font-semibold text-neutral-300">
                Trang {page} / {totalPages}
              </span>

              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => updateParam('page', String(page + 1))}
                className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-[#1b1b1b] px-3.5 py-2 text-sm font-medium text-white disabled:opacity-40 hover:bg-white/15 cursor-pointer disabled:cursor-not-allowed"
              >
                <span>Trang sau</span>
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </>
      )}
    </main>
  );
}
