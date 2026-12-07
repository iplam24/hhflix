import { memo, useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { MovieItem } from '../types/movie';
import { useInView } from '../hooks/useInView';
import { MovieCard } from './MovieCard';

interface MovieRowProps {
  title: string;
  movies: MovieItem[];
  loading?: boolean;
  error?: string | null;
  viewAllTo?: string;
  variant?: 'landscape' | 'top10';
}

export const MovieRow = memo(function MovieRow({
  title,
  movies,
  loading = false,
  error = null,
  viewAllTo,
  variant = 'landscape',
}: MovieRowProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const { ref: sectionRef, inView } = useInView<HTMLElement>('180px');

  const scrollByAmount = (direction: 'left' | 'right') => {
    const el = scrollerRef.current;
    if (!el) return;
    const distance = Math.max(320, el.clientWidth * 0.78);
    el.scrollBy({
      left: direction === 'left' ? -distance : distance,
      behavior: 'smooth',
    });
  };

  if (!loading && !error && movies.length === 0) {
    return null;
  }

  return (
    <section
      ref={sectionRef}
      className={`row-cv relative py-3 sm:py-4 transition-opacity duration-500 ${
        inView ? 'animate-rowIn opacity-100' : 'opacity-0'
      }`}
    >
      <div className="mx-auto mb-2.5 flex max-w-[1600px] items-baseline justify-between px-4 sm:px-8 lg:px-12">
        <h2 className="text-lg sm:text-xl font-bold tracking-tight text-white">
          {title}
        </h2>
        {viewAllTo && (
          <Link
            to={viewAllTo}
            className="group inline-flex items-center gap-0.5 text-xs sm:text-sm font-semibold text-neutral-400 hover:text-white transition-colors"
          >
            <span>Xem tất cả</span>
            <ChevronRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
          </Link>
        )}
      </div>

      {error ? (
        <div className="mx-auto max-w-[1600px] px-4 sm:px-8 lg:px-12">
          <div className="rounded-md border border-white/10 bg-[#181818] px-4 py-3 text-sm text-neutral-400">
            Không thể tải mục "{title}": {error}
          </div>
        </div>
      ) : (
        <div className="group/row relative mx-auto max-w-[1600px]">
          <button
            type="button"
            onClick={() => scrollByAmount('left')}
            aria-label={`Cuộn trái ${title}`}
            className="hidden md:flex absolute left-0 top-0 bottom-0 z-30 w-12 items-center justify-center bg-gradient-to-r from-[#141414]/90 to-transparent text-white opacity-0 transition-all duration-200 group-hover/row:opacity-100 hover:from-[#141414] hover:scale-105 cursor-pointer"
          >
            <ChevronLeft className="h-8 w-8" />
          </button>

          <div
            ref={scrollerRef}
            className="no-scrollbar flex gap-3 sm:gap-4 overflow-x-auto px-4 sm:px-8 lg:px-12 py-2 scroll-smooth"
          >
            {loading
              ? Array.from({ length: 6 }).map((_, idx) => (
                  <div
                    key={idx}
                    className={
                      variant === 'top10'
                        ? 'h-[210px] w-[200px] shrink-0 rounded-md skeleton-shimmer'
                        : 'aspect-video w-[235px] sm:w-[270px] md:w-[295px] shrink-0 rounded-md skeleton-shimmer'
                    }
                  />
                ))
              : movies.map((movie, index) => (
                  <MovieCard
                    key={`${movie.slug}-${index}`}
                    movie={movie}
                    variant={variant}
                    rank={variant === 'top10' ? index + 1 : undefined}
                  />
                ))}
          </div>

          <button
            type="button"
            onClick={() => scrollByAmount('right')}
            aria-label={`Cuộn phải ${title}`}
            className="hidden md:flex absolute right-0 top-0 bottom-0 z-30 w-12 items-center justify-center bg-gradient-to-l from-[#141414]/90 to-transparent text-white opacity-0 transition-all duration-200 group-hover/row:opacity-100 hover:from-[#141414] hover:scale-105 cursor-pointer"
          >
            <ChevronRight className="h-8 w-8" />
          </button>
        </div>
      )}
    </section>
  );
});
