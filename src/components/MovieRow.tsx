import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useLanguage } from '../context/LanguageContext';
import type { MovieItem } from '../types/movie';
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
  const { t } = useLanguage();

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
    const duration = 500;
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
    <section className="group/section relative py-3 sm:py-4">
      <div className="mx-auto mb-2.5 flex min-h-[28px] max-w-[1600px] items-center justify-between px-4 sm:px-8 lg:px-12">
        <div className="flex items-baseline gap-3">
          <h2 className="text-lg sm:text-xl font-bold tracking-tight text-white">
            {title}
          </h2>
          {viewAllTo && (
            <Link
              to={viewAllTo}
              className="group inline-flex items-center gap-0.5 text-xs sm:text-sm font-medium text-neutral-400 hover:text-white transition-colors"
            >
              <span>{t.rows.viewAll}</span>
              <ChevronRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />
            </Link>
          )}
        </div>

        {pageCount > 1 && !loading && !error && (
          <div
            aria-hidden="true"
            className="hidden sm:flex items-center gap-1 opacity-0 transition-opacity duration-200 group-hover/section:opacity-100"
          >
            {Array.from({ length: pageCount }).map((_, idx) => (
              <span
                key={idx}
                className={`h-[2px] rounded-full transition-all duration-200 ${
                  idx === activePage ? 'w-4 bg-white' : 'w-2.5 bg-white/25'
                }`}
              />
            ))}
          </div>
        )}
      </div>

      {error ? (
        <div className="mx-auto max-w-[1600px] px-4 sm:px-8 lg:px-12">
          <div className="flex min-h-[160px] items-center rounded-lg border border-white/10 bg-[#11131A] px-4 py-3 text-sm text-neutral-400">
            {t.rows.loadErrorPrefix} "{title}": {error}
          </div>
        </div>
      ) : (
        <div className="group/row relative mx-auto max-w-[1600px]">
          {canScrollLeft && (
            <div className="hidden md:flex pointer-events-none absolute left-0 top-0 bottom-0 z-30 w-16 items-center justify-start pl-2.5 bg-gradient-to-r from-[#090A0F]/90 via-[#090A0F]/50 to-transparent opacity-0 transition-opacity duration-200 group-hover/row:opacity-100">
              <button
                type="button"
                onClick={() => scrollByAmount('left')}
                aria-label={`${t.rows.scrollLeft} ${title}`}
                className="pointer-events-auto flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-[#090A0F]/85 text-white backdrop-blur-md transition-colors duration-200 hover:border-white/40 hover:bg-white/15 cursor-pointer"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
            </div>
          )}

          <div
            ref={scrollerRef}
            className={`no-scrollbar flex gap-3 sm:gap-4 overflow-x-auto px-4 sm:px-8 lg:px-12 py-2 ${
              variant === 'top10'
                ? 'min-h-[206px] sm:min-h-[234px] md:min-h-[260px]'
                : 'min-h-[148px] sm:min-h-[168px] md:min-h-[182px]'
            }`}
          >
            {loading
              ? Array.from({ length: 6 }).map((_, idx) =>
                  variant === 'top10' ? (
                    <div
                      key={idx}
                      className="flex shrink-0 items-end w-[190px] sm:w-[220px] md:w-[245px]"
                    >
                      <div className="ml-auto aspect-[2/3] w-[124px] sm:w-[144px] md:w-[162px] rounded-lg skeleton-shimmer" />
                    </div>
                  ) : (
                    <div
                      key={idx}
                      className="aspect-video w-[235px] sm:w-[270px] md:w-[295px] shrink-0 rounded-lg skeleton-shimmer"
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
            <div className="hidden md:flex pointer-events-none absolute right-0 top-0 bottom-0 z-30 w-16 items-center justify-end pr-2.5 bg-gradient-to-l from-[#090A0F]/90 via-[#090A0F]/50 to-transparent opacity-0 transition-opacity duration-200 group-hover/row:opacity-100">
              <button
                type="button"
                onClick={() => scrollByAmount('right')}
                aria-label={`${t.rows.scrollRight} ${title}`}
                className="pointer-events-auto flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-[#090A0F]/85 text-white backdrop-blur-md transition-colors duration-200 hover:border-white/40 hover:bg-white/15 cursor-pointer"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
});
