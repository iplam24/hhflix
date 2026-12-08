import { memo, useState } from 'react';
import { Check, Info, Play, Plus } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import type { MovieItem } from '../types/movie';
import { getBackdropUrl, getPosterUrl } from '../utils/format';
import { useMyList } from '../hooks/useMyList';
import { useMovieModal } from '../context/ModalContext';
import { useHoverPreview } from '../context/HoverPreviewContext';
import { useLanguage } from '../context/LanguageContext';

interface MovieCardProps {
  movie: MovieItem;
  variant?: 'landscape' | 'top10';
  rank?: number;
}

export const MovieCard = memo(function MovieCard({
  movie,
  variant = 'landscape',
  rank,
}: MovieCardProps) {
  const navigate = useNavigate();
  const { isInMyList, toggleMyList } = useMyList();
  const { openMovieModal } = useMovieModal();
  const { schedulePreview, cancelScheduledPreview, closePreview } = useHoverPreview();
  const { t } = useLanguage();
  const [popKey, setPopKey] = useState(0);
  const saved = isInMyList(movie.slug);

  const handleWatch = (e: React.MouseEvent) => {
    e.stopPropagation();
    closePreview(true);
    navigate(`/watch/${movie.slug}`);
  };

  const handleToggleList = (e: React.MouseEvent) => {
    e.stopPropagation();
    toggleMyList(movie);
    setPopKey((k) => k + 1);
  };

  const handleOpenInfo = (e: React.MouseEvent) => {
    e.stopPropagation();
    closePreview(true);
    openMovieModal(movie);
  };

  if (variant === 'top10') {
    const posterSrc = getPosterUrl(movie);
    return (
      <div
        onClick={() => openMovieModal(movie)}
        className="group relative flex shrink-0 cursor-pointer items-end select-none w-[158px] sm:w-[215px] md:w-[245px]"
      >
        <span
          className={`xp-rank z-10 -mr-4 sm:-mr-6 pb-1 text-[88px] sm:text-[128px] md:text-[148px] ${
            rank && rank >= 10 ? 'tracking-tighter -mr-6 sm:-mr-8' : ''
          }`}
        >
          {rank}
        </span>

        <div className="relative z-20 aspect-[2/3] w-[108px] sm:w-[144px] md:w-[162px] overflow-hidden rounded-lg bg-[#11131A] ring-1 ring-white/[0.08] transition-colors duration-200 group-hover:ring-white/30">
          {posterSrc ? (
            <img
              src={posterSrc}
              alt={movie.name}
              loading="lazy"
              decoding="async"
              className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.06]"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-[#12151E] p-2 text-center text-xs text-neutral-400">
              {movie.name}
            </div>
          )}

          <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/25 to-transparent" />

          {movie.quality && (
            <span className="absolute top-2 right-2 rounded border border-white/15 bg-black/65 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-white/95 backdrop-blur-xs">
              {movie.quality}
            </span>
          )}

          <div className="absolute inset-x-0 bottom-0 p-2.5">
            <p className="line-clamp-2 text-xs sm:text-sm font-bold leading-snug text-white drop-shadow">
              {movie.name}
            </p>
            {movie.episode_current && (
              <p className="mt-0.5 text-[11px] font-medium text-neutral-300">
                {movie.episode_current}
              </p>
            )}
          </div>
        </div>
      </div>
    );
  }

  const backdropSrc = getBackdropUrl(movie);
  const posterFallback = getPosterUrl(movie);

  return (
    <div
      onClick={() => {
        closePreview(true);
        openMovieModal(movie);
      }}
      onMouseEnter={(e) => schedulePreview(movie, e.currentTarget)}
      onMouseLeave={cancelScheduledPreview}
      className="group relative aspect-video w-[196px] sm:w-[260px] md:w-[290px] shrink-0 cursor-pointer overflow-hidden rounded-lg bg-[#11131A] ring-1 ring-white/[0.08] transition-colors duration-200 hover:ring-white/30"
    >
      {backdropSrc ? (
        <img
          src={backdropSrc}
          alt={movie.name}
          loading="lazy"
          decoding="async"
          onError={(e) => {
            const img = e.currentTarget;
            if (posterFallback && img.src !== posterFallback) {
              img.src = posterFallback;
            }
          }}
          className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.06]"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center bg-[#12151E] p-3 text-center text-sm text-neutral-400">
          {movie.name}
        </div>
      )}

      <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/25 to-black/15" />

      <div className="absolute top-1.5 left-1.5 sm:top-2 sm:left-2 flex items-center gap-1 sm:gap-1.5">
        {movie.quality && (
          <span className="rounded border border-white/15 bg-black/65 px-1 sm:px-1.5 py-0.5 text-[9px] sm:text-[10px] font-semibold uppercase text-white/95 backdrop-blur-xs">
            {movie.quality}
          </span>
        )}
        {movie.lang && movie.lang.toLowerCase().includes('thuyết minh') && (
          <span className="rounded border border-white/15 bg-black/65 px-1 sm:px-1.5 py-0.5 text-[9px] sm:text-[10px] font-semibold text-neutral-200 backdrop-blur-xs">
            TM
          </span>
        )}
      </div>

      {movie.episode_current && (
        <span className="absolute top-1.5 right-1.5 sm:top-2 sm:right-2 max-w-[58%] truncate rounded border border-white/10 bg-black/65 px-1.5 sm:px-2 py-0.5 text-[10px] sm:text-[11px] font-medium text-neutral-200 backdrop-blur-xs">
          {movie.episode_current}
        </span>
      )}

      <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 p-2 sm:p-3">
        <div className="min-w-0">
          <h3 className="truncate text-xs sm:text-sm font-bold text-white drop-shadow">
            {movie.name}
          </h3>
          <p className="truncate text-[10px] sm:text-[11px] text-neutral-300">
            {movie.origin_name &&
            movie.origin_name.trim().toLowerCase() !== movie.name.trim().toLowerCase()
              ? `${movie.origin_name}${movie.year ? ` • ${movie.year}` : ''}`
              : movie.year || ''}
          </p>
        </div>

        <div className="hidden sm:flex shrink-0 items-center gap-1.5 opacity-0 transition-opacity duration-200 group-hover:opacity-100">
          <button
            type="button"
            onClick={handleWatch}
            title={t.card.watchNow}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-black transition-transform duration-150 hover:scale-105 cursor-pointer shadow"
          >
            <Play className="h-4 w-4 fill-current ml-0.5" />
          </button>
          <button
            key={popKey}
            type="button"
            onClick={handleToggleList}
            title={saved ? t.card.removeList : t.card.addList}
            className={`flex h-8 w-8 items-center justify-center rounded-full border border-white/25 bg-black/70 text-white transition-colors duration-150 hover:border-white cursor-pointer ${
              popKey > 0 ? 'animate-pop' : ''
            }`}
          >
            {saved ? <Check className="h-4 w-4 text-emerald-400" /> : <Plus className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={handleOpenInfo}
            title={t.card.details}
            className="hidden sm:flex h-8 w-8 items-center justify-center rounded-full border border-white/25 bg-black/70 text-white transition-colors duration-150 hover:border-white cursor-pointer"
          >
            <Info className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
});
