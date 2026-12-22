import { startTransition, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Calendar, Clock, RotateCcw, Search, X } from 'lucide-react';
import { MovieCard } from '../components/MovieCard';
import { useLanguage } from '../context/LanguageContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import {
  fetchMovieList,
  getCachedSearchMovies,
  MOVIE_YEARS,
  searchMovies,
} from '../services/kkphim';
import type { MovieItem } from '../types/movie';
import {
  addRecentSearch,
  clearRecentSearches,
  getRecentSearches,
  removeRecentSearch,
  TRENDING_KEYWORDS,
} from '../utils/recentSearches';

export function SearchPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const urlQ = searchParams.get('q') || '';
  const selectedYear = searchParams.get('year') || '';

  const [input, setInput] = useState(urlQ);
  const [isComposing, setIsComposing] = useState(false);
  const [items, setItems] = useState<MovieItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recent, setRecent] = useState<string[]>(() => getRecentSearches());
  const [recommended, setRecommended] = useState<MovieItem[]>([]);
  const [loadingRecs, setLoadingRecs] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const touchStartYRef = useRef<number | null>(null);
  const recommendedLoadedRef = useRef(false);
  const { t } = useLanguage();

  const trimmedInput = input.trim();
  const hasQueryOrYear = Boolean(trimmedInput || selectedYear);

  const titleDetail = [
    urlQ.trim() ? `"${urlQ.trim()}"` : '',
    selectedYear ? `${t.search.yearPrefix} ${selectedYear}` : '',
  ]
    .filter(Boolean)
    .join(' • ');

  useDocumentTitle(
    titleDetail ? `${t.search.pageTitle}: ${titleDetail}` : t.search.pageTitle
  );

  // Sync external URL changes (chips, Back/Forward, NavbarSearch) without stealing focus or eating trailing spaces while typing
  useEffect(() => {
    const currentTrimmed = inputRef.current?.value.trim() ?? '';
    if (urlQ.trim() !== currentTrimmed) {
      setInput(urlQ);
    }
  }, [urlQ]);

  useEffect(() => {
    const onTouchStart = (e: TouchEvent) => {
      touchStartYRef.current = e.touches[0]?.clientY ?? null;
    };
    const onTouchMove = (e: TouchEvent) => {
      if (document.activeElement !== inputRef.current) return;
      const startY = touchStartYRef.current;
      const curY = e.touches[0]?.clientY;
      if (startY !== null && curY !== undefined && Math.abs(curY - startY) > 10) {
        touchStartYRef.current = null;
        inputRef.current?.blur();
      }
    };
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    return () => {
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
    };
  }, []);

  useEffect(() => {
    if (hasQueryOrYear || recommendedLoadedRef.current) return;
    recommendedLoadedRef.current = true;
    let cancelled = false;
    setLoadingRecs(true);
    fetchMovieList({ page: 1, limit: 16 })
      .then((res) => {
        if (!cancelled) {
          setRecommended((res.items ?? []).slice(0, 8));
        }
      })
      .catch(() => {
        recommendedLoadedRef.current = false;
        if (!cancelled) setRecommended([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingRecs(false);
      });
    return () => {
      cancelled = true;
    };
  }, [hasQueryOrYear]);

  useEffect(() => {
    if (!trimmedInput && !selectedYear) {
      setItems([]);
      setLoading(false);
      setError(null);
      if (searchParams.get('q') || searchParams.get('year')) {
        setSearchParams({}, { replace: true });
      }
      return;
    }

    if (isComposing) {
      return;
    }

    const syncUrlParams = () => {
      const currentUrlQ = searchParams.get('q') || '';
      const currentUrlYear = searchParams.get('year') || '';
      if (trimmedInput !== currentUrlQ || selectedYear !== currentUrlYear) {
        const nextParams: Record<string, string> = {};
        if (trimmedInput) nextParams.q = trimmedInput;
        if (selectedYear) nextParams.year = selectedYear;
        setSearchParams(nextParams, { replace: true });
      }
    };

    const cached = getCachedSearchMovies(trimmedInput, 1, 48, selectedYear || undefined);
    if (cached) {
      syncUrlParams();
      startTransition(() => {
        setItems(cached.items);
      });
      setLoading(false);
      setError(null);
      return;
    }

    let cancelled = false;
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    const timer = window.setTimeout(() => {
      syncUrlParams();

      searchMovies(trimmedInput, 1, 48, controller.signal, selectedYear || undefined)
        .then((res) => {
          if (!cancelled) {
            startTransition(() => {
              setItems(res.items);
            });
          }
        })
        .catch((err) => {
          if (cancelled || (err instanceof DOMException && err.name === 'AbortError')) {
            return;
          }
          setError(err instanceof Error ? err.message : t.search.searchError);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 260);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trimmedInput, selectedYear, isComposing, t.search.searchError, retryNonce]);

  const applyQuickKeyword = (kw: string, saveToRecent = true) => {
    setInput(kw);
    const trimmed = kw.trim();
    const nextParams: Record<string, string> = {};
    if (trimmed) nextParams.q = trimmed;
    if (selectedYear) nextParams.year = selectedYear;
    setSearchParams(nextParams);
    if (saveToRecent && trimmed) {
      setRecent(addRecentSearch(trimmed));
    }
    inputRef.current?.blur();
  };

  const selectYear = (nextYear: string) => {
    const nextParams: Record<string, string> = {};
    const trimmed = input.trim();
    if (trimmed) nextParams.q = trimmed;
    if (nextYear) nextParams.year = nextYear;
    setSearchParams(nextParams);
    inputRef.current?.blur();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    const nextParams: Record<string, string> = {};
    if (trimmed) nextParams.q = trimmed;
    if (selectedYear) nextParams.year = selectedYear;
    setSearchParams(nextParams);
    if (trimmed) {
      setRecent(addRecentSearch(trimmed));
    }
    inputRef.current?.blur();
  };

  const activeQueryLabel = [
    trimmedInput ? `"${trimmedInput}"` : '',
    selectedYear ? `${t.search.yearPrefix} ${selectedYear}` : '',
  ]
    .filter(Boolean)
    .join(' • ');

  return (
    <main className="mx-auto min-h-screen max-w-[1600px] px-4 pt-[calc(5rem+env(safe-area-inset-top))] sm:pt-24 pb-24 md:pb-12 sm:px-8 lg:px-12">
      <div className="mb-5 sm:mb-7 max-w-3xl">
        <h1 className="text-xl sm:text-3xl font-extrabold text-white">
          {t.search.pageTitle}
        </h1>

        <form onSubmit={handleSubmit} className="mt-3 sm:mt-4 flex items-center gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 sm:h-5 sm:w-5 -translate-y-1/2 text-neutral-400" />
            <input
              ref={inputRef}
              type="search"
              inputMode="search"
              enterKeyHint="search"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              value={input}
              onCompositionStart={() => setIsComposing(true)}
              onCompositionEnd={(e) => {
                setIsComposing(false);
                setInput(e.currentTarget.value);
              }}
              onChange={(e) => setInput(e.target.value)}
              placeholder={t.search.searchPlaceholder}
              className="h-11 sm:h-12 w-full appearance-none [-webkit-appearance:none] rounded-xl border border-white/15 bg-[#11131A] pl-10 sm:pl-11 pr-9 text-base text-white placeholder-neutral-500 outline-none focus:border-white/40 [&::-webkit-search-cancel-button]:appearance-none"
            />
            {input && (
              <button
                type="button"
                onClick={() => {
                  setInput('');
                  inputRef.current?.focus();
                }}
                aria-label={t.search.clear}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-neutral-400 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <button
            type="submit"
            className="h-11 sm:h-12 shrink-0 rounded-xl bg-white px-4 sm:px-5 text-sm font-bold text-black hover:bg-neutral-200 transition cursor-pointer"
          >
            {t.search.submitBtn}
          </button>
        </form>

        {/* Year Filter Select + Quick Year Pills */}
        <div className="mt-3 flex items-center gap-2">
          <div className="relative shrink-0">
            <Calendar className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400" />
            <select
              value={selectedYear}
              onChange={(e) => selectYear(e.target.value)}
              aria-label={t.browse.filterYear}
              className={`h-8 appearance-none [-webkit-appearance:none] rounded-lg border pl-8 pr-3 text-xs font-semibold outline-none transition cursor-pointer ${
                selectedYear
                  ? 'border-white/40 bg-white text-black'
                  : 'border-white/15 bg-[#11131A] text-neutral-200 hover:border-white/30'
              }`}
            >
              <option value="" className="bg-[#11131A] text-white">
                {t.search.allYears}
              </option>
              {MOVIE_YEARS.map((y) => (
                <option key={y} value={y} className="bg-[#11131A] text-white">
                  {t.search.yearPrefix} {y}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-1 min-w-0 flex-nowrap overflow-x-auto no-scrollbar sm:flex-wrap items-center gap-1.5">
            {MOVIE_YEARS.slice(0, 8).map((y) => {
              const active = selectedYear === y;
              return (
                <button
                  key={y}
                  type="button"
                  onClick={() => selectYear(active ? '' : y)}
                  className={`shrink-0 rounded-lg px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                    active
                      ? 'bg-white text-black font-bold'
                      : 'border border-white/10 bg-white/[0.04] text-neutral-300 hover:border-white/25 hover:text-white'
                  }`}
                >
                  {y}
                </button>
              );
            })}
          </div>
        </div>

        {recent.length > 0 && (
          <div className="mt-3">
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1 font-medium text-neutral-400">
                <Clock className="h-3.5 w-3.5" />
                {t.search.recentLabel}
              </span>
              <button
                type="button"
                onClick={() => setRecent(clearRecentSearches())}
                className="text-neutral-500 hover:text-white cursor-pointer"
              >
                {t.search.clearHistory}
              </button>
            </div>
            <div className="mt-1.5 flex flex-nowrap overflow-x-auto no-scrollbar sm:flex-wrap gap-1.5 sm:gap-2 pb-0.5">
              {recent.map((term) => (
                <div
                  key={term}
                  className="inline-flex shrink-0 items-center rounded-md border border-white/10 bg-white/[0.04] text-xs text-neutral-200 hover:bg-white/10"
                >
                  <button
                    type="button"
                    onClick={() => applyQuickKeyword(term, true)}
                    className="py-1 pl-3 pr-1.5 font-medium cursor-pointer"
                  >
                    {term}
                  </button>
                  <button
                    type="button"
                    onClick={() => setRecent(removeRecentSearch(term))}
                    aria-label={`${t.search.removePrefix} "${term}"`}
                    className="py-1 pr-2.5 text-neutral-400 hover:text-white cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="mt-2.5 sm:mt-3 flex flex-nowrap overflow-x-auto no-scrollbar sm:flex-wrap items-center gap-1.5 sm:gap-2 pb-0.5">
          <span className="shrink-0 text-xs text-neutral-500">{t.search.suggestionsLabel}</span>
          {TRENDING_KEYWORDS.map((kw) => (
            <button
              key={kw}
              type="button"
              onClick={() => applyQuickKeyword(kw, true)}
              className="shrink-0 rounded-md border border-white/10 bg-white/[0.04] px-3 py-1 text-xs font-medium text-neutral-300 transition-colors hover:border-white/25 hover:bg-white/10 hover:text-white cursor-pointer"
            >
              {kw}
            </button>
          ))}
        </div>
      </div>

      {!hasQueryOrYear ? (
        <section className="space-y-3 sm:space-y-4">
          <h2 className="text-base sm:text-xl font-bold text-white">
            {t.search.recommendedTitle}
          </h2>
          {loadingRecs ? (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="aspect-video w-full rounded-lg skeleton-shimmer" />
              ))}
            </div>
          ) : recommended.length > 0 ? (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4">
              {recommended.map((movie) => (
                <div key={movie.slug} className="[&>div]:w-full">
                  <MovieCard movie={movie} />
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-xl border border-white/10 bg-[#11131A] py-14 text-center text-sm text-neutral-400">
              {t.search.emptyPrompt}
            </div>
          )}
        </section>
      ) : error ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setRetryNonce((n) => n + 1)}
            className="inline-flex items-center gap-1.5 rounded-md border border-red-400/30 bg-red-500/20 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-500/30 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>{t.search.retry}</span>
          </button>
        </div>
      ) : items.length > 0 ? (
        <>
          <div className="mb-3 sm:mb-4 flex items-center gap-2 text-xs sm:text-sm text-neutral-400">
            <p>
              {t.search.foundPrefix} <strong className="text-white">{items.length}</strong>{' '}
              {t.search.foundMiddle} <span className="text-white">{activeQueryLabel}</span>
            </p>
            {loading && (
              <span
                className="inline-block h-2 w-2 rounded-full bg-sky-400 animate-pulse"
                aria-label="Loading"
              />
            )}
          </div>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4">
            {items.map((movie) => (
              <div key={movie.slug} className="[&>div]:w-full">
                <MovieCard movie={movie} />
              </div>
            ))}
          </div>
        </>
      ) : loading ? (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="aspect-video w-full rounded-lg skeleton-shimmer" />
          ))}
        </div>
      ) : (
        <div className="rounded-xl border border-white/10 bg-[#11131A] py-14 text-center">
          <p className="text-base font-semibold text-neutral-200">
            {t.search.noResults} {activeQueryLabel}.
          </p>
          <p className="mt-1 text-xs text-neutral-400">{t.search.noResultsHint}</p>
        </div>
      )}
    </main>
  );
}
