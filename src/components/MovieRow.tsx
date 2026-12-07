import { memo, useCallback, useEffect, useRef, useState } from 'react';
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

function easeOutQuart(t: number): number {
  return 1 - Math.pow(1 - t, 4);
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
  const animRafRef = useRef<number>(0);
  const { ref: sectionRef, inView } = useInView<HTMLElement>('260px');

  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const [pageCount, setPageCount] = useState(1);
  const [activePage, setActivePage] = useState(0);

  const updateScrollMetrics = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;

    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    const left = el.scrollLeft;

    setCanScrollLeft(left > 8);
    setCanScrollRight(maxScroll - left > 8);

    if (maxScroll <= 8) {
      setPageCount(1);
      setActivePage(0);
      return;
    }

    const step = Math.max(320, el.clientWidth * 0.82);
    const total = Math.max(2, Math.min(8, Math.ceil(maxScroll / step) + 1));
    const page = Math.min(total - 1, Math.round((left / maxScroll) * (total - 1)));
    setPageCount(total);
    setActivePage(page);
  }, []);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    updateScrollMetrics();

    const onScroll = () => updateScrollMetrics();
    el.addEventListener('scroll', onScroll, { passive: true });

    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => updateScrollMetrics())
        : null;
    ro?.observe(el);

    return () => {
      el.removeEventListener('scroll', onScroll);
      ro?.disconnect();
      if (animRafRef.current) {
        window.cancelAnimationFrame(animRafRef.current);
      }
    };
  }, [movies.length, loading, updateScrollMetrics]);

  const scrollByAmount = (direction: 'left' | 'right') => {
    const el = scrollerRef.current;
    if (!el) return;

    if (animRafRef.current) {
      window.cancelAnimationFrame(animRafRef.current);
    }

    const distance = Math.max(320, el.clientWidth * 0.82);
    const startLeft = el.scrollLeft;
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    const rawTarget = direction === 'left' ? startLeft - distance : startLeft + distance;
    const targetLeft = Math.min(maxScroll, Math.max(0, rawTarget));
    const delta = targetLeft - startLeft;

    if (Math.abs(delta) < 1) return;

    const duration = 480;
    const startTime = performance.now();

    const step = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / duration);
      el.scrollLeft = startLeft + delta * easeOutQuart(progress);
      if (progress < 1) {
        animRafRef.current = window.requestAnimationFrame(step);
      } else {
        animRafRef.current = 0;
        updateScrollMetrics();
      }
    };

    animRafRef.current = window.requestAnimationFrame(step);
  };

  if (!loading && !error && movies.length === 0) {
    return null;
  }

  return (
    <section
      ref={sectionRef}
      className={`group/section row-cv relative py-3 sm:py-4 transition-opacity duration-500 ${
        inView ? 'animate-rowIn opacity-100' : 'opacity-0'
      }`}
    >
      <div className="mx-auto mb-2.5 flex min-h-[28px] max-w-[1600px] items-center justify-between px-4 sm:px-8 lg:px-12">
        <div className="flex items-baseline gap-3">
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

        {/* Netflix-style horizontal dash pagination indicators */}
        {pageCount > 1 && !loading && !error && (
          <div
            aria-hidden="true"
            className="hidden sm:flex items-center gap-1 opacity-0 transition-opacity duration-200 group-hover/section:opacity-100"
          >
            {Array.from({ length: pageCount }).map((_, idx) => (
              <span
                key={idx}
                className={`h-[2px] w-3.5 rounded-full transition-colors duration-200 ${
                  idx === activePage ? 'bg-white' : 'bg-white/25'
                }`}
              />
            ))}
          </div>
        )}
      </div>

      {error ? (
        <div className="mx-auto max-w-[1600px] px-4 sm:px-8 lg:px-12">
          <div className="flex min-h-[160px] items-center rounded-md border border-white/10 bg-[#181818] px-4 py-3 text-sm text-neutral-400">
            Không thể tải mục "{title}": {error}
          </div>
        </div>
      ) : (
        <div className="group/row relative mx-auto max-w-[1600px]">
          {canScrollLeft && (
            <button
              type="button"
              onClick={() => scrollByAmount('left')}
              aria-label={`Cuộn trái ${title}`}
              className="hidden md:flex absolute left-0 top-0 bottom-0 z-30 w-12 items-center justify-center bg-gradient-to-r from-[#141414]/90 to-transparent text-white opacity-0 transition-all duration-200 group-hover/row:opacity-100 hover:from-[#141414] hover:scale-105 cursor-pointer"
            >
              <ChevronLeft className="h-8 w-8" />
            </button>
          )}

          <div
            ref={scrollerRef}
            className="no-scrollbar flex gap-3 sm:gap-4 overflow-x-auto px-4 sm:px-8 lg:px-12 py-2"
          >
            {loading
              ? Array.from({ length: 6 }).map((_, idx) =>
                  variant === 'top10' ? (
                    <div
                      key={idx}
                      className="flex shrink-0 items-end w-[190px] sm:w-[220px] md:w-[245px]"
                    >
                      <div className="ml-auto aspect-[2/3] w-[124px] sm:w-[144px] md:w-[162px] rounded-md skeleton-shimmer" />
                    </div>
                  ) : (
                    <div
                      key={idx}
                      className="aspect-video w-[235px] sm:w-[270px] md:w-[295px] shrink-0 rounded-md skeleton-shimmer"
                    />
                  )
                )
              : movies.map((movie, index) => (
                  <MovieCard
                    key={`${movie.slug}-${index}`}
                    movie={movie}
                    variant={variant}
                    rank={variant === 'top10' ? index + 1 : undefined}
                  />
                ))}
          </div>

          {canScrollRight && (
            <button
              type="button"
              onClick={() => scrollByAmount('right')}
              aria-label={`Cuộn phải ${title}`}
              className="hidden md:flex absolute right-0 top-0 bottom-0 z-30 w-12 items-center justify-center bg-gradient-to-l from-[#141414]/90 to-transparent text-white opacity-0 transition-all duration-200 group-hover/row:opacity-100 hover:from-[#141414] hover:scale-105 cursor-pointer"
            >
              <ChevronRight className="h-8 w-8" />
            </button>
          )}
        </div>
      )}
    </section>
  );
});
