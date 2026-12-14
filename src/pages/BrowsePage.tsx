import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, RotateCcw, ShieldAlert } from 'lucide-react';
import { BrandLoader } from '../components/BrandLoader';
import { MovieCard } from '../components/MovieCard';
import { useLanguage } from '../context/LanguageContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import {
  fetchMovieList,
  MOVIE_CATEGORIES,
  MOVIE_COUNTRIES,
  MOVIE_LIST_TYPES,
  MOVIE_YEARS,
} from '../services/kkphim';
import type { MovieItem, PaginationInfo } from '../types/movie';

const ADULT_CONFIRMED_KEY = 'xphim_18_confirmed';

const ADULT_COUNTRIES = [
  { slug: '', label: 'Tất cả' },
  { slug: 'au-my', label: 'Âu Mỹ' },
  { slug: 'han-quoc', label: 'Hàn Quốc' },
  { slug: 'nhat-ban', label: 'Nhật Bản' },
  { slug: 'hong-kong', label: 'Hồng Kông' },
  { slug: 'trung-quoc', label: 'Trung Quốc' },
  { slug: 'phap', label: 'Pháp' },
];

function readAdultConfirmed(): boolean {
  try {
    return window.sessionStorage.getItem(ADULT_CONFIRMED_KEY) === '1';
  } catch {
    return false;
  }
}

export function BrowsePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const list = searchParams.get('list') || '';
  const category = searchParams.get('category') || '';
  const country = searchParams.get('country') || '';
  const lang = (searchParams.get('lang') || '') as '' | 'vietsub' | 'thuyet-minh' | 'long-tieng';
  const year = searchParams.get('year') || '';
  const sort = searchParams.get('sort') || 'modified.time:desc';
  const page = Math.max(1, Number(searchParams.get('page') || '1') || 1);

  const [adultConfirmed, setAdultConfirmed] = useState<boolean>(readAdultConfirmed);
  const [items, setItems] = useState<MovieItem[]>([]);
  const [pagination, setPagination] = useState<PaginationInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { t } = useLanguage();
  useDocumentTitle(t.browse.defaultTitle);

  const isAdultCategory = category === 'phim-18';
  const needsAdultGate = isAdultCategory && !adultConfirmed;

  useEffect(() => {
    if (needsAdultGate) {
      setItems([]);
      setPagination(null);
      setLoading(false);
      setError(null);
      return;
    }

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
  }, [list, category, country, lang, year, sort, page, needsAdultGate]);

  const confirmAdultAccess = () => {
    try {
      window.sessionStorage.setItem(ADULT_CONFIRMED_KEY, '1');
    } catch {
      // Ignore sessionStorage errors
    }
    setAdultConfirmed(true);
  };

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
    if (year) parts.push(`${t.browse.yearPrefix} ${year}`);
    return parts.length > 0 ? parts.join(' • ') : t.browse.defaultTitle;
  }, [list, category, country, year, t.browse.yearPrefix, t.browse.defaultTitle]);

  const hasFilters = Boolean(
    list || category || country || lang || year || sort !== 'modified.time:desc'
  );
  const totalPages = pagination?.totalPages ?? 1;

  return (
    <main className="mx-auto min-h-screen max-w-[1600px] px-4 pt-24 pb-24 md:pb-12 sm:px-8 lg:px-12">
      <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white">
            {headingTitle}
          </h1>
          {pagination && (
            <p className="mt-1 text-xs sm:text-sm text-neutral-400">
              {t.browse.foundPrefix}{' '}
              <strong className="text-neutral-200">
                {pagination.totalItems.toLocaleString('vi-VN')}
              </strong>{' '}
              {t.browse.moviesSuffix}
            </p>
          )}
        </div>

        {/* Filters */}
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 sm:gap-2.5">
          <select
            value={list}
            onChange={(e) => updateParam('list', e.target.value)}
            aria-label={t.browse.filterFormat}
            className="w-full sm:w-auto rounded-lg border border-white/15 bg-[#11131A] px-3 py-2 text-xs sm:text-sm text-white outline-none focus:border-white/40 cursor-pointer"
          >
            <option value="">{t.browse.allFormats}</option>
            {MOVIE_LIST_TYPES.map((item) => (
              <option key={item.slug} value={item.slug}>
                {item.label}
              </option>
            ))}
          </select>

          <select
            value={category}
            onChange={(e) => updateParam('category', e.target.value)}
            aria-label={t.browse.filterCat}
            className="w-full sm:w-auto rounded-lg border border-white/15 bg-[#11131A] px-3 py-2 text-xs sm:text-sm text-white outline-none focus:border-white/40 cursor-pointer"
          >
            <option value="">{t.browse.allCategories}</option>
            {MOVIE_CATEGORIES.map((cat) => (
              <option key={cat.slug} value={cat.slug}>
                {cat.label}
              </option>
            ))}
          </select>

          <select
            value={country}
            onChange={(e) => updateParam('country', e.target.value)}
            aria-label={t.browse.filterCountry}
            className="w-full sm:w-auto rounded-lg border border-white/15 bg-[#11131A] px-3 py-2 text-xs sm:text-sm text-white outline-none focus:border-white/40 cursor-pointer"
          >
            <option value="">{t.browse.allCountries}</option>
            {MOVIE_COUNTRIES.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.label}
              </option>
            ))}
          </select>

          <select
            value={lang}
            onChange={(e) => updateParam('lang', e.target.value)}
            aria-label={t.browse.filterLang}
            className="w-full sm:w-auto rounded-lg border border-white/15 bg-[#11131A] px-3 py-2 text-xs sm:text-sm text-white outline-none focus:border-white/40 cursor-pointer"
          >
            <option value="">{t.browse.allLangs}</option>
            <option value="vietsub">{t.browse.vietsub}</option>
            <option value="thuyet-minh">{t.browse.thuyetMinh}</option>
            <option value="long-tieng">{t.browse.longTieng}</option>
          </select>

          <select
            value={year}
            onChange={(e) => updateParam('year', e.target.value)}
            aria-label={t.browse.filterYear}
            className="w-full sm:w-auto rounded-lg border border-white/15 bg-[#11131A] px-3 py-2 text-xs sm:text-sm text-white outline-none focus:border-white/40 cursor-pointer"
          >
            <option value="">{t.browse.allYears}</option>
            {MOVIE_YEARS.map((y) => (
              <option key={y} value={y}>
                {t.browse.yearPrefix} {y}
              </option>
            ))}
          </select>

          <select
            value={sort}
            onChange={(e) => updateParam('sort', e.target.value)}
            aria-label={t.browse.filterSort}
            className="w-full sm:w-auto rounded-lg border border-white/15 bg-[#11131A] px-3 py-2 text-xs sm:text-sm text-white outline-none focus:border-white/40 cursor-pointer"
          >
            <option value="modified.time:desc">{t.browse.sortUpdated}</option>
            <option value="year:desc">{t.browse.sortYearDesc}</option>
            <option value="year:asc">{t.browse.sortYearAsc}</option>
          </select>

          {hasFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-3 py-2 text-xs sm:text-sm font-medium text-neutral-200 hover:bg-white/20 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{t.browse.reset}</span>
            </button>
          )}
        </div>
      </div>

      {/* Category quick chips */}
      <div className="mb-6 flex flex-nowrap overflow-x-auto no-scrollbar sm:flex-wrap gap-2 pb-1">
        <button
          type="button"
          onClick={() => updateParam('category', '')}
          className={`shrink-0 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
            !category
              ? 'bg-white text-black font-bold'
              : 'bg-white/[0.06] text-neutral-300 hover:bg-white/15 hover:text-white'
          }`}
        >
          {t.browse.all}
        </button>
        {MOVIE_CATEGORIES.filter((cat) => cat.slug !== 'phim-18')
          .slice(0, 12)
          .map((cat) => (
            <button
              key={cat.slug}
              type="button"
              onClick={() => updateParam('category', cat.slug)}
              className={`shrink-0 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                category === cat.slug
                  ? 'bg-white text-black font-bold'
                  : 'bg-white/[0.06] text-neutral-300 hover:bg-white/15 hover:text-white'
              }`}
            >
              {cat.shortLabel || cat.label}
            </button>
          ))}
        <button
          type="button"
          onClick={() => updateParam('category', isAdultCategory ? '' : 'phim-18')}
          className={`shrink-0 rounded-lg px-3.5 py-1.5 text-xs font-bold transition cursor-pointer ${
            isAdultCategory
              ? 'bg-rose-500 text-white shadow-lg shadow-rose-500/25'
              : 'border border-rose-500/35 bg-rose-500/10 text-rose-200 hover:bg-rose-500/20 hover:text-white'
          }`}
        >
          {t.browse.adultChip}
        </button>
      </div>

      {isAdultCategory && adultConfirmed && (
        <div className="mb-6 space-y-2.5 rounded-xl border border-rose-500/25 bg-rose-500/[0.06] p-3.5 sm:p-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-rose-200">
              {t.browse.adultCountryLabel}
            </span>
            {ADULT_COUNTRIES.map((c) => {
              const active = country === c.slug;
              return (
                <button
                  key={c.slug || 'all'}
                  type="button"
                  onClick={() => updateParam('country', c.slug)}
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                    active
                      ? 'bg-rose-500 text-white font-bold'
                      : 'bg-white/10 text-neutral-200 hover:bg-white/20 hover:text-white'
                  }`}
                >
                  {c.slug ? c.label : t.browse.all}
                </button>
              );
            })}
          </div>
          <p className="text-[11px] leading-relaxed text-neutral-400">
            {t.browse.adultCatalogNote}
          </p>
        </div>
      )}

      {needsAdultGate ? (
        <div className="mx-auto my-8 max-w-lg rounded-2xl border border-rose-500/30 bg-[#11131A] p-6 sm:p-8 text-center shadow-2xl">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full border border-rose-500/30 bg-rose-500/15 text-rose-300">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h2 className="text-lg sm:text-xl font-extrabold text-white">
            {t.browse.adultGateTitle}
          </h2>
          <p className="mt-2 text-xs sm:text-sm leading-relaxed text-neutral-300">
            {t.browse.adultGateDesc}
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={confirmAdultAccess}
              className="rounded-lg bg-rose-500 px-5 py-2.5 text-xs sm:text-sm font-bold text-white transition hover:bg-rose-400 cursor-pointer"
            >
              {t.browse.adultGateConfirm}
            </button>
            <button
              type="button"
              onClick={() => updateParam('category', '')}
              className="rounded-lg border border-white/15 bg-white/5 px-5 py-2.5 text-xs sm:text-sm font-semibold text-neutral-200 transition hover:bg-white/15 cursor-pointer"
            >
              {t.browse.adultGateCancel}
            </button>
          </div>
        </div>
      ) : error ? (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-5 text-sm text-red-300">
          {error}
        </div>
      ) : items.length > 0 ? (
        <>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4">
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
                disabled={loading || page <= 1}
                onClick={() => updateParam('page', String(page - 1))}
                className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-[#11131A] px-3.5 py-2 text-sm font-medium text-white disabled:opacity-40 hover:bg-white/10 cursor-pointer disabled:cursor-not-allowed"
              >
                <ChevronLeft className="h-4 w-4" />
                <span>{t.browse.prevPage}</span>
              </button>

              <span className="px-3 text-sm font-semibold text-neutral-300">
                {t.browse.pageWord} {page} / {totalPages}
              </span>

              <button
                type="button"
                disabled={loading || page >= totalPages}
                onClick={() => updateParam('page', String(page + 1))}
                className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-[#11131A] px-3.5 py-2 text-sm font-medium text-white disabled:opacity-40 hover:bg-white/10 cursor-pointer disabled:cursor-not-allowed"
              >
                <span>{t.browse.nextPage}</span>
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}

          {loading && <BrandLoader variant="page-overlay" />}
        </>
      ) : loading ? (
        <>
          <div className="min-h-[60vh]" />
          <BrandLoader variant="page-overlay" />
        </>
      ) : (
        <div className="rounded-xl border border-white/10 bg-[#11131A] py-16 text-center">
          <p className="text-base font-semibold text-neutral-200">
            {t.browse.emptyFilter}
          </p>
          <button
            type="button"
            onClick={resetFilters}
            className="mt-4 rounded-lg bg-white px-5 py-2 text-sm font-bold text-black hover:bg-neutral-200 cursor-pointer"
          >
            {t.browse.viewAllMovies}
          </button>
        </div>
      )}
    </main>
  );
}
