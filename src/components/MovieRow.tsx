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

function easeOutQuint(t: number): number {
  return 1 - Math.pow(1 - t, 5);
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
  const scrollRafRef = useRef<number>(0);
  const isAnimatingRef = useRef(false);
  const lastMetricsRef = useRef({ left: false, right: false, pages: 1, active: 0 });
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

    const nextLeft = left > 8;
    const nextRight = maxScroll - left > 8;

    let nextPages = 1;
    let nextActive = 0;
    if (maxScroll > 8) {
      const step = Math.max(320, el.clientWidth * 0.82);
      nextPages = Math.max(2, Math.min(8, Math.ceil(maxScroll / step) + 1));
      nextActive = Math.min(nextPages - 1, Math.round((left / maxScroll) * (nextPages - 1)));
    }

    const prev = lastMetricsRef.current;
    if (
      prev.left !== nextLeft ||
      prev.right !== nextRight ||
      prev.pages !== nextPages ||
      prev.active !== nextActive
    ) {
      lastMetricsRef.current = {
        left: nextLeft,
        right: nextRight,
        pages: nextPages,
        active: nextActive,
      };
      setCanScrollLeft(nextLeft);
      setCanScrollRight(nextRight);
      setPageCount(nextPages);
      setActivePage(nextActive);
    }
  }, []);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    updateScrollMetrics();

    const onScroll = () => {
      if (isAnimatingRef.current) return;
      if (!scrollRafRef.current) {
        scrollRafRef.current = window.requestAnimationFrame(() => {
          scrollRafRef.current = 0;
          updateScrollMetrics();
        });
      }
    };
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
      if (scrollRafRef.current) {
        window.cancelAnimationFrame(scrollRafRef.current);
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

    isAnimatingRef.current = true;
    const duration = 520;
    const startTime = performance.now();

    const step = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / duration);
      el.scrollLeft = startLeft + delta * easeOutQuint(progress);
      if (progress < 1) {
        animRafRef.current = window.requestAnimationFrame(step);
      } else {
        animRafRef.current = 0;
        isAnimatingRef.current = false;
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
          <h2 className="flex items-center gap-2 text-lg sm:text-xl font-bold tracking-tight text-white">
            <span className="h-4 w-1 rounded-full bg-gradient-to-b from-emerald-400 to-blue-500" />
            <span>{title}</span>
          </h2>
          {viewAllTo && (
            <Link
              to={viewAllTo}
              className="group inline-flex items-center gap-0.5 text-xs sm:text-sm font-semibold text-cyan-300/80 hover:text-emerald-300 transition-colors"
            >
              <span>Xem tất cả</span>
              <ChevronRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
            </Link>
          )}
        </div>

        {/* Gradient dash pagination indicators */}
        {pageCount > 1 && !loading && !error && (
          <div
            aria-hidden="true"
            className="hidden sm:flex items-center gap-1 opacity-0 transition-opacity duration-200 group-hover/section:opacity-100"
          >
            {Array.from({ length: pageCount }).map((_, idx) => (
              <span
                key={idx}
                className={`h-[3px] rounded-full transition-all duration-200 ${
                  idx === activePage
                    ? 'w-5 bg-gradient-to-r from-emerald-400 to-blue-500'
                    : 'w-3 bg-white/20'
                }`}
              />
            ))}
          </div>
        )}
      </div>

      {error ? (
        <div className="mx-auto max-w-[1600px] px-4 sm:px-8 lg:px-12">
          <div className="flex min-h-[160px] items-center rounded-xl border border-cyan-400/15 bg-[#0D1420] px-4 py-3 text-sm text-neutral-400">
            Không thể tải mục "{title}": {error}
          </div>
        </div>
      ) : (
        <div className="group/row relative mx-auto max-w-[1600px]">
          {canScrollLeft && (
            <div className="hidden md:flex pointer-events-none absolute left-0 top-0 bottom-0 z-30 w-16 items-center justify-start pl-2.5 bg-gradient-to-r from-[#070B12]/95 via-[#070B12]/55 to-transparent opacity-0 transition-opacity duration-200 group-hover/row:opacity-100">
              <button
                type="button"
                onClick={() => scrollByAmount('left')}
                aria-label={`Cuộn trái ${title}`}
                className="pointer-events-auto flex h-10 w-10 items-center justify-center rounded-full border border-cyan-400/25 bg-[#0B121E]/85 text-white backdrop-blur-md transition-all duration-200 hover:scale-110 hover:border-emerald-400/60 hover:bg-emerald-500/20 cursor-pointer"
              >
                <ChevronLeft className="h-6 w-6" />
              </button>
            </div>
          )}

          <div
            ref={scrollerRef}
            className="no-scrollbar flex gap-3 sm:gap-4 overflow-x-auto px-4 sm:px-8 lg:px-12 py-2.5"
          >
            {loading
              ? Array.from({ length: 6 }).map((_, idx) =>
                  variant === 'top10' ? (
                    <div
                      key={idx}
                      className="flex shrink-0 items-end w-[190px] sm:w-[220px] md:w-[245px]"
                    >
                      <div className="ml-auto aspect-[2/3] w-[124px] sm:w-[144px] md:w-[162px] rounded-xl skeleton-shimmer" />
                    </div>
                  ) : (
                    <div
                      key={idx}
                      className="aspect-video w-[235px] sm:w-[270px] md:w-[295px] shrink-0 rounded-xl skeleton-shimmer"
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
            <div className="hidden md:flex pointer-events-none absolute right-0 top-0 bottom-0 z-30 w-16 items-center justify-end pr-2.5 bg-gradient-to-l from-[#070B12]/95 via-[#070B12]/55 to-transparent opacity-0 transition-opacity duration-200 group-hover/row:opacity-100">
              <button
                type="button"
                onClick={() => scrollByAmount('right')}
                aria-label={`Cuộn phải ${title}`}
                className="pointer-events-auto flex h-10 w-10 items-center justify-center rounded-full border border-cyan-400/25 bg-[#0B121E]/85 text-white backdrop-blur-md transition-all duration-200 hover:scale-110 hover:border-emerald-400/60 hover:bg-emerald-500/20 cursor-pointer"
              >
                <ChevronRight className="h-6 w-6" />
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
});
