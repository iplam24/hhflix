import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { Check, ChevronDown, Globe, Search, X } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { MOVIE_COUNTRIES } from '../services/kkphim';

interface CountryPickerProps {
  value: string;
  onChange: (slug: string) => void;
  ariaLabel: string;
}

function normalizeVi(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

const COUNTRY_LETTERS = Array.from(
  new Set(
    MOVIE_COUNTRIES.map((c) => normalizeVi(c.label).charAt(0).toUpperCase()).filter(Boolean)
  )
).sort();

export function CountryPicker({ value, onChange, ariaLabel }: CountryPickerProps) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeLetter, setActiveLetter] = useState('');
  const [highlightIndex, setHighlightIndex] = useState(0);

  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const selectedLabel = useMemo(
    () => MOVIE_COUNTRIES.find((c) => c.slug === value)?.label || t.browse.allCountries,
    [value, t.browse.allCountries]
  );

  const filteredCountries = useMemo(() => {
    const cleanQuery = normalizeVi(query);
    if (cleanQuery) {
      const startsWith: typeof MOVIE_COUNTRIES = [];
      const contains: typeof MOVIE_COUNTRIES = [];
      for (const c of MOVIE_COUNTRIES) {
        const normLabel = normalizeVi(c.label);
        const normSlug = c.slug.replace(/-/g, ' ');
        if (normLabel.startsWith(cleanQuery) || normSlug.startsWith(cleanQuery)) {
          startsWith.push(c);
        } else if (normLabel.includes(cleanQuery) || normSlug.includes(cleanQuery)) {
          contains.push(c);
        }
      }
      return [...startsWith, ...contains];
    }

    if (activeLetter) {
      const target = activeLetter.toLowerCase();
      return MOVIE_COUNTRIES.filter(
        (c) => normalizeVi(c.label).charAt(0) === target
      );
    }

    return MOVIE_COUNTRIES;
  }, [query, activeLetter]);

  const flatOptions = useMemo(() => {
    const showAllItem = !query.trim() && !activeLetter;
    return [
      ...(showAllItem ? [{ slug: '', label: t.browse.allCountries }] : []),
      ...filteredCountries,
    ];
  }, [query, activeLetter, filteredCountries, t.browse.allCountries]);

  useEffect(() => {
    setHighlightIndex(0);
  }, [query, activeLetter, open]);

  useEffect(() => {
    if (!open) return;
    const rafId = window.requestAnimationFrame(() => {
      searchInputRef.current?.focus();
    });
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onWindowKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onWindowKey);
    return () => {
      window.cancelAnimationFrame(rafId);
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onWindowKey);
    };
  }, [open]);

  const handleSelect = (slug: string) => {
    onChange(slug);
    setOpen(false);
    setQuery('');
    setActiveLetter('');
  };

  const handleTriggerKeyDown = (e: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^[a-zA-ZÀ-ỹđĐ]$/.test(e.key)) {
      e.preventDefault();
      setActiveLetter('');
      setQuery(normalizeVi(e.key));
      setOpen(true);
    }
  };

  const handleInputKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (flatOptions.length > 0) {
        setHighlightIndex((i) => (i + 1) % flatOptions.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (flatOptions.length > 0) {
        setHighlightIndex((i) => (i - 1 + flatOptions.length) % flatOptions.length);
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = flatOptions[highlightIndex];
      if (target) {
        handleSelect(target.slug);
      }
    }
  };

  return (
    <div ref={containerRef} className="relative w-full sm:w-auto">
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={() => {
          setOpen((v) => {
            const next = !v;
            if (next) {
              setQuery('');
              setActiveLetter('');
            }
            return next;
          });
        }}
        onKeyDown={handleTriggerKeyDown}
        className={`flex w-full sm:w-auto items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs sm:text-sm transition outline-none cursor-pointer ${
          value
            ? 'border-sky-400/45 bg-sky-500/10 text-white font-semibold'
            : 'border-white/15 bg-[#11131A] text-white hover:border-white/30'
        }`}
      >
        <span className="inline-flex items-center gap-1.5 truncate">
          <Globe className={`h-3.5 w-3.5 shrink-0 ${value ? 'text-sky-400' : 'text-neutral-400'}`} />
          <span className="truncate">{selectedLabel}</span>
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-neutral-400 transition-transform ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label={ariaLabel}
          className="fixed inset-x-3 top-24 z-50 rounded-xl border border-white/15 bg-[#11131A] p-3 shadow-2xl sm:absolute sm:inset-x-auto sm:top-full sm:right-0 sm:mt-2 sm:w-[370px] animate-fadeIn"
        >
          {/* Search input */}
          <div className="relative mb-2.5">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400" />
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                if (activeLetter) setActiveLetter('');
              }}
              onKeyDown={handleInputKeyDown}
              placeholder={t.browse.countrySearchPlaceholder}
              className="w-full rounded-lg border border-white/15 bg-black/45 py-2 pr-8 pl-8 text-xs sm:text-sm text-white placeholder-neutral-500 outline-none focus:border-white/40 select-text"
            />
            {(query || activeLetter) && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setActiveLetter('');
                  searchInputRef.current?.focus();
                }}
                aria-label={t.search.clear}
                className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1 text-neutral-400 hover:text-white cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* A-Z quick letter bar */}
          <div className="mb-2.5 border-b border-white/10 pb-2.5">
            <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-neutral-400">
              {t.browse.countryQuickLetter}
            </p>
            <div className="flex flex-wrap gap-1">
              <button
                type="button"
                onClick={() => {
                  setActiveLetter('');
                  setQuery('');
                }}
                className={`rounded px-2 py-1 text-[11px] font-bold transition cursor-pointer ${
                  !activeLetter && !query
                    ? 'bg-white text-black'
                    : 'bg-white/[0.06] text-neutral-300 hover:bg-white/15 hover:text-white'
                }`}
              >
                {t.browse.all}
              </button>
              {COUNTRY_LETTERS.map((letter) => {
                const isSelectedLetter = activeLetter === letter && !query;
                return (
                  <button
                    key={letter}
                    type="button"
                    onClick={() => {
                      setQuery('');
                      setActiveLetter((prev) => (prev === letter ? '' : letter));
                    }}
                    className={`min-w-[26px] rounded px-1.5 py-1 text-center text-[11px] font-bold transition cursor-pointer ${
                      isSelectedLetter
                        ? 'bg-sky-400 text-black'
                        : 'bg-white/[0.06] text-neutral-300 hover:bg-white/15 hover:text-white'
                    }`}
                  >
                    {letter}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Country list */}
          {flatOptions.length === 0 ? (
            <p className="py-6 text-center text-xs text-neutral-400">
              {t.browse.countryNoMatch}
            </p>
          ) : (
            <div className="grid max-h-60 grid-cols-2 gap-1 overflow-y-auto pr-1">
              {flatOptions.map((item, idx) => {
                const isCurrent = value === item.slug;
                const isHighlighted = idx === highlightIndex;
                return (
                  <button
                    key={item.slug || 'all'}
                    type="button"
                    role="option"
                    aria-selected={isCurrent}
                    onMouseEnter={() => setHighlightIndex(idx)}
                    onClick={() => handleSelect(item.slug)}
                    className={`flex items-center justify-between gap-1.5 rounded-lg px-2.5 py-1.5 text-left text-xs transition cursor-pointer ${
                      isCurrent
                        ? 'bg-white text-black font-bold'
                        : isHighlighted
                          ? 'bg-white/15 text-white font-semibold'
                          : 'text-neutral-200 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <span className="truncate">{item.label}</span>
                    {isCurrent && <Check className="h-3.5 w-3.5 shrink-0" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
