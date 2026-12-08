import { useRef } from 'react';
import { ChevronLeft, ChevronRight, Play, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useLanguage } from '../context/LanguageContext';
import { useWatchHistory } from '../hooks/useWatchHistory';
import { formatTime, resolveImageUrl } from '../utils/format';

export function ContinueWatchingRow() {
  const { history, removeProgress, newEpisodeAlerts } = useWatchHistory();
  const { t } = useLanguage();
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
      <div className="mx-auto mb-2.5 flex min-h-[28px] max-w-[1600px] items-baseline justify-between px-4 sm:px-8 lg:px-12">
        <h2 className="text-lg sm:text-xl font-bold tracking-tight text-white">
          {t.rows.continueWatching}
        </h2>
      </div>

      <div className="group/row relative mx-auto max-w-[1600px]">
        <button
          type="button"
          onClick={() => scrollByAmount('left')}
          aria-label={`${t.rows.scrollLeft} ${t.rows.continueWatching}`}
          className="hidden md:flex absolute left-0 top-0 bottom-0 z-30 w-12 items-center justify-center bg-gradient-to-r from-[#090A0F]/90 to-transparent text-white opacity-0 transition-opacity group-hover/row:opacity-100 cursor-pointer"
        >
          <ChevronLeft className="h-7 w-7" />
        </button>

        <div
          ref={scrollerRef}
          className="no-scrollbar flex gap-3 sm:gap-4 overflow-x-auto px-4 sm:px-8 lg:px-12 py-2"
        >
          {history.map((item) => {
            const imgSrc = resolveImageUrl(item.thumb_url || item.poster_url);
            const epAlert = newEpisodeAlerts[item.slug];
            const pct =
              item.duration > 0
                ? Math.min(100, Math.max(4, Math.round((item.currentTime / item.duration) * 100)))
                : 15;

            return (
              <div
                key={item.slug}
                onClick={() => navigate(`/watch/${item.slug}/${item.episodeSlug}`)}
                className="group relative aspect-video w-[210px] sm:w-[265px] md:w-[295px] shrink-0 cursor-pointer overflow-hidden rounded-lg bg-[#11131A] ring-1 ring-white/[0.08] transition-colors duration-200 hover:ring-white/30"
              >
                {imgSrc && (
                  <img
                    src={imgSrc}
                    alt={item.name}
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.06]"
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/30 to-black/15" />

                {epAlert && (
                  <span className="absolute top-2 left-2 z-20 rounded bg-emerald-500 px-2 py-0.5 text-[10px] font-extrabold text-black shadow">
                    {t.rows.newEpisodeBadge} • {epAlert.latestLabel}
                  </span>
                )}

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    removeProgress(item.slug);
                  }}
                  title={t.rows.removeContinue}
                  className="absolute top-2 right-2 z-20 flex h-7 w-7 items-center justify-center rounded-full bg-black/75 text-neutral-300 opacity-0 transition-opacity hover:bg-black hover:text-white group-hover:opacity-100 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>

                <div className="absolute inset-0 flex items-center justify-center opacity-0 transition-opacity group-hover:opacity-100">
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-black shadow-lg">
                    <Play className="h-6 w-6 fill-current ml-0.5" />
                  </div>
                </div>

                <div className="absolute inset-x-0 bottom-2.5 px-3">
                  <p className="truncate text-sm font-bold text-white drop-shadow">
                    {item.name}
                  </p>
                  <p className="mt-0.5 truncate text-[11px] font-medium text-neutral-300">
                    {t.rows.watchingPrefix} {item.episodeName}
                    {item.currentTime > 10 ? ` • ${formatTime(item.currentTime)}` : ''}
                  </p>
                </div>

                <div className="absolute inset-x-0 bottom-0 h-1 bg-white/20">
                  <div
                    className="h-full bg-gradient-to-r from-emerald-400 to-sky-400"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => scrollByAmount('right')}
          aria-label={`${t.rows.scrollRight} ${t.rows.continueWatching}`}
          className="hidden md:flex absolute right-0 top-0 bottom-0 z-30 w-12 items-center justify-center bg-gradient-to-l from-[#090A0F]/90 to-transparent text-white opacity-0 transition-opacity group-hover/row:opacity-100 cursor-pointer"
        >
          <ChevronRight className="h-7 w-7" />
        </button>
      </div>
    </section>
  );
}
