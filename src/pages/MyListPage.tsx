import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Play, Trash2, X } from 'lucide-react';
import { MovieCard } from '../components/MovieCard';
import { useMyList } from '../hooks/useMyList';
import { useWatchHistory } from '../hooks/useWatchHistory';
import { formatTime, resolveImageUrl } from '../utils/format';

export function MyListPage() {
  const [tab, setTab] = useState<'list' | 'history'>('list');
  const { myList, removeFromMyList } = useMyList();
  const { history, removeProgress, clearHistory } = useWatchHistory();
  const navigate = useNavigate();

  return (
    <main className="mx-auto min-h-screen max-w-[1600px] px-4 pt-24 pb-12 sm:px-8 lg:px-12">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white">
            Thư viện cá nhân
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-neutral-400">
            Lưu trữ trên trình duyệt (localStorage) — không cần đăng nhập.
          </p>
        </div>

        <div className="flex items-center gap-2 rounded-full bg-[#0D1420] p-1 border border-cyan-400/20">
          <button
            type="button"
            onClick={() => setTab('list')}
            className={`rounded-full px-4 py-1.5 text-xs sm:text-sm font-semibold transition cursor-pointer ${
              tab === 'list' ? 'bg-gradient-to-r from-emerald-400 to-cyan-400 text-slate-950 font-bold' : 'text-neutral-300 hover:text-white'
            }`}
          >
            Danh sách của tôi ({myList.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('history')}
            className={`rounded-full px-4 py-1.5 text-xs sm:text-sm font-semibold transition cursor-pointer ${
              tab === 'history' ? 'bg-gradient-to-r from-emerald-400 to-cyan-400 text-slate-950 font-bold' : 'text-neutral-300 hover:text-white'
            }`}
          >
            Lịch sử xem ({history.length})
          </button>
        </div>
      </div>

      {tab === 'list' ? (
        myList.length === 0 ? (
          <div className="rounded-2xl border border-cyan-400/15 bg-[#0D1420] py-16 text-center">
            <p className="text-base font-semibold text-neutral-200">
              Danh sách của bạn đang trống.
            </p>
            <p className="mt-1 text-xs text-neutral-400">
              Bấm nút "+" trên bất kỳ bộ phim nào để lưu lại xem sau.
            </p>
            <Link
              to="/browse"
              className="mt-4 inline-block rounded-full bg-gradient-to-r from-emerald-400 to-cyan-400 px-5 py-2 text-sm font-extrabold text-slate-950"
            >
              Khám phá kho phim
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {myList.map((item) => (
              <div key={item.slug} className="relative group/saved [&>div]:w-full">
                <MovieCard
                  movie={{
                    _id: item.slug,
                    slug: item.slug,
                    name: item.name,
                    origin_name: item.origin_name,
                    type: 'movie',
                    thumb_url: item.thumb_url,
                    poster_url: item.poster_url,
                    year: item.year,
                    quality: item.quality,
                    episode_current: item.episode_current,
                    lang: item.lang,
                  }}
                />
                <button
                  type="button"
                  onClick={() => removeFromMyList(item.slug)}
                  title="Xóa khỏi danh sách"
                  className="absolute top-2 left-2 z-30 flex h-7 w-7 items-center justify-center rounded-full bg-[#070B12]/80 text-neutral-300 opacity-0 transition-opacity hover:bg-cyan-500 hover:text-slate-950 group-hover/saved:opacity-100 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )
      ) : history.length === 0 ? (
        <div className="rounded-2xl border border-cyan-400/15 bg-[#0D1420] py-16 text-center">
          <p className="text-base font-semibold text-neutral-200">
            Chưa có lịch sử xem phim.
          </p>
          <Link
            to="/"
            className="mt-4 inline-block rounded-full bg-gradient-to-r from-emerald-400 to-cyan-400 px-5 py-2 text-sm font-extrabold text-slate-950"
          >
            Xem phim ngay
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={clearHistory}
              className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-neutral-300 hover:bg-red-500/20 hover:text-red-300 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Xóa toàn bộ lịch sử</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {history.map((item) => {
              const imgSrc = resolveImageUrl(item.thumb_url || item.poster_url);
              const pct =
                item.duration > 0
                  ? Math.min(100, Math.max(4, Math.round((item.currentTime / item.duration) * 100)))
                  : 15;
              return (
                <div
                  key={item.slug}
                  onClick={() => navigate(`/watch/${item.slug}/${item.episodeSlug}`)}
                  className="vx-card group relative aspect-video cursor-pointer overflow-hidden rounded-xl bg-[#0D1420] ring-1 ring-cyan-400/15"
                >
                  {imgSrc && (
                    <img src={imgSrc} alt={item.name} className="h-full w-full object-cover" />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/30 to-black/15" />

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      removeProgress(item.slug);
                    }}
                    title="Xóa khỏi lịch sử"
                    className="absolute top-2 right-2 z-20 flex h-7 w-7 items-center justify-center rounded-full bg-[#070B12]/80 text-neutral-300 hover:bg-cyan-500 hover:text-slate-950 cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>

                  <div className="absolute inset-0 flex items-center justify-center opacity-0 transition-opacity group-hover:opacity-100">
                    <div className="flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-r from-emerald-400 to-cyan-400 text-slate-950 shadow-lg">
                      <Play className="h-6 w-6 fill-current ml-0.5" />
                    </div>
                  </div>

                  <div className="absolute inset-x-0 bottom-2.5 px-3">
                    <p className="truncate text-sm font-bold text-white">{item.name}</p>
                    <p className="truncate text-[11px] text-neutral-300">
                      {item.episodeName}
                      {item.currentTime > 10 ? ` • ${formatTime(item.currentTime)}` : ''}
                    </p>
                  </div>

                  <div className="absolute inset-x-0 bottom-0 h-1 bg-white/20">
                    <div
                      className="h-full bg-gradient-to-r from-emerald-400 via-cyan-400 to-blue-500"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </main>
  );
}
