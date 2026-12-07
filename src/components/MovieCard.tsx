import { Check, Info, Play, Plus } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import type { MovieItem } from '../types/movie';
import { getBackdropUrl, getPosterUrl } from '../utils/format';
import { useMyList } from '../hooks/useMyList';
import { useMovieModal } from '../context/ModalContext';

interface MovieCardProps {
  movie: MovieItem;
  variant?: 'landscape' | 'top10';
  rank?: number;
}

export function MovieCard({ movie, variant = 'landscape', rank }: MovieCardProps) {
  const navigate = useNavigate();
  const { isInMyList, toggleMyList } = useMyList();
  const { openMovieModal } = useMovieModal();
  const saved = isInMyList(movie.slug);

  const handleWatch = (e: React.MouseEvent) => {
    e.stopPropagation();
    navigate(`/watch/${movie.slug}`);
  };

  const handleToggleList = (e: React.MouseEvent) => {
    e.stopPropagation();
    toggleMyList(movie);
  };

  const handleOpenInfo = (e: React.MouseEvent) => {
    e.stopPropagation();
    openMovieModal(movie);
  };

  if (variant === 'top10') {
    const posterSrc = getPosterUrl(movie);
    return (
      <div
        onClick={() => openMovieModal(movie)}
        className="group relative flex shrink-0 cursor-pointer items-end select-none w-[190px] sm:w-[220px] md:w-[245px]"
      >
        <span
          className={`top10-rank z-10 -mr-5 sm:-mr-6 pb-1 text-[105px] sm:text-[128px] md:text-[148px] transition-transform duration-300 group-hover:scale-105 ${
            rank && rank >= 10 ? 'tracking-tighter -mr-7 sm:-mr-8' : ''
          }`}
        >
          {rank}
        </span>

        <div className="relative z-20 aspect-[2/3] w-[124px] sm:w-[144px] md:w-[162px] overflow-hidden rounded-md bg-neutral-900 shadow-lg ring-1 ring-white/10 transition-all duration-300 group-hover:scale-[1.04] group-hover:ring-white/40">
          {posterSrc ? (
            <img
              src={posterSrc}
              alt={movie.name}
              loading="lazy"
              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-neutral-800 p-2 text-center text-xs text-neutral-400">
              {movie.name}
            </div>
          )}

          <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent opacity-80 group-hover:opacity-100 transition-opacity" />

          {movie.quality && (
            <span className="absolute top-2 right-2 rounded bg-[#E50914] px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-white shadow">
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
      onClick={() => openMovieModal(movie)}
      className="group relative aspect-video w-[235px] sm:w-[270px] md:w-[295px] shrink-0 cursor-pointer overflow-hidden rounded-md bg-neutral-900 ring-1 ring-white/10 transition-all duration-300 hover:z-20 hover:scale-[1.05] hover:ring-white/45 hover:shadow-[0_14px_34px_rgba(0,0,0,0.85)]"
    >
      {backdropSrc ? (
        <img
          src={backdropSrc}
          alt={movie.name}
          loading="lazy"
          onError={(e) => {
            const img = e.currentTarget;
            if (posterFallback && img.src !== posterFallback) {
              img.src = posterFallback;
            }
          }}
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center bg-neutral-800 p-3 text-center text-sm text-neutral-400">
          {movie.name}
        </div>
      )}

      <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/25 to-black/15 transition-opacity duration-300" />

      <div className="absolute top-2 left-2 flex items-center gap-1.5">
        {movie.quality && (
          <span className="rounded bg-[#E50914] px-1.5 py-0.5 text-[10px] font-bold uppercase text-white shadow">
            {movie.quality}
          </span>
        )}
        {movie.lang && movie.lang.toLowerCase().includes('thuyết minh') && (
          <span className="rounded bg-amber-500/90 px-1.5 py-0.5 text-[10px] font-bold text-black shadow">
            TM
          </span>
        )}
      </div>

      {movie.episode_current && (
        <span className="absolute top-2 right-2 rounded bg-black/75 px-2 py-0.5 text-[11px] font-semibold text-neutral-100 backdrop-blur-sm border border-white/10">
          {movie.episode_current}
        </span>
      )}

      <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 p-3">
        <div className="min-w-0">
          <h3 className="truncate text-sm font-bold text-white drop-shadow">
            {movie.name}
          </h3>
          <p className="truncate text-[11px] text-neutral-300">
            {movie.origin_name}
            {movie.year ? ` • ${movie.year}` : ''}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 opacity-0 translate-y-1 transition-all duration-200 group-hover:opacity-100 group-hover:translate-y-0">
          <button
            type="button"
            onClick={handleWatch}
            title="Xem ngay"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-black hover:bg-neutral-200 cursor-pointer shadow"
          >
            <Play className="h-4 w-4 fill-current ml-0.5" />
          </button>
          <button
            type="button"
            onClick={handleToggleList}
            title={saved ? 'Xóa khỏi danh sách' : 'Thêm vào danh sách'}
            className="flex h-8 w-8 items-center justify-center rounded-full border border-white/50 bg-black/70 text-white hover:border-white hover:bg-black cursor-pointer"
          >
            {saved ? <Check className="h-4 w-4 text-emerald-400" /> : <Plus className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={handleOpenInfo}
            title="Chi tiết"
            className="hidden sm:flex h-8 w-8 items-center justify-center rounded-full border border-white/50 bg-black/70 text-white hover:border-white hover:bg-black cursor-pointer"
          >
            <Info className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
