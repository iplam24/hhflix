import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Clock, Play, Search, Sparkles, TrendingUp, X } from 'lucide-react';
import { useMovieModal } from '../context/ModalContext';
import { fetchMovieList, searchMovies } from '../services/kkphim';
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
      <mark className="rounded bg-emerald-400/25 px-0.5 font-bold text-cyan-200">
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
  const [recent, setRecent] = useState<string[]>(() => getRecentSearches());
  const [trendingMovies, setTrendingMovies] = useState<MovieItem[]>([]);
  const [suggestions, setSuggestions] = useState<MovieItem[]>([]);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);
  const [activeIdx, setActiveIdx] = useState(-1);

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const trendingLoadedRef = useRef(false);

  const navigate = useNavigate();
  const location = useLocation();
  const { openMovieModal } = useMovieModal();

  // Close dropdown on route change
  useEffect(() => {
    setDropdownOpen(false);
    setActiveIdx(-1);
  }, [location.pathname, location.search]);

  // Focus input when opened
  useEffect(() => {
    if (searchOpen) {
      inputRef.current?.focus();
    }
  }, [searchOpen]);

  // Outside click closes dropdown & collapses empty search input
  useEffect(() => {
    const onMouseDown = (e: MouseEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) {
        setDropdownOpen(false);
        setActiveIdx(-1);
        if (!query.trim()) {
          setSearchOpen(false);
        }
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    return () => document.removeEventListener('mousedown', onMouseDown);
  }, [query]);

  // Fetch trending movies once when search dropdown first opens
  useEffect(() => {
    if (!dropdownOpen || trendingLoadedRef.current) return;
    trendingLoadedRef.current = true;
    let cancelled = false;
    fetchMovieList({ page: 1, limit: 6 })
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

  // Debounced live search suggestions
  useEffect(() => {
    const trimmed = query.trim();
    setActiveIdx(-1);

    if (!trimmed) {
      setSuggestions([]);
      setLoadingSuggestions(false);
      return;
    }

    let cancelled = false;
    setLoadingSuggestions(true);

    const timer = window.setTimeout(() => {
      searchMovies(trimmed, 1, 8)
        .then((res) => {
          if (!cancelled) {
            setSuggestions((res.items ?? []).slice(0, 6));
          }
        })
        .catch(() => {
          if (!cancelled) {
            setSuggestions([]);
          }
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
    };
  }, [query]);

  const trimmedQuery = query.trim();
  const visibleMovies = trimmedQuery ? suggestions : trendingMovies;

  const commitKeywordSearch = (term: string) => {
    const cleaned = term.trim();
    if (!cleaned) return;
    setRecent(addRecentSearch(cleaned));
    setQuery(cleaned);
    setDropdownOpen(false);
    setActiveIdx(-1);
    navigate(`/search?q=${encodeURIComponent(cleaned)}`);
  };

  const handleOpenMovie = (movie: MovieItem) => {
    setRecent(addRecentSearch(trimmedQuery || movie.name));
    setDropdownOpen(false);
    setActiveIdx(-1);
    openMovieModal(movie);
  };

  const handleQuickPlay = (e: React.MouseEvent, movie: MovieItem) => {
    e.stopPropagation();
    setRecent(addRecentSearch(trimmedQuery || movie.name));
    setDropdownOpen(false);
    setActiveIdx(-1);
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
    setQuery(val);
    setDropdownOpen(true);
    if (location.pathname === '/search') {
      navigate(val.trim() ? `/search?q=${encodeURIComponent(val.trim())}` : '/search', {
        replace: true,
      });
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <form
        onSubmit={handleFormSubmit}
        className={`flex items-center overflow-hidden rounded-full transition-all duration-300 ${
          searchOpen
            ? 'w-56 sm:w-80 border border-cyan-400/45 bg-[#0B1320]/95 px-3 py-1.5 shadow-[0_0_20px_rgba(6,182,212,0.18)]'
            : 'w-9 border border-transparent bg-transparent'
        }`}
      >
        <button
          type="button"
          onClick={() => {
            if (searchOpen && !query.trim()) {
              setSearchOpen(false);
              setDropdownOpen(false);
            } else {
              setSearchOpen(true);
              setDropdownOpen(true);
              setRecent(getRecentSearches());
              inputRef.current?.focus();
            }
          }}
          aria-label="Tìm kiếm phim"
          className="flex h-7 w-7 shrink-0 items-center justify-center text-white hover:text-neutral-300 cursor-pointer"
        >
          <Search className="h-5 w-5" />
        </button>

        <input
          ref={inputRef}
          type="text"
          value={query}
          onFocus={() => {
            setRecent(getRecentSearches());
            setDropdownOpen(true);
          }}
          onKeyDown={handleInputKeyDown}
          onChange={(e) => handleQueryChange(e.target.value)}
          placeholder="Tìm phim, thể loại, hoạt hình..."
          aria-label="Ô nhập từ khóa tìm kiếm"
          className={`ml-1.5 w-full bg-transparent text-sm text-white placeholder-neutral-400 outline-none ${
            searchOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        />

        {searchOpen && query && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setDropdownOpen(true);
              inputRef.current?.focus();
            }}
            aria-label="Xóa từ khóa"
            className="ml-1 text-neutral-400 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </form>

      {/* Live Search Suggestions Dropdown */}
      {searchOpen && dropdownOpen && (
        <div
          role="listbox"
          aria-label="Gợi ý tìm kiếm phim"
          className="absolute right-0 top-full mt-2 w-[min(92vw,420px)] overflow-hidden rounded-2xl border border-cyan-400/20 bg-[#0B1320]/98 shadow-[0_24px_60px_rgba(0,0,0,0.92),0_0_28px_rgba(6,182,212,0.12)] backdrop-blur-xl z-50 animate-fadeIn"
        >
          {!trimmedQuery ? (
            <div className="max-h-[75vh] overflow-y-auto p-3.5 space-y-4">
              {recent.length > 0 && (
                <div>
                  <div className="mb-2 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5 text-neutral-400" />
                      Tìm kiếm gần đây
                    </span>
                    <button
                      type="button"
                      onClick={() => setRecent(clearRecentSearches())}
                      className="text-[11px] font-semibold normal-case text-neutral-400 hover:text-white cursor-pointer"
                    >
                      Xóa tất cả
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {recent.map((term) => (
                      <div
                        key={term}
                        className="inline-flex items-center rounded-full border border-white/15 bg-white/5 text-xs text-neutral-200 hover:border-white/30 hover:bg-white/10"
                      >
                        <button
                          type="button"
                          onClick={() => commitKeywordSearch(term)}
                          className="py-1 pl-2.5 pr-1.5 font-medium cursor-pointer"
                        >
                          {term}
                        </button>
                        <button
                          type="button"
                          onClick={() => setRecent(removeRecentSearch(term))}
                          aria-label={`Xóa "${term}" khỏi lịch sử`}
                          className="pr-2 py-1 text-neutral-400 hover:text-white cursor-pointer"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <div className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                  <Sparkles className="h-3.5 w-3.5 text-cyan-400" />
                  <span>Gợi ý nổi bật</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {TRENDING_KEYWORDS.slice(0, 8).map((kw) => (
                    <button
                      key={kw}
                      type="button"
                      onClick={() => commitKeywordSearch(kw)}
                      className="rounded-full border border-cyan-400/20 bg-white/5 px-2.5 py-1 text-xs font-medium text-neutral-200 transition-colors hover:border-emerald-400/60 hover:bg-emerald-500/15 hover:text-white cursor-pointer"
                    >
                      {kw}
                    </button>
                  ))}
                </div>
              </div>

              {trendingMovies.length > 0 && (
                <div>
                  <div className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                    <TrendingUp className="h-3.5 w-3.5 text-emerald-400" />
                    <span>Đang thịnh hành</span>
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
                          className={`group flex items-center gap-3 rounded-lg p-1.5 transition-colors cursor-pointer ${
                            highlighted ? 'bg-white/15' : 'hover:bg-white/10'
                          }`}
                        >
                          <div className="h-12 w-9 shrink-0 overflow-hidden rounded bg-neutral-800">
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
                            aria-label={`Phát ${movie.name}`}
                            title="Xem ngay"
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-white opacity-80 transition group-hover:bg-gradient-to-r group-hover:from-emerald-400 group-hover:to-cyan-400 group-hover:text-slate-950 group-hover:opacity-100 cursor-pointer"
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
            <div className="flex flex-col">
              <div className="max-h-[65vh] overflow-y-auto p-2.5">
                {loadingSuggestions ? (
                  <div className="space-y-2 p-1">
                    {Array.from({ length: 4 }).map((_, i) => (
                      <div key={i} className="flex items-center gap-3 p-1">
                        <div className="h-14 w-10 shrink-0 rounded skeleton-shimmer" />
                        <div className="flex-1 space-y-2">
                          <div className="h-3.5 w-3/4 rounded skeleton-shimmer" />
                          <div className="h-3 w-1/2 rounded skeleton-shimmer" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : suggestions.length === 0 ? (
                  <div className="py-8 text-center text-xs text-neutral-400">
                    Không tìm thấy gợi ý nhanh cho{' '}
                    <span className="font-semibold text-white">"{trimmedQuery}"</span>.
                  </div>
                ) : (
                  <div className="space-y-1">
                    {suggestions.map((movie, idx) => {
                      const thumb = getPosterUrl(movie) || getBackdropUrl(movie);
                      const highlighted = idx === activeIdx;
                      return (
                        <div
                          key={movie.slug}
                          role="option"
                          aria-selected={highlighted}
                          onClick={() => handleOpenMovie(movie)}
                          className={`group flex items-center gap-3 rounded-lg p-1.5 transition-colors cursor-pointer ${
                            highlighted ? 'bg-white/15' : 'hover:bg-white/10'
                          }`}
                        >
                          <div className="h-14 w-10 shrink-0 overflow-hidden rounded bg-neutral-800">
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
                            {movie.origin_name && (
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
                            aria-label={`Phát ${movie.name}`}
                            title="Xem ngay"
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-white opacity-80 transition group-hover:bg-gradient-to-r group-hover:from-emerald-400 group-hover:to-cyan-400 group-hover:text-slate-950 group-hover:opacity-100 cursor-pointer"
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
                className="flex items-center justify-center gap-2 border-t border-cyan-400/15 bg-white/[0.03] px-4 py-2.5 text-xs font-semibold text-neutral-200 transition-colors hover:bg-gradient-to-r hover:from-emerald-500 hover:to-cyan-500 hover:text-slate-950 cursor-pointer"
              >
                <Search className="h-3.5 w-3.5" />
                <span className="truncate">
                  Xem tất cả kết quả cho "{trimmedQuery}"
                </span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
