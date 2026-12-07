import { useRef } from 'react';
import { ChevronLeft, ChevronRight, Play, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useWatchHistory } from '../hooks/useWatchHistory';
import { formatTime, resolveImageUrl } from '../utils/format';

export function ContinueWatchingRow() {
  const { history, removeProgress } = useWatchHistory();
  const navigate = useNavigate();
  const scrollerRef = useRef<HTMLDivElement>(null);

  if (history.length === 0) {
    return null;
  }

  const scrollByAmount = (direction: 'left' | 'right') => {
    const el = scrollerRef.current;
    if (!el) return;
    const distance = Math.max(320, el.clientWidth * 0.78);
    el.scrollBy({
      left: direction === 'left' ? -distance : distance,
      behavior: 'smooth',
    });
  };

  return (
    <section className="relative py-3 sm:py-4">
      <div className="mx-auto mb-2.5 flex max-w-[1600px] items-baseline justify-between px-4 sm:px-8 lg:px-12">
        <h2 className="text-lg sm:text-xl font-bold tracking-tight text-white">
          Tiếp tục xem
        </h2>
      </div>

      <div className="group/row relative mx-auto max-w-[1600px]">
        <button
          type="button"
          onClick={() => scrollByAmount('left')}
          aria-label="Cuộn trái Tiếp tục xem"
          className="hidden md:flex absolute left-0 top-0 bottom-0 z-30 w-12 items-center justify-center bg-gradient-to-r from-[#141414]/90 to-transparent text-white opacity-0 transition-opacity group-hover/row:opacity-100 cursor-pointer"
        >
          <ChevronLeft className="h-8 w-8" />
        </button>

        <div
          ref={scrollerRef}
          className="no-scrollbar flex gap-3 sm:gap-4 overflow-x-auto px-4 sm:px-8 lg:px-12 py-2 scroll-smooth"
        >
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
                className="group relative aspect-video w-[235px] sm:w-[270px] md:w-[295px] shrink-0 cursor-pointer overflow-hidden rounded-md bg-neutral-900 ring-1 ring-white/10 transition-all duration-300 hover:z-20 hover:scale-[1.04] hover:ring-white/45"
              >
                {imgSrc && (
                  <img
                    src={imgSrc}
                    alt={item.name}
                    loading="lazy"
                    className="h-full w-full object-cover"
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/30 to-black/15" />

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    removeProgress(item.slug);
                  }}
                  title="Xóa khỏi Tiếp tục xem"
                  className="absolute top-2 right-2 z-20 flex h-7 w-7 items-center justify-center rounded-full bg-black/75 text-neutral-300 opacity-0 transition-opacity hover:bg-black hover:text-white group-hover:opacity-100 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>

                <div className="absolute inset-0 flex items-center justify-center opacity-0 transition-opacity group-hover:opacity-100">
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-white/90 text-black shadow-lg">
                    <Play className="h-6 w-6 fill-current ml-0.5" />
                  </div>
                </div>

                <div className="absolute inset-x-0 bottom-2.5 px-3">
                  <p className="truncate text-sm font-bold text-white drop-shadow">
                    {item.name}
                  </p>
                  <p className="mt-0.5 truncate text-[11px] font-medium text-neutral-300">
                    Đang xem: {item.episodeName}
                    {item.currentTime > 10 ? ` • ${formatTime(item.currentTime)}` : ''}
                  </p>
                </div>

                <div className="absolute inset-x-0 bottom-0 h-1 bg-white/25">
                  <div className="h-full bg-[#E50914]" style={{ width: `${pct}%` }} />
                </div>
              </div>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => scrollByAmount('right')}
          aria-label="Cuộn phải Tiếp tục xem"
          className="hidden md:flex absolute right-0 top-0 bottom-0 z-30 w-12 items-center justify-center bg-gradient-to-l from-[#141414]/90 to-transparent text-white opacity-0 transition-opacity group-hover/row:opacity-100 cursor-pointer"
        >
          <ChevronRight className="h-8 w-8" />
        </button>
      </div>
    </section>
  );
}
