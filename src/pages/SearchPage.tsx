import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search } from 'lucide-react';
import { MovieCard } from '../components/MovieCard';
import { searchDonghua } from '../services/kkphim';
import type { MovieItem } from '../types/movie';

const SUGGESTED_KEYWORDS = [
  'Nhất Trảm Thương Khung',
  'Phàm Nhân Tu Tiên',
  'Tiên Nghịch',
  'Thôn Phệ Tinh Không',
  'Đấu Phá',
  'Mục Thần Ký',
  'Thế Giới Hoàn Mỹ',
];

export function SearchPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialQ = searchParams.get('q') || '';
  const [input, setInput] = useState(initialQ);
  const [items, setItems] = useState<MovieItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setInput(initialQ);
  }, [initialQ]);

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
      searchDonghua(trimmed)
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
    }, 260);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [initialQ]);

  const applyKeyword = (kw: string) => {
    setInput(kw);
    setSearchParams(kw.trim() ? { q: kw.trim() } : {});
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    applyKeyword(input);
  };

  return (
    <main className="mx-auto min-h-screen max-w-[1600px] px-4 pt-24 pb-12 sm:px-8 lg:px-12">
      <div className="mb-8 max-w-2xl">
        <h1 className="text-2xl sm:text-3xl font-extrabold text-white">
          Tìm kiếm Hoạt Hình Trung Quốc
        </h1>
        <form onSubmit={handleSubmit} className="mt-4 flex gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-neutral-400" />
            <input
              type="text"
              value={input}
              onChange={(e) => applyKeyword(e.target.value)}
              placeholder="Nhập tên phim (ví dụ: Phàm Nhân Tu Tiên, Tiên Nghịch...)"
              className="w-full rounded-md border border-white/20 bg-[#1b1b1b] py-3 pl-11 pr-4 text-sm sm:text-base text-white placeholder-neutral-500 outline-none focus:border-[#E50914]"
            />
          </div>
        </form>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-xs text-neutral-500">Gợi ý:</span>
          {SUGGESTED_KEYWORDS.map((kw) => (
            <button
              key={kw}
              type="button"
              onClick={() => applyKeyword(kw)}
              className="rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-medium text-neutral-300 hover:bg-white/15 hover:text-white cursor-pointer"
            >
              {kw}
            </button>
          ))}
        </div>
      </div>

      {!initialQ.trim() ? (
        <div className="rounded-xl border border-white/10 bg-[#181818] py-14 text-center text-sm text-neutral-400">
          Nhập từ khóa hoặc chọn gợi ý phía trên để tìm bộ Donghua bạn muốn xem.
        </div>
      ) : error ? (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300">
          {error}
        </div>
      ) : loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="aspect-video animate-pulse rounded-md bg-neutral-800/80" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-white/10 bg-[#181818] py-14 text-center">
          <p className="text-base font-semibold text-neutral-200">
            Không tìm thấy hoạt hình Trung Quốc nào cho "{initialQ}".
          </p>
          <p className="mt-1 text-xs text-neutral-400">
            Thử từ khóa ngắn hơn hoặc bỏ dấu tiếng Việt.
          </p>
        </div>
      ) : (
        <>
          <p className="mb-4 text-sm text-neutral-400">
            Tìm thấy <strong className="text-white">{items.length}</strong> hoạt hình Trung Quốc cho{' '}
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
