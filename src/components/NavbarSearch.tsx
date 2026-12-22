import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { Clock, Play, RotateCcw, Search, TrendingUp, X } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useMovieModal } from '../context/ModalContext';
import { fetchMovieList, getCachedSearchMovies, MOVIE_YEARS, searchMovies } from '../services/kkphim';
import type { MovieItem } from '../types/movie';
import { getBackdropUrl, getPosterUrl } from '../utils/format';
import {
  addRecentSearch,
  clearRecentSearches,
  getRecentSearches,
  removeRecentSearch,
  TRENDING_KEYWORDS,
} from '../utils/recentSearches';

function HighlightMatch({ text, query }: { text: string; query: string }) {
  const trimmed = query.trim();
  if (!trimmed) return <>{text}</>;
  const idx = text.toLowerCase().indexOf(trimmed.toLowerCase());
  if (idx === -1) return <>{text}</>;

  return (
    <>
      {text.slice(0, idx)}
      <mark className="rounded bg-white/20 px-0.5 font-semibold text-white">
        {text.slice(idx, idx + trimmed.length)}
      </mark>
      {text.slice(idx + trimmed.length)}
    </>
  );
}

export function NavbarSearch() {
  const [searchOpen, setSearchOpen] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [isComposing, setIsComposing] = useState(false);
  const [recent, setRecent] = useState<string[]>(() => getRecentSearches());
  const [trendingMovies, setTrendingMovies] = useState<MovieItem[]>([]);
  const [suggestions, setSuggestions] = useState<MovieItem[]>([]);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);
  const [suggestionError, setSuggestionError] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);
  const [activeIdx, setActiveIdx] = useState(-1);
  const [mobileDropdownMaxH, setMobileDropdownMaxH] = useState<number | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const queryRef = useRef(query);
  queryRef.current = query;
  const trendingLoadedRef = useRef(false);
  const ignoreSlashUntilRef = useRef(0);
  const listTouchStartYRef = useRef<number | null>(null);

  const navigate = useNavigate();
  const location = useLocation();
  const { openMovieModal } = useMovieModal();
  const { t } = useLanguage();

  const dismissKeyboard = useCallback(() => {
    inputRef.current?.blur();
    const active = document.activeElement as HTMLElement | null;
    if (
      active &&
      containerRef.current?.contains(active) &&
      typeof active.blur === 'function'
    ) {
      active.blur();
    }
  }, []);

  useEffect(() => {
    setDropdownOpen(false);
    setActiveIdx(-1);
    setSearchOpen(false);
    dismissKeyboard();
  }, [location.pathname, dismissKeyboard]);

  useEffect(() => {
    if (searchOpen) {
      inputRef.current?.focus();
    }
  }, [searchOpen]);

  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) {
        setDropdownOpen(false);
        setActiveIdx(-1);
        dismissKeyboard();
        if (window.innerWidth < 640 || !queryRef.current.trim()) {
          setSearchOpen(false);
        }
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [dismissKeyboard]);

  useEffect(() => {
    if (!searchOpen || !dropdownOpen) {
      setMobileDropdownMaxH(null);
      return;
    }

    let rafId = 0;
    const applyHeight = () => {
      rafId = 0;
      if (window.innerWidth >= 640) {
        setMobileDropdownMaxH((prev) => (prev === null ? prev : null));
        return;
      }
      const vvHeight = window.visualViewport?.height ?? window.innerHeight;
      const next = Math.max(180, Math.floor(vvHeight - 92));
      setMobileDropdownMaxH((prev) => (prev === next ? prev : next));
    };

    const scheduleUpdate = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(applyHeight);
      }
    };

    applyHeight();
    const vv = window.visualViewport;
    vv?.addEventListener('resize', scheduleUpdate);
    vv?.addEventListener('scroll', scheduleUpdate);
    window.addEventListener('resize', scheduleUpdate);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      vv?.removeEventListener('resize', scheduleUpdate);
      vv?.removeEventListener('scroll', scheduleUpdate);
      window.removeEventListener('resize', scheduleUpdate);
    };
  }, [searchOpen, dropdownOpen]);

  useEffect(() => {
    const onGlobalKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable =
        Boolean(target) &&
        (target?.tagName === 'INPUT' ||
          target?.tagName === 'TEXTAREA' ||
          target?.tagName === 'SELECT' ||
          target?.isContentEditable);

      const isCtrlK = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k';
      const isSlash = e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && !isEditable;

      if (!isCtrlK && !isSlash) return;
      e.preventDefault();
      e.stopPropagation();
      if (isSlash) {
        ignoreSlashUntilRef.current = Date.now() + 120;
      }
      setSearchOpen(true);
      setDropdownOpen(true);
      setRecent(getRecentSearches());
      window.requestAnimationFrame(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      });
    };
    window.addEventListener('keydown', onGlobalKeyDown, true);
    return () => window.removeEventListener('keydown', onGlobalKeyDown, true);
  }, []);

  useEffect(() => {
    if (!dropdownOpen || trendingLoadedRef.current) return;
    trendingLoadedRef.current = true;
    let cancelled = false;
    fetchMovieList({ page: 1, limit: 16 })
      .then((res) => {
        if (!cancelled) {
          setTrendingMovies((res.items ?? []).slice(0, 5));
        }
      })
      .catch(() => {
        trendingLoadedRef.current = false;
      });
    return () => {
      cancelled = true;
    };
  }, [dropdownOpen]);

  const trimmedQuery = query.trim();

  const localSingleCharMatches = useMemo(() => {
    if (trimmedQuery.length !== 1) return [];
    const lower = trimmedQuery.toLowerCase();
    return trendingMovies.filter(
      (m) =>
        m.name.toLowerCase().includes(lower) ||
        (m.origin_name && m.origin_name.toLowerCase().includes(lower))
    );
  }, [trimmedQuery, trendingMovies]);

  useEffect(() => {
    setActiveIdx(-1);

    if (!trimmedQuery) {
      setSuggestions([]);
      setLoadingSuggestions(false);
      setSuggestionError(false);
      return;
    }

    if (trimmedQuery.length < 2) {
      setSuggestions([]);
      setLoadingSuggestions(false);
      setSuggestionError(false);
      return;
    }

    if (isComposing) {
      return;
    }

    const cached = getCachedSearchMovies(trimmedQuery, 1, 8);
    if (cached) {
      setSuggestions((cached.items ?? []).slice(0, 6));
      setLoadingSuggestions(false);
      setSuggestionError(false);
      return;
    }

    let cancelled = false;
    const controller = new AbortController();
    setLoadingSuggestions(true);
    setSuggestionError(false);

    const timer = window.setTimeout(() => {
      searchMovies(trimmedQuery, 1, 8, controller.signal)
        .then((res) => {
          if (!cancelled) {
            setSuggestions((res.items ?? []).slice(0, 6));
            setSuggestionError(false);
          }
        })
        .catch((err) => {
          if (cancelled || (err instanceof DOMException && err.name === 'AbortError')) {
            return;
          }
          setSuggestions([]);
          setSuggestionError(true);
        })
        .finally(() => {
          if (!cancelled) {
            setLoadingSuggestions(false);
          }
        });
    }, 240);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [trimmedQuery, isComposing, retryNonce]);

  const visibleMovies = !trimmedQuery
    ? trendingMovies
    : trimmedQuery.length === 1
      ? localSingleCharMatches
      : suggestions;

  const closeSearch = () => {
    setDropdownOpen(false);
    setActiveIdx(-1);
    setSearchOpen(false);
    dismissKeyboard();
  };

  const commitKeywordSearch = (term: string) => {
    const cleaned = term.trim();
    if (!cleaned) return;
    setRecent(addRecentSearch(cleaned));
    setQuery(cleaned);
    closeSearch();
    if (/^(19|20)\d{2}$/.test(cleaned)) {
      navigate(`/search?year=${encodeURIComponent(cleaned)}`);
    } else {
      navigate(`/search?q=${encodeURIComponent(cleaned)}`);
    }
  };

  const commitYearSearch = (year: string) => {
    closeSearch();
    navigate(`/search?year=${encodeURIComponent(year)}`);
  };

  const handleOpenMovie = (movie: MovieItem) => {
    setRecent(addRecentSearch(trimmedQuery || movie.name));
    closeSearch();
    openMovieModal(movie);
  };

  const handleQuickPlay = (e: React.MouseEvent, movie: MovieItem) => {
    e.stopPropagation();
    setRecent(addRecentSearch(trimmedQuery || movie.name));
    closeSearch();
    navigate(`/watch/${movie.slug}`);
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (activeIdx >= 0 && visibleMovies[activeIdx]) {
      handleOpenMovie(visibleMovies[activeIdx]);
      return;
    }
    if (trimmedQuery) {
      commitKeywordSearch(trimmedQuery);
    }
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      setDropdownOpen(false);
      setActiveIdx(-1);
      if (!query.trim()) setSearchOpen(false);
      inputRef.current?.blur();
      return;
    }

    if (e.key === 'ArrowDown') {
      if (visibleMovies.length === 0) return;
      e.preventDefault();
      setDropdownOpen(true);
      setActiveIdx((prev) => (prev + 1) % visibleMovies.length);
      return;
    }

    if (e.key === 'ArrowUp') {
      if (visibleMovies.length === 0) return;
      e.preventDefault();
      setDropdownOpen(true);
      setActiveIdx((prev) => (prev <= 0 ? visibleMovies.length - 1 : prev - 1));
    }
  };

  const handleQueryChange = (val: string) => {
    if (Date.now() < ignoreSlashUntilRef.current && query === '' && val === '/') {
      return;
    }
    setQuery(val);
    setDropdownOpen(true);
  };

  return (
    <>
      {searchOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            aria-hidden="true"
            onPointerDown={(e) => {
              e.preventDefault();
              closeSearch();
            }}
            onClick={closeSearch}
            className="fixed inset-0 z-[39] bg-black/75 sm:hidden"
          />,
          document.body
        )}

      <div ref={containerRef} className="relative">
        <div
          className={
            searchOpen
              ? 'fixed inset-x-0 top-0 z-50 flex min-h-[calc(4rem+env(safe-area-inset-top))] pt-[env(safe-area-inset-top)] items-center gap-2 border-b border-white/10 bg-[#090A0F] px-3 sm:static sm:inset-auto sm:z-auto sm:min-h-0 sm:h-auto sm:border-0 sm:bg-transparent sm:p-0'
              : 'flex items-center'
          }
        >
          <form
            onSubmit={handleFormSubmit}
            className={`flex items-center overflow-hidden rounded-lg transition-[width,border-color,background-color] duration-150 ${
              searchOpen
                ? 'flex-1 sm:flex-none sm:w-56 md:w-64 lg:w-60 xl:w-72 2xl:w-80 border border-white/25 bg-[#12151E]/95 px-2.5 py-1.5 shadow-xl'
                : 'w-9 border border-transparent bg-transparent'
            }`}
          >
            <button
              type="button"
              onClick={() => {
                if (searchOpen && query.trim()) {
                  commitKeywordSearch(query);
                } else if (searchOpen) {
                  closeSearch();
                } else {
                  setSearchOpen(true);
                  setDropdownOpen(true);
                  setRecent(getRecentSearches());
                  inputRef.current?.focus();
                }
              }}
              aria-label={t.search.ariaOpen}
              title={searchOpen ? t.search.ariaOpen : `${t.search.ariaOpen} (Ctrl+K / /)`}
              className="flex h-7 w-7 shrink-0 items-center justify-center text-neutral-200 hover:text-white cursor-pointer"
            >
              <Search className="h-5 w-5" />
              {!searchOpen && (
                <span className="hidden xl:inline-flex items-center rounded border border-white/15 bg-white/[0.04] px-1.5 py-0.5 text-[10px] font-semibold text-neutral-400">
                  /
                </span>
              )}
            </button>

            <input
              ref={inputRef}
              type="search"
              inputMode="search"
              enterKeyHint="search"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              value={query}
              onFocus={() => {
                setRecent(getRecentSearches());
                setDropdownOpen(true);
              }}
              onCompositionStart={() => setIsComposing(true)}
              onCompositionEnd={(e) => {
                setIsComposing(false);
                setQuery(e.currentTarget.value);
              }}
              onKeyDown={handleInputKeyDown}
              onChange={(e) => handleQueryChange(e.target.value)}
              placeholder={t.search.inputPlaceholder}
              aria-label={t.search.inputAria}
              className={`ml-1.5 min-w-0 w-full appearance-none [-webkit-appearance:none] bg-transparent text-base sm:text-sm text-white placeholder-neutral-500 outline-none [&::-webkit-search-cancel-button]:appearance-none ${
                searchOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'
              }`}
            />

            {searchOpen && loadingSuggestions && (
              <span
                aria-hidden="true"
                className="ml-1 h-3.5 w-3.5 shrink-0 rounded-full border-2 border-white/25 border-t-white animate-spin"
              />
            )}

            {searchOpen && query && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setSuggestionError(false);
                  setDropdownOpen(true);
                  inputRef.current?.focus();
                }}
                aria-label={t.search.clear}
                className="ml-1 shrink-0 text-neutral-400 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </form>

          {searchOpen && (
            <button
              type="button"
              onClick={closeSearch}
              className="shrink-0 rounded-md px-2 py-1.5 text-xs font-semibold text-neutral-300 hover:bg-white/10 hover:text-white sm:hidden cursor-pointer"
            >
              {t.search.close}
            </button>
          )}
        </div>

        {searchOpen && dropdownOpen && (
          <div
            role="listbox"
            aria-label={t.search.listboxAria}
            style={mobileDropdownMaxH ? { maxHeight: `${mobileDropdownMaxH}px` } : undefined}
            className="fixed inset-x-2.5 top-[calc(4.5rem+env(safe-area-inset-top))] z-50 flex max-h-[calc(100dvh-5.25rem-env(safe-area-inset-top))] flex-col overflow-hidden rounded-xl border border-white/12 bg-[#12151E] shadow-[0_24px_60px_rgba(0,0,0,0.9)] animate-fadeIn sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[min(calc(100vw-6rem),420px)] lg:w-[420px] sm:max-h-[min(78vh,600px)]"
          >
            {!trimmedQuery ? (
              <div
                onTouchStart={(e) => {
                  listTouchStartYRef.current = e.touches[0]?.clientY ?? null;
                }}
                onTouchMove={(e) => {
                  const startY = listTouchStartYRef.current;
                  const curY = e.touches[0]?.clientY;
                  if (startY !== null && curY !== undefined && Math.abs(curY - startY) > 8) {
                    listTouchStartYRef.current = null;
                    dismissKeyboard();
                  }
                }}
                className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3.5 space-y-4"
              >
                {recent.length > 0 && (
                  <div>
                    <div className="mb-2 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
                      <span className="inline-flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5 text-neutral-400" />
                        {t.search.recentTitle}
                      </span>
                      <button
                        type="button"
                        onClick={() => setRecent(clearRecentSearches())}
                        className="text-[11px] font-medium normal-case text-neutral-400 hover:text-white cursor-pointer"
                      >
                        {t.search.clearAll}
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {recent.map((term) => (
                        <div
                          key={term}
                          className="inline-flex max-w-full items-center rounded-md border border-white/10 bg-white/[0.04] text-xs text-neutral-200 hover:border-white/25 hover:bg-white/[0.08]"
                        >
                          <button
                            type="button"
                            onClick={() => commitKeywordSearch(term)}
                            className="truncate py-1 pl-2.5 pr-1.5 font-medium cursor-pointer"
                          >
                            {term}
                          </button>
                          <button
                            type="button"
                            onClick={() => setRecent(removeRecentSearch(term))}
                            aria-label={`${t.search.removePrefix} "${term}" ${t.search.fromHistorySuffix}`}
                            className="shrink-0 pr-2 py-1 text-neutral-400 hover:text-white cursor-pointer"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div>
                  <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
                    {t.search.trendingTitle}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {TRENDING_KEYWORDS.slice(0, 8).map((kw) => (
                      <button
                        key={kw}
                        type="button"
                        onClick={() => commitKeywordSearch(kw)}
                        className="max-w-full truncate rounded-md border border-white/10 bg-white/[0.04] px-2.5 py-1 text-xs font-medium text-neutral-200 transition-colors hover:border-white/25 hover:bg-white/10 hover:text-white cursor-pointer"
                      >
                        {kw}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
                    {t.search.byYearTitle}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {MOVIE_YEARS.slice(0, 8).map((y) => (
                      <button
                        key={y}
                        type="button"
                        onClick={() => commitYearSearch(y)}
                        className="rounded-md border border-white/10 bg-white/[0.04] px-2.5 py-1 text-xs font-semibold text-neutral-200 transition-colors hover:border-white/25 hover:bg-white/10 hover:text-white cursor-pointer"
                      >
                        {y}
                      </button>
                    ))}
                  </div>
                </div>

                {trendingMovies.length > 0 && (
                  <div>
                    <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
                      <TrendingUp className="h-3.5 w-3.5 text-neutral-400" />
                      <span>{t.search.popularNow}</span>
                    </div>
                    <div className="space-y-1">
                      {trendingMovies.map((movie, idx) => {
                        const thumb = getPosterUrl(movie) || getBackdropUrl(movie);
                        const highlighted = idx === activeIdx;
                        return (
                          <div
                            key={movie.slug}
                            role="option"
                            aria-selected={highlighted}
                            onClick={() => handleOpenMovie(movie)}
                            className={`group flex items-center gap-2.5 sm:gap-3 rounded-lg p-1.5 transition-colors cursor-pointer ${
                              highlighted ? 'bg-white/10' : 'hover:bg-white/[0.06]'
                            }`}
                          >
                            <div className="h-12 w-9 sm:h-14 sm:w-10 shrink-0 overflow-hidden rounded bg-[#181B24]">
                              {thumb && (
                                <img
                                  src={thumb}
                                  alt={movie.name}
                                  loading="lazy"
                                  className="h-full w-full object-cover"
                                />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-semibold text-white">
                                {movie.name}
                              </p>
                              <p className="truncate text-xs text-neutral-400">
                                {[movie.year, movie.quality, movie.episode_current]
                                  .filter(Boolean)
                                  .join(' • ')}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={(e) => handleQuickPlay(e, movie)}
                              aria-label={`${t.search.playPrefix} ${movie.name}`}
                              title={t.search.watchNow}
                              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-white opacity-80 transition group-hover:bg-white group-hover:text-black group-hover:opacity-100 cursor-pointer"
                            >
                              <Play className="h-3.5 w-3.5 fill-current translate-x-[0.5px]" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex min-h-0 flex-1 flex-col">
                <div
                  onTouchStart={(e) => {
                    listTouchStartYRef.current = e.touches[0]?.clientY ?? null;
                  }}
                  onTouchMove={(e) => {
                    const startY = listTouchStartYRef.current;
                    const curY = e.touches[0]?.clientY;
                    if (startY !== null && curY !== undefined && Math.abs(curY - startY) > 8) {
                      listTouchStartYRef.current = null;
                      dismissKeyboard();
                    }
                  }}
                  className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2.5"
                >
                  {trimmedQuery.length === 1 ? (
                    localSingleCharMatches.length > 0 ? (
                      <div className="space-y-1">
                        {localSingleCharMatches.map((movie, idx) => {
                          const thumb = getPosterUrl(movie) || getBackdropUrl(movie);
                          const highlighted = idx === activeIdx;
                          return (
                            <div
                              key={movie.slug}
                              role="option"
                              aria-selected={highlighted}
                              onClick={() => handleOpenMovie(movie)}
                              className={`group flex items-center gap-2.5 sm:gap-3 rounded-lg p-1.5 transition-colors cursor-pointer ${
                                highlighted ? 'bg-white/10' : 'hover:bg-white/[0.06]'
                              }`}
                            >
                              <div className="h-12 w-9 sm:h-14 sm:w-10 shrink-0 overflow-hidden rounded bg-[#181B24]">
                                {thumb && (
                                  <img
                                    src={thumb}
                                    alt={movie.name}
                                    loading="lazy"
                                    className="h-full w-full object-cover"
                                  />
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-semibold text-white">
                                  <HighlightMatch text={movie.name} query={trimmedQuery} />
                                </p>
                                <p className="mt-0.5 truncate text-[11px] font-medium text-neutral-400">
                                  {[movie.year, movie.quality, movie.episode_current]
                                    .filter(Boolean)
                                    .join(' • ')}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={(e) => handleQuickPlay(e, movie)}
                                aria-label={`${t.search.playPrefix} ${movie.name}`}
                                title={t.search.watchNow}
                                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-white opacity-80 transition group-hover:bg-white group-hover:text-black group-hover:opacity-100 cursor-pointer"
                              >
                                <Play className="h-3.5 w-3.5 fill-current translate-x-[0.5px]" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="py-7 px-3 text-center text-xs text-neutral-400">
                        {t.search.minCharsHint}
                      </div>
                    )
                  ) : loadingSuggestions && suggestions.length === 0 ? (
                    <div className="space-y-2 p-1">
                      {Array.from({ length: 4 }).map((_, i) => (
                        <div key={i} className="flex items-center gap-2.5 sm:gap-3 p-1">
                          <div className="h-12 w-9 sm:h-14 sm:w-10 shrink-0 rounded skeleton-shimmer" />
                          <div className="flex-1 space-y-2">
                            <div className="h-3.5 w-3/4 rounded skeleton-shimmer" />
                            <div className="h-3 w-1/2 rounded skeleton-shimmer" />
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : suggestionError ? (
                    <div className="flex flex-col items-center gap-2.5 py-7 px-3 text-center">
                      <p className="text-xs text-neutral-300">{t.search.loadFailed}</p>
                      <button
                        type="button"
                        onClick={() => setRetryNonce((n) => n + 1)}
                        className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20 cursor-pointer"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>{t.search.retry}</span>
                      </button>
                    </div>
                  ) : !loadingSuggestions && suggestions.length === 0 ? (
                    <div className="py-8 text-center text-xs text-neutral-400">
                      {t.search.emptyQuickSuggestions}{' '}
                      <span className="font-semibold text-white">"{trimmedQuery}"</span>.
                    </div>
                  ) : (
                    <div
                      className={`space-y-1 transition-opacity duration-150 ${
                        loadingSuggestions ? 'opacity-60' : 'opacity-100'
                      }`}
                    >
                      {suggestions.map((movie, idx) => {
                        const thumb = getPosterUrl(movie) || getBackdropUrl(movie);
                        const highlighted = idx === activeIdx;
                        return (
                          <div
                            key={movie.slug}
                            role="option"
                            aria-selected={highlighted}
                            onClick={() => handleOpenMovie(movie)}
                            className={`group flex items-center gap-2.5 sm:gap-3 rounded-lg p-1.5 transition-colors cursor-pointer ${
                              highlighted ? 'bg-white/10' : 'hover:bg-white/[0.06]'
                            }`}
                          >
                            <div className="h-12 w-9 sm:h-14 sm:w-10 shrink-0 overflow-hidden rounded bg-[#181B24]">
                              {thumb && (
                                <img
                                  src={thumb}
                                  alt={movie.name}
                                  loading="lazy"
                                  className="h-full w-full object-cover"
                                />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-semibold text-white">
                                <HighlightMatch text={movie.name} query={trimmedQuery} />
                              </p>
                              {movie.origin_name &&
                                movie.origin_name.trim().toLowerCase() !==
                                  movie.name.trim().toLowerCase() && (
                                  <p className="truncate text-xs text-neutral-400">
                                    <HighlightMatch text={movie.origin_name} query={trimmedQuery} />
                                  </p>
                                )}
                              <p className="mt-0.5 truncate text-[11px] font-medium text-neutral-400">
                                {[movie.year, movie.quality, movie.episode_current]
                                  .filter(Boolean)
                                  .join(' • ')}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={(e) => handleQuickPlay(e, movie)}
                              aria-label={`${t.search.playPrefix} ${movie.name}`}
                              title={t.search.watchNow}
                              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-white opacity-80 transition group-hover:bg-white group-hover:text-black group-hover:opacity-100 cursor-pointer"
                            >
                              <Play className="h-3.5 w-3.5 fill-current translate-x-[0.5px]" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => commitKeywordSearch(trimmedQuery)}
                  className="flex shrink-0 items-center justify-center gap-2 border-t border-white/10 bg-white/[0.03] px-4 py-2.5 text-xs font-semibold text-neutral-200 transition-colors hover:bg-white hover:text-black cursor-pointer"
                >
                  <Search className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">
                    {t.search.viewAllResults} "{trimmedQuery}"
                  </span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </>
  );
}
