import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { MovieDetail, MovieItem, SavedMovie, WatchProgress } from '../types/movie';
import {
  WATCH_STATS_KEY,
  accumulateWatchTime,
  createEmptyWatchStats,
  readWatchStats,
  writeWatchStats,
  type WatchStatsData,
} from '../utils/watchStats';

const MY_LIST_KEY = 'hhflix_my_list';
const HISTORY_KEY = 'hhflix_watch_history';
const WATCHED_EPISODES_KEY = 'hhflix_watched_episodes';
const MAX_HISTORY_ITEMS = 30;
const MAX_WATCHED_MOVIES = 200;
const MAX_WATCHED_EPISODES_PER_MOVIE = 500;

type WatchedMap = Record<string, string[]>;

function readWatchedMap(): WatchedMap {
  try {
    const raw = localStorage.getItem(WATCHED_EPISODES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const clean: WatchedMap = {};
    for (const [slug, eps] of Object.entries(parsed as Record<string, unknown>)) {
      if (Array.isArray(eps)) {
        clean[slug] = eps.filter((e): e is string => typeof e === 'string');
      }
    }
    return clean;
  } catch {
    return {};
  }
}

function writeWatchedMap(map: WatchedMap) {
  try {
    localStorage.setItem(WATCHED_EPISODES_KEY, JSON.stringify(map));
  } catch {
    // Ignore quota errors
  }
}

function readStorage<T>(key: string): T[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function writeStorage<T>(key: string, items: T[]) {
  try {
    localStorage.setItem(key, JSON.stringify(items));
  } catch {
    // Ignore quota errors
  }
}

type SavedMovieInput = Pick<
  MovieItem,
  | 'slug'
  | 'name'
  | 'origin_name'
  | 'thumb_url'
  | 'poster_url'
  | 'year'
  | 'quality'
  | 'episode_current'
  | 'lang'
>;

interface LibraryContextValue {
  myList: SavedMovie[];
  isInMyList: (slug: string) => boolean;
  toggleMyList: (movie: SavedMovieInput) => boolean;
  removeFromMyList: (slug: string) => void;
  history: WatchProgress[];
  saveProgress: (entry: Omit<WatchProgress, 'updatedAt'>) => void;
  getProgress: (slug: string) => WatchProgress | undefined;
  removeProgress: (slug: string) => void;
  clearHistory: () => void;
  markEpisodeWatched: (movieSlug: string, episodeSlug: string) => void;
  getWatchedEpisodes: (movieSlug: string) => Set<string>;
  watchStats: WatchStatsData;
  recordWatchTime: (
    deltaSeconds: number,
    movie: Pick<
      MovieDetail,
      | 'slug'
      | 'name'
      | 'origin_name'
      | 'thumb_url'
      | 'poster_url'
      | 'type'
      | 'episode_total'
      | 'category'
      | 'country'
    >
  ) => void;
  clearWatchStats: () => void;
  totalWatchedEpisodes: number;
}

const LibraryContext = createContext<LibraryContextValue | null>(null);

export function LibraryProvider({ children }: { children: ReactNode }) {
  const [myList, setMyList] = useState<SavedMovie[]>(() => readStorage<SavedMovie>(MY_LIST_KEY));
  const [history, setHistory] = useState<WatchProgress[]>(() =>
    readStorage<WatchProgress>(HISTORY_KEY)
  );
  const [watchedMap, setWatchedMap] = useState<WatchedMap>(() => readWatchedMap());
  const [watchStats, setWatchStats] = useState<WatchStatsData>(() => readWatchStats());

  // Sync only across external tabs via a single window listener
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === MY_LIST_KEY) setMyList(readStorage<SavedMovie>(MY_LIST_KEY));
      else if (e.key === HISTORY_KEY) setHistory(readStorage<WatchProgress>(HISTORY_KEY));
      else if (e.key === WATCHED_EPISODES_KEY) setWatchedMap(readWatchedMap());
      else if (e.key === WATCH_STATS_KEY) setWatchStats(readWatchStats());
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const myListSlugSet = useMemo(() => new Set(myList.map((m) => m.slug)), [myList]);
  const historyMap = useMemo(() => new Map(history.map((h) => [h.slug, h])), [history]);

  const isInMyList = useCallback(
    (slug: string) => myListSlugSet.has(slug),
    [myListSlugSet]
  );

  const toggleMyList = useCallback((movie: SavedMovieInput) => {
    let added = false;
    setMyList((prev) => {
      const exists = prev.some((item) => item.slug === movie.slug);
      added = !exists;
      const next = exists
        ? prev.filter((item) => item.slug !== movie.slug)
        : [
            {
              slug: movie.slug,
              name: movie.name,
              origin_name: movie.origin_name,
              thumb_url: movie.thumb_url,
              poster_url: movie.poster_url,
              year: movie.year,
              quality: movie.quality,
              episode_current: movie.episode_current,
              lang: movie.lang,
              addedAt: Date.now(),
            },
            ...prev,
          ];
      writeStorage(MY_LIST_KEY, next);
      return next;
    });
    return added;
  }, []);

  const removeFromMyList = useCallback((slug: string) => {
    setMyList((prev) => {
      const next = prev.filter((item) => item.slug !== slug);
      writeStorage(MY_LIST_KEY, next);
      return next;
    });
  }, []);

  const markEpisodeWatched = useCallback((movieSlug: string, episodeSlug: string) => {
    if (!movieSlug || !episodeSlug) return;
    setWatchedMap((prev) => {
      const existing = prev[movieSlug] ?? [];
      if (existing.includes(episodeSlug)) return prev;

      const updatedEps = [...existing, episodeSlug].slice(-MAX_WATCHED_EPISODES_PER_MOVIE);
      const next: WatchedMap = { ...prev };
      delete next[movieSlug];
      next[movieSlug] = updatedEps;

      const keys = Object.keys(next);
      if (keys.length > MAX_WATCHED_MOVIES) {
        const excess = keys.length - MAX_WATCHED_MOVIES;
        for (let i = 0; i < excess; i += 1) {
          delete next[keys[i]];
        }
      }

      writeWatchedMap(next);
      return next;
    });
  }, []);

  const getWatchedEpisodes = useCallback(
    (movieSlug: string) => new Set(watchedMap[movieSlug] ?? []),
    [watchedMap]
  );

  const saveProgress = useCallback(
    (entry: Omit<WatchProgress, 'updatedAt'>) => {
      setHistory((prev) => {
        const filtered = prev.filter((item) => item.slug !== entry.slug);
        const next: WatchProgress[] = [
          { ...entry, updatedAt: Date.now() },
          ...filtered,
        ].slice(0, MAX_HISTORY_ITEMS);
        writeStorage(HISTORY_KEY, next);
        return next;
      });
      markEpisodeWatched(entry.slug, entry.episodeSlug);
    },
    [markEpisodeWatched]
  );

  const getProgress = useCallback(
    (slug: string) => historyMap.get(slug),
    [historyMap]
  );

  const removeProgress = useCallback((slug: string) => {
    setHistory((prev) => {
      const next = prev.filter((item) => item.slug !== slug);
      writeStorage(HISTORY_KEY, next);
      return next;
    });
  }, []);

  const clearHistory = useCallback(() => {
    writeStorage(HISTORY_KEY, []);
    writeWatchedMap({});
    setHistory([]);
    setWatchedMap({});
  }, []);

  const recordWatchTime = useCallback(
    (
      deltaSeconds: number,
      movie: Pick<
        MovieDetail,
        | 'slug'
        | 'name'
        | 'origin_name'
        | 'thumb_url'
        | 'poster_url'
        | 'type'
        | 'episode_total'
        | 'category'
        | 'country'
      >
    ) => {
      setWatchStats((prev) => {
        const next = accumulateWatchTime(prev, deltaSeconds, movie);
        if (next !== prev) {
          writeWatchStats(next);
        }
        return next;
      });
    },
    []
  );

  const clearWatchStats = useCallback(() => {
    const empty = createEmptyWatchStats();
    writeWatchStats(empty);
    setWatchStats(empty);
  }, []);

  const totalWatchedEpisodes = useMemo(
    () => Object.values(watchedMap).reduce((sum, eps) => sum + eps.length, 0),
    [watchedMap]
  );

  const value = useMemo<LibraryContextValue>(
    () => ({
      myList,
      isInMyList,
      toggleMyList,
      removeFromMyList,
      history,
      saveProgress,
      getProgress,
      removeProgress,
      clearHistory,
      markEpisodeWatched,
      getWatchedEpisodes,
      watchStats,
      recordWatchTime,
      clearWatchStats,
      totalWatchedEpisodes,
    }),
    [
      myList,
      isInMyList,
      toggleMyList,
      removeFromMyList,
      history,
      saveProgress,
      getProgress,
      removeProgress,
      clearHistory,
      markEpisodeWatched,
      getWatchedEpisodes,
      watchStats,
      recordWatchTime,
      clearWatchStats,
      totalWatchedEpisodes,
    ]
  );

  return <LibraryContext.Provider value={value}>{children}</LibraryContext.Provider>;
}

export function useLibrary() {
  const ctx = useContext(LibraryContext);
  if (!ctx) {
    throw new Error('useLibrary must be used inside LibraryProvider');
  }
  return ctx;
}
