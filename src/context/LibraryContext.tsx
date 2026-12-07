import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { MovieItem, SavedMovie, WatchProgress } from '../types/movie';

const MY_LIST_KEY = 'hhflix_my_list';
const HISTORY_KEY = 'hhflix_watch_history';
const MAX_HISTORY_ITEMS = 30;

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
}

const LibraryContext = createContext<LibraryContextValue | null>(null);

export function LibraryProvider({ children }: { children: ReactNode }) {
  const [myList, setMyList] = useState<SavedMovie[]>(() => readStorage<SavedMovie>(MY_LIST_KEY));
  const [history, setHistory] = useState<WatchProgress[]>(() =>
    readStorage<WatchProgress>(HISTORY_KEY)
  );

  // Sync only across external tabs via a single window listener
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === MY_LIST_KEY) setMyList(readStorage<SavedMovie>(MY_LIST_KEY));
      else if (e.key === HISTORY_KEY) setHistory(readStorage<WatchProgress>(HISTORY_KEY));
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

  const saveProgress = useCallback((entry: Omit<WatchProgress, 'updatedAt'>) => {
    setHistory((prev) => {
      const filtered = prev.filter((item) => item.slug !== entry.slug);
      const next: WatchProgress[] = [
        { ...entry, updatedAt: Date.now() },
        ...filtered,
      ].slice(0, MAX_HISTORY_ITEMS);
      writeStorage(HISTORY_KEY, next);
      return next;
    });
  }, []);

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
    setHistory([]);
  }, []);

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
