import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CalendarDays, ChevronLeft, ChevronRight, Clock } from 'lucide-react';
import { BrandLoader } from '../components/BrandLoader';
import { MovieCard } from '../components/MovieCard';
import { useLanguage } from '../context/LanguageContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { fetchMovieList, MOVIE_YEARS } from '../services/kkphim';
import type { MovieItem, PaginationInfo } from '../types/movie';

type LatestFilter = 'all' | 'phim-bo' | 'phim-le' | 'hoat-hinh' | 'phim-thuyet-minh';

function getDayDiffFromToday(iso?: string): number {
  if (!iso) return 999;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return 999;

  const now = new Date();
  const todayLocal = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const itemLocal = new Date(
    parsed.getFullYear(),
    parsed.getMonth(),
    parsed.getDate()
  ).getTime();

  return Math.max(0, Math.round((todayLocal - itemLocal) / (24 * 60 * 60 * 1000)));
}

function formatViDate(iso?: string): string {
  if (!iso) return 'Mới cập nhật';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Mới cập nhật';
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${day}/${month}/${year}`;
}

export function LatestPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const filter = (searchParams.get('tab') || 'all') as LatestFilter;
  const year = searchParams.get('year') || '';
  const page = Math.max(1, Number(searchParams.get('page') || '1') || 1);

  const [items, setItems] = useState<MovieItem[]>([]);
  const [pagination, setPagination] = useState<PaginationInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { t } = useLanguage();
  useDocumentTitle(t.latest.title);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    fetchMovieList({
      page,
      limit: 24,
      list: filter === 'all' ? undefined : filter,
      year: year || undefined,
      sort_field: 'modified.time',
      sort_type: 'desc',
    })
      .then((res) => {
        if (!cancelled) {
          setItems(res.items);
          setPagination(res.pagination);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Lỗi tải danh sách mới cập nhật');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [page, filter, year]);

  const setFilter = (nextFilter: LatestFilter) => {
    const next = new URLSearchParams();
    if (nextFilter !== 'all') next.set('tab', nextFilter);
    if (year) next.set('year', year);
    setSearchParams(next);
  };

  const setYearFilter = (nextYear: string) => {
    const next = new URLSearchParams();
    if (filter !== 'all') next.set('tab', filter);
    if (nextYear) next.set('year', nextYear);
    setSearchParams(next);
  };

  const setPage = (nextPage: number) => {
    const next = new URLSearchParams(searchParams);
    if (nextPage > 1) next.set('page', String(nextPage));
    else next.delete('page');
    setSearchParams(next);
  };

  const grouped = useMemo(() => {
    const todayList: MovieItem[] = [];
    const weekList: MovieItem[] = [];
    const olderList: MovieItem[] = [];

    for (const item of items) {
      const diff = getDayDiffFromToday(item.modified?.time);
      if (diff === 0) todayList.push(item);
      else if (diff <= 7) weekList.push(item);
      else olderList.push(item);
    }

    return [
      { key: 'today', title: t.latest.today, movies: todayList },
      { key: 'week', title: t.latest.past7Days, movies: weekList },
      { key: 'older', title: t.latest.earlier, movies: olderList },
    ].filter((g) => g.movies.length > 0);
  }, [items, t.latest.today, t.latest.past7Days, t.latest.earlier]);

  const totalPages = pagination?.totalPages ?? 1;

  const renderCardWithDate = (movie: MovieItem) => (
    <div key={movie.slug} className="space-y-1.5 [&>div]:w-full">
      <MovieCard movie={movie} />
      <div className="flex items-center justify-between px-1 text-[11px] text-neutral-400">
        <span className="inline-flex items-center gap-1">
          <Clock className="h-3 w-3 text-neutral-400" />
          <span>{formatViDate(movie.modified?.time)}</span>
        </span>
        {movie.episode_current && (
          <span className="font-semibold text-neutral-300">{movie.episode_current}</span>
        )}
      </div>
    </div>
  );

  return (
    <main className="mx-auto min-h-screen max-w-[1600px] px-4 pt-24 pb-24 md:pb-12 sm:px-8 lg:px-12">
      <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white">
            {t.latest.title}
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-neutral-400">
            {t.latest.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-1 min-w-0 flex-nowrap overflow-x-auto no-scrollbar sm:flex-none sm:flex-wrap items-center gap-2 pb-1 sm:pb-0">
            {(
              [
                { id: 'all', label: t.latest.allLatest },
                { id: 'phim-bo', label: t.latest.latestSeries },
                { id: 'phim-le', label: t.latest.latestMovies },
                { id: 'hoat-hinh', label: t.latest.latestAnime },
                { id: 'phim-thuyet-minh', label: t.latest.latestDubbed },
              ] as const
            ).map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setFilter(pill.id)}
                className={`shrink-0 rounded-lg px-3.5 py-1.5 text-xs sm:text-sm font-semibold transition cursor-pointer ${
                  filter === pill.id
                    ? 'bg-white text-black font-bold shadow'
                    : 'bg-white/[0.06] text-neutral-300 hover:bg-white/15 hover:text-white'
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>

          <select
            value={year}
            onChange={(e) => setYearFilter(e.target.value)}
            aria-label={t.browse.filterYear}
            className="shrink-0 rounded-lg border border-white/15 bg-[#11131A] px-3 py-1.5 text-xs sm:text-sm text-white outline-none focus:border-white/40 cursor-pointer"
          >
            <option value="">{t.browse.allYears}</option>
            {MOVIE_YEARS.map((y) => (
              <option key={y} value={y}>
                {t.browse.yearPrefix} {y}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error ? (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-5 text-sm text-red-300">
          {error}
        </div>
      ) : grouped.length > 0 ? (
        <>
          <div className="space-y-8">
            {grouped.map((section) => (
              <section key={section.key}>
                <h2 className="mb-3 flex items-center gap-2 text-lg font-bold text-white">
                  <CalendarDays className="h-4 w-4 text-neutral-300" />
                  <span>{section.title}</span>
                  <span className="text-xs font-medium text-neutral-400">
                    ({section.movies.length})
                  </span>
                </h2>
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4">
                  {section.movies.map(renderCardWithDate)}
                </div>
              </section>
            ))}
          </div>
          {loading && <BrandLoader variant="page-overlay" />}
        </>
      ) : loading ? (
        <>
          <div className="min-h-[60vh]" />
          <BrandLoader variant="page-overlay" />
        </>
      ) : (
        <div className="rounded-xl border border-white/10 bg-[#11131A] py-16 text-center">
          <p className="text-base font-semibold text-neutral-200">{t.latest.noData}</p>
        </div>
      )}

      {totalPages > 1 && grouped.length > 0 && (
        <div className="mt-10 flex items-center justify-center gap-3">
          <button
            type="button"
            disabled={loading || page <= 1}
            onClick={() => setPage(page - 1)}
            className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-[#11131A] px-3.5 py-2 text-sm font-medium text-white disabled:opacity-40 hover:bg-white/10 cursor-pointer disabled:cursor-not-allowed"
          >
            <ChevronLeft className="h-4 w-4" />
            <span>{t.latest.prevPage}</span>
          </button>

          <span className="px-3 text-sm font-semibold text-neutral-300">
            {t.latest.pageWord} {page} / {totalPages}
          </span>

          <button
            type="button"
            disabled={loading || page >= totalPages}
            onClick={() => setPage(page + 1)}
            className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-[#11131A] px-3.5 py-2 text-sm font-medium text-white disabled:opacity-40 hover:bg-white/10 cursor-pointer disabled:cursor-not-allowed"
          >
            <span>{t.latest.nextPage}</span>
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      )}
    </main>
  );
}
