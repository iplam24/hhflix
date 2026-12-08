import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Clock, RotateCcw, Search, X } from 'lucide-react';
import { BrandLoader } from '../components/BrandLoader';
import { MovieCard } from '../components/MovieCard';
import { useLanguage } from '../context/LanguageContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { fetchMovieList, searchMovies } from '../services/kkphim';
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
  const initialQ = searchParams.get('q') || '';
  const [input, setInput] = useState(initialQ);
  const [items, setItems] = useState<MovieItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recent, setRecent] = useState<string[]>(() => getRecentSearches());
  const [recommended, setRecommended] = useState<MovieItem[]>([]);
  const [loadingRecs, setLoadingRecs] = useState(true);
  const [retryNonce, setRetryNonce] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const touchStartYRef = useRef<number | null>(null);
  const { t } = useLanguage();
  useDocumentTitle(
    initialQ.trim() ? `${t.search.pageTitle}: "${initialQ.trim()}"` : t.search.pageTitle
  );

  useEffect(() => {
    setInput(initialQ);
  }, [initialQ]);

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
    let cancelled = false;
    setLoadingRecs(true);
    fetchMovieList({ page: 1, limit: 16 })
      .then((res) => {
        if (!cancelled) {
          setRecommended((res.items ?? []).slice(0, 8));
        }
      })
      .catch(() => {
        if (!cancelled) setRecommended([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingRecs(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const trimmed = initialQ.trim();
    if (!trimmed) {
      setItems([]);
      setLoading(false);
      setError(null);
      return;
    }

    let cancelled = false;
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    const timer = window.setTimeout(() => {
      searchMovies(trimmed, 1, 48, controller.signal)
        .then((res) => {
          if (!cancelled) setItems(res.items);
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
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [initialQ, t.search.searchError, retryNonce]);

  const applyKeyword = (kw: string, saveToRecent = false, replaceHistory = false) => {
    setInput(kw);
    const trimmed = kw.trim();
    setSearchParams(trimmed ? { q: trimmed } : {}, { replace: replaceHistory });
    if (saveToRecent && trimmed) {
      setRecent(addRecentSearch(trimmed));
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    applyKeyword(input, true, false);
    inputRef.current?.blur();
  };

  return (
    <main className="mx-auto min-h-screen max-w-[1600px] px-4 pt-24 pb-24 md:pb-12 sm:px-8 lg:px-12">
      <div className="mb-8 max-w-3xl">
        <h1 className="text-2xl sm:text-3xl font-extrabold text-white">
          {t.search.pageTitle}
        </h1>
        <form onSubmit={handleSubmit} className="mt-4 flex gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-neutral-400" />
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
              onChange={(e) => applyKeyword(e.target.value, false, true)}
              placeholder={t.search.searchPlaceholder}
              className="w-full rounded-lg border border-white/15 bg-[#11131A] py-3 pl-11 pr-10 text-base text-white placeholder-neutral-500 outline-none focus:border-white/40 [&::-webkit-search-cancel-button]:appearance-none"
            />
            {input && (
              <button
                type="button"
                onClick={() => {
                  applyKeyword('', false, true);
                  inputRef.current?.focus();
                }}
                aria-label={t.search.clear}
                className="absolute right-3 top-1/2 -translate-y-1/2 rounded p-1 text-neutral-400 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <button
            type="submit"
            className="shrink-0 rounded-lg bg-white px-4 py-3 text-sm font-bold text-black hover:bg-neutral-200 transition cursor-pointer"
          >
            {t.search.submitBtn}
          </button>
        </form>

        {recent.length > 0 && (
          <div className="mt-3.5 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 text-xs font-medium text-neutral-400">
              <Clock className="h-3.5 w-3.5" />
              {t.search.recentLabel}
            </span>
            {recent.map((term) => (
              <div
                key={term}
                className="inline-flex items-center rounded-md border border-white/10 bg-white/[0.04] text-xs text-neutral-200 hover:bg-white/10"
              >
                <button
                  type="button"
                  onClick={() => {
                    applyKeyword(term, true, false);
                    inputRef.current?.blur();
                  }}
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
            <button
              type="button"
              onClick={() => setRecent(clearRecentSearches())}
              className="text-xs text-neutral-500 hover:text-white cursor-pointer"
            >
              {t.search.clearHistory}
            </button>
          </div>
        )}

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-xs text-neutral-500">{t.search.suggestionsLabel}</span>
          {TRENDING_KEYWORDS.map((kw) => (
            <button
              key={kw}
              type="button"
              onClick={() => {
                applyKeyword(kw, true, false);
                inputRef.current?.blur();
              }}
              className="rounded-md border border-white/10 bg-white/[0.04] px-3 py-1 text-xs font-medium text-neutral-300 transition-colors hover:border-white/25 hover:bg-white/10 hover:text-white cursor-pointer"
            >
              {kw}
            </button>
          ))}
        </div>
      </div>

      {!initialQ.trim() ? (
        <section className="space-y-4">
          <h2 className="text-lg sm:text-xl font-bold text-white">
            {t.search.recommendedTitle}
          </h2>
          {loadingRecs ? (
            <BrandLoader variant="section" className="min-h-[40vh]" />
          ) : recommended.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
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
          <p className="mb-4 text-sm text-neutral-400">
            {t.search.foundPrefix} <strong className="text-white">{items.length}</strong>{' '}
            {t.search.foundMiddle} <span className="text-white">"{initialQ}"</span>
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {items.map((movie) => (
              <div key={movie.slug} className="[&>div]:w-full">
                <MovieCard movie={movie} />
              </div>
            ))}
          </div>
          {loading && <BrandLoader variant="page-overlay" />}
        </>
      ) : loading ? (
        <>
          <div className="min-h-[50vh]" />
          <BrandLoader variant="page-overlay" />
        </>
      ) : (
        <div className="rounded-xl border border-white/10 bg-[#11131A] py-14 text-center">
          <p className="text-base font-semibold text-neutral-200">
            {t.search.noResults} "{initialQ}".
          </p>
          <p className="mt-1 text-xs text-neutral-400">{t.search.noResultsHint}</p>
        </div>
      )}
    </main>
  );
}
