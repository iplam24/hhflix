import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Clock, Search, Sparkles, X } from 'lucide-react';
import { MovieCard } from '../components/MovieCard';
import { fetchMovieList, searchMovies } from '../services/kkphim';
import type { MovieItem } from '../types/movie';
import {
  addRecentSearch,
  clearRecentSearches,
  getRecentSearches,
  removeRecentSearch,
  TRENDING_KEYWORDS,
} from '../utils/recentSearches';

export function SearchPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialQ = searchParams.get('q') || '';
  const [input, setInput] = useState(initialQ);
  const [items, setItems] = useState<MovieItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recent, setRecent] = useState<string[]>(() => getRecentSearches());
  const [recommended, setRecommended] = useState<MovieItem[]>([]);
  const [loadingRecs, setLoadingRecs] = useState(true);

  useEffect(() => {
    setInput(initialQ);
  }, [initialQ]);

  useEffect(() => {
    let cancelled = false;
    setLoadingRecs(true);
    fetchMovieList({ page: 1, limit: 12 })
      .then((res) => {
        if (!cancelled) {
          setRecommended((res.items ?? []).slice(0, 8));
        }
      })
      .catch(() => {
        if (!cancelled) setRecommended([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingRecs(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const trimmed = initialQ.trim();
    if (!trimmed) {
      setItems([]);
      setLoading(false);
      setError(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    const timer = window.setTimeout(() => {
      searchMovies(trimmed)
        .then((res) => {
          if (!cancelled) setItems(res.items);
        })
        .catch((err) => {
          if (!cancelled) {
            setError(err instanceof Error ? err.message : 'Lỗi tìm kiếm');
          }
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 240);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [initialQ]);

  const applyKeyword = (kw: string, saveToRecent = false) => {
    setInput(kw);
    const trimmed = kw.trim();
    setSearchParams(trimmed ? { q: trimmed } : {});
    if (saveToRecent && trimmed) {
      setRecent(addRecentSearch(trimmed));
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    applyKeyword(input, true);
  };

  return (
    <main className="mx-auto min-h-screen max-w-[1600px] px-4 pt-24 pb-12 sm:px-8 lg:px-12">
      <div className="mb-8 max-w-3xl">
        <h1 className="text-2xl sm:text-3xl font-extrabold text-white">
          Tìm kiếm phim
        </h1>
        <form onSubmit={handleSubmit} className="mt-4 flex gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-neutral-400" />
            <input
              type="text"
              value={input}
              onChange={(e) => applyKeyword(e.target.value)}
              placeholder="Nhập tên phim bộ, phim lẻ, hoạt hình..."
              className="w-full rounded-xl border border-cyan-400/20 bg-[#0D1420] py-3 pl-11 pr-10 text-sm sm:text-base text-white placeholder-neutral-500 outline-none focus:border-cyan-400"
            />
            {input && (
              <button
                type="button"
                onClick={() => applyKeyword('')}
                aria-label="Xóa từ khóa"
                className="absolute right-3 top-1/2 -translate-y-1/2 rounded p-1 text-neutral-400 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </form>

        {recent.length > 0 && (
          <div className="mt-3.5 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 text-xs font-medium text-neutral-400">
              <Clock className="h-3.5 w-3.5" />
              Gần đây:
            </span>
            {recent.map((term) => (
              <div
                key={term}
                className="inline-flex items-center rounded-full border border-white/15 bg-white/5 text-xs text-neutral-200 hover:bg-white/15"
              >
                <button
                  type="button"
                  onClick={() => applyKeyword(term, true)}
                  className="py-1 pl-3 pr-1.5 font-medium cursor-pointer"
                >
                  {term}
                </button>
                <button
                  type="button"
                  onClick={() => setRecent(removeRecentSearch(term))}
                  aria-label={`Xóa "${term}"`}
                  className="py-1 pr-2.5 text-neutral-400 hover:text-white cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={() => setRecent(clearRecentSearches())}
              className="text-xs text-neutral-500 hover:text-white cursor-pointer"
            >
              Xóa hết
            </button>
          </div>
        )}

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 text-xs text-neutral-500">
            <Sparkles className="h-3.5 w-3.5 text-cyan-400" />
            Gợi ý:
          </span>
          {TRENDING_KEYWORDS.map((kw) => (
            <button
              key={kw}
              type="button"
              onClick={() => applyKeyword(kw, true)}
              className="rounded-full border border-cyan-400/20 bg-white/5 px-3 py-1 text-xs font-medium text-neutral-300 transition-colors hover:border-emerald-400/60 hover:bg-emerald-500/15 hover:text-white cursor-pointer"
            >
              {kw}
            </button>
          ))}
        </div>
      </div>

      {!initialQ.trim() ? (
        <section className="space-y-4">
          <h2 className="text-lg sm:text-xl font-bold text-white">Đề xuất xem ngay</h2>
          {loadingRecs ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="aspect-video rounded-md skeleton-shimmer" />
              ))}
            </div>
          ) : recommended.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {recommended.map((movie) => (
                <div key={movie.slug} className="[&>div]:w-full">
                  <MovieCard movie={movie} />
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-xl border border-cyan-400/15 bg-[#0D1420] py-14 text-center text-sm text-neutral-400">
              Nhập từ khóa hoặc chọn gợi ý phía trên để tìm bộ phim bạn muốn xem.
            </div>
          )}
        </section>
      ) : error ? (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300">
          {error}
        </div>
      ) : loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="aspect-video rounded-md skeleton-shimmer" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-cyan-400/15 bg-[#0D1420] py-14 text-center">
          <p className="text-base font-semibold text-neutral-200">
            Không tìm thấy phim nào cho "{initialQ}".
          </p>
          <p className="mt-1 text-xs text-neutral-400">
            Thử từ khóa ngắn hơn hoặc bỏ dấu tiếng Việt.
          </p>
        </div>
      ) : (
        <>
          <p className="mb-4 text-sm text-neutral-400">
            Tìm thấy <strong className="text-white">{items.length}</strong> kết quả cho{' '}
            <span className="text-white">"{initialQ}"</span>
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {items.map((movie) => (
              <div key={movie.slug} className="[&>div]:w-full">
                <MovieCard movie={movie} />
              </div>
            ))}
          </div>
        </>
      )}
    </main>
  );
}
