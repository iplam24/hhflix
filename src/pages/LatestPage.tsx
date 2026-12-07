import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CalendarDays, ChevronLeft, ChevronRight, Clock, Sparkles } from 'lucide-react';
import { MovieCard } from '../components/MovieCard';
import { fetchDonghuaList } from '../services/kkphim';
import type { MovieItem, PaginationInfo } from '../types/movie';

type DateFilter = 'all' | 'today' | 'week' | 'dub';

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
  const filter = (searchParams.get('range') || 'all') as DateFilter;
  const page = Math.max(1, Number(searchParams.get('page') || '1') || 1);

  const [items, setItems] = useState<MovieItem[]>([]);
  const [pagination, setPagination] = useState<PaginationInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    fetchDonghuaList({
      page,
      limit: 24,
      sort_field: 'modified.time',
      sort_type: 'desc',
      sort_lang: filter === 'dub' ? 'thuyet-minh' : undefined,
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
  }, [page, filter]);

  const setFilter = (nextFilter: DateFilter) => {
    const next = new URLSearchParams();
    if (nextFilter !== 'all') next.set('range', nextFilter);
    setSearchParams(next);
  };

  const setPage = (nextPage: number) => {
    const next = new URLSearchParams(searchParams);
    if (nextPage > 1) next.set('page', String(nextPage));
    else next.delete('page');
    setSearchParams(next);
  };

  const filteredItems = useMemo(() => {
    if (filter === 'today') {
      return items.filter((it) => getDayDiffFromToday(it.modified?.time) === 0);
    }
    if (filter === 'week') {
      return items.filter((it) => getDayDiffFromToday(it.modified?.time) <= 7);
    }
    return items;
  }, [items, filter]);

  const grouped = useMemo(() => {
    if (filter !== 'all') return null;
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
      { key: 'today', title: 'Cập nhật hôm nay', movies: todayList },
      { key: 'week', title: 'Trong 7 ngày qua', movies: weekList },
      { key: 'older', title: 'Trước đó', movies: olderList },
    ].filter((g) => g.movies.length > 0);
  }, [items, filter]);

  const totalPages = pagination?.totalPages ?? 1;

  const renderCardWithDate = (movie: MovieItem) => (
    <div key={movie.slug} className="space-y-1.5 [&>div]:w-full">
      <MovieCard movie={movie} />
      <div className="flex items-center justify-between px-1 text-[11px] text-neutral-400">
        <span className="inline-flex items-center gap-1">
          <Clock className="h-3 w-3 text-[#E50914]" />
          <span>{formatViDate(movie.modified?.time)}</span>
        </span>
        {movie.episode_current && (
          <span className="font-semibold text-neutral-300">{movie.episode_current}</span>
        )}
      </div>
    </div>
  );

  return (
    <main className="mx-auto min-h-screen max-w-[1600px] px-4 pt-24 pb-12 sm:px-8 lg:px-12">
      <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-[#E50914]">
            <Sparkles className="h-3.5 w-3.5" />
            <span>Lịch phát sóng &amp; tập mới</span>
          </p>
          <h1 className="mt-1 text-2xl sm:text-3xl font-extrabold text-white">
            Hoạt Hình Trung Quốc Mới Cập Nhật
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-neutral-400">
            Sắp xếp theo thời gian cập nhật tập mới nhất, ưu tiên luồng phát không quảng cáo.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'all', label: 'Tất cả mới nhất' },
              { id: 'today', label: 'Hôm nay' },
              { id: 'week', label: '7 ngày qua' },
              { id: 'dub', label: 'Thuyết Minh mới' },
            ] as const
          ).map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => setFilter(pill.id)}
              className={`rounded-full px-3.5 py-1.5 text-xs sm:text-sm font-semibold transition cursor-pointer ${
                filter === pill.id
                  ? 'bg-[#E50914] text-white shadow'
                  : 'bg-white/10 text-neutral-300 hover:bg-white/20 hover:text-white'
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>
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
      ) : grouped ? (
        <div className="space-y-8">
          {grouped.map((section) => (
            <section key={section.key}>
              <h2 className="mb-3 flex items-center gap-2 text-lg font-bold text-white">
                <CalendarDays className="h-4 w-4 text-[#E50914]" />
                <span>{section.title}</span>
                <span className="text-xs font-medium text-neutral-400">
                  ({section.movies.length})
                </span>
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                {section.movies.map(renderCardWithDate)}
              </div>
            </section>
          ))}
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="rounded-xl border border-white/10 bg-[#181818] py-16 text-center">
          <p className="text-base font-semibold text-neutral-200">
            Trang này chưa có phim khớp khoảng thời gian đã chọn.
          </p>
          <button
            type="button"
            onClick={() => setFilter('all')}
            className="mt-4 rounded-md bg-[#E50914] px-4 py-2 text-sm font-bold text-white hover:bg-[#c80812] cursor-pointer"
          >
            Xem tất cả mới nhất
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {filteredItems.map(renderCardWithDate)}
        </div>
      )}

      {!loading && totalPages > 1 && (
        <div className="mt-10 flex items-center justify-center gap-3">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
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
            onClick={() => setPage(page + 1)}
            className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-[#1b1b1b] px-3.5 py-2 text-sm font-medium text-white disabled:opacity-40 hover:bg-white/15 cursor-pointer disabled:cursor-not-allowed"
          >
            <span>Trang sau</span>
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      )}
    </main>
  );
}
