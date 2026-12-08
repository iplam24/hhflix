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
import { fetchMovieDetail } from '../services/kkphim';
import {
  SEEN_EPISODES_KEY,
  isLikelyCompletedLabel,
  parseEpisodeNumber,
  readCheckCache,
  readSeenEpisodes,
  writeCheckCache,
  writeSeenEpisodes,
  type LatestEpisodeInfo,
  type NewEpisodeAlert,
  type SeenEpisodesMap,
} from '../utils/episodeUpdates';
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
  newEpisodeAlerts: Record<string, NewEpisodeAlert>;
  newEpisodeCount: number;
  markUpdateSeen: (slug: string, latestLabel?: string) => void;
  checkUpdatesFromList: (items: MovieItem[]) => void;
}

const LibraryContext = createContext<LibraryContextValue | null>(null);

export function LibraryProvider({ children }: { children: ReactNode }) {
  const [myList, setMyList] = useState<SavedMovie[]>(() => readStorage<SavedMovie>(MY_LIST_KEY));
  const [history, setHistory] = useState<WatchProgress[]>(() =>
    readStorage<WatchProgress>(HISTORY_KEY)
  );
  const [watchedMap, setWatchedMap] = useState<WatchedMap>(() => readWatchedMap());
  const [watchStats, setWatchStats] = useState<WatchStatsData>(() => readWatchStats());
  const [seenEpisodes, setSeenEpisodes] = useState<SeenEpisodesMap>(() => readSeenEpisodes());
  const [latestKnownMap, setLatestKnownMap] = useState<Record<string, LatestEpisodeInfo>>(
    () => readCheckCache()?.latestBySlug ?? {}
  );

  // Sync only across external tabs via a single window listener
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === MY_LIST_KEY) setMyList(readStorage<SavedMovie>(MY_LIST_KEY));
      else if (e.key === HISTORY_KEY) setHistory(readStorage<WatchProgress>(HISTORY_KEY));
      else if (e.key === WATCHED_EPISODES_KEY) setWatchedMap(readWatchedMap());
      else if (e.key === WATCH_STATS_KEY) setWatchStats(readWatchStats());
      else if (e.key === SEEN_EPISODES_KEY) setSeenEpisodes(readSeenEpisodes());
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const myListSlugSet = useMemo(() => new Set(myList.map((m) => m.slug)), [myList]);
  const historyMap = useMemo(() => new Map(history.map((h) => [h.slug, h])), [history]);

  const bumpSeenEpisode = useCallback((slug: string, epNum: number, epLabel?: string) => {
    if (!slug || !Number.isFinite(epNum) || epNum <= 0) return;
    setSeenEpisodes((prev) => {
      const existing = prev[slug];
      if (existing && existing.epNum >= epNum) return prev;
      const next: SeenEpisodesMap = {
        ...prev,
        [slug]: {
          epNum,
          epLabel: epLabel || existing?.epLabel || `Tập ${epNum}`,
          updatedAt: Date.now(),
        },
      };
      writeSeenEpisodes(next);
      return next;
    });
  }, []);

  const isInMyList = useCallback(
    (slug: string) => myListSlugSet.has(slug),
    [myListSlugSet]
  );

  const toggleMyList = useCallback(
    (movie: SavedMovieInput) => {
      const wasInList = myListSlugSet.has(movie.slug);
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
      if (!wasInList) {
        const epNum = parseEpisodeNumber(movie.episode_current);
        if (epNum && epNum > 0) {
          bumpSeenEpisode(movie.slug, epNum, movie.episode_current);
        }
      }
      return added;
    },
    [myListSlugSet, bumpSeenEpisode]
  );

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
      const epNum = Math.max(
        parseEpisodeNumber(entry.episodeName) ?? 0,
        parseEpisodeNumber(entry.episodeSlug) ?? 0
      );
      if (epNum > 0) {
        bumpSeenEpisode(entry.slug, epNum, entry.episodeName);
      }
    },
    [markEpisodeWatched, bumpSeenEpisode]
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

  const markUpdateSeen = useCallback(
    (slug: string, latestLabel?: string) => {
      if (!slug) return;
      const fromParam = parseEpisodeNumber(latestLabel) ?? 0;
      const fromKnown = latestKnownMap[slug]?.epNum ?? 0;
      const targetNum = Math.max(fromParam, fromKnown);
      if (targetNum > 0) {
        bumpSeenEpisode(slug, targetNum, latestLabel || latestKnownMap[slug]?.label);
      }
    },
    [latestKnownMap, bumpSeenEpisode]
  );

  const checkUpdatesFromList = useCallback(
    (items: MovieItem[]) => {
      if (!items || items.length === 0) return;
      const matched: Record<string, LatestEpisodeInfo> = {};
      for (const item of items) {
        if (!item?.slug) continue;
        if (!myListSlugSet.has(item.slug) && !historyMap.has(item.slug)) continue;
        const epNum = parseEpisodeNumber(item.episode_current);
        if (!epNum || epNum <= 0) continue;
        matched[item.slug] = {
          epNum,
          label: item.episode_current || `Tập ${epNum}`,
        };
      }
      if (Object.keys(matched).length === 0) return;
      setLatestKnownMap((prev) => {
        let changed = false;
        const next = { ...prev };
        for (const [slug, info] of Object.entries(matched)) {
          const existing = prev[slug];
          if (!existing || info.epNum > existing.epNum || info.label !== existing.label) {
            next[slug] =
              existing && existing.epNum > info.epNum ? existing : info;
            changed = true;
          }
        }
        if (!changed) return prev;
        writeCheckCache(next);
        return next;
      });
    },
    [myListSlugSet, historyMap]
  );

  useEffect(() => {
    const candidates: string[] = [];
    const seenSlugs = new Set<string>();

    for (const saved of myList) {
      if (seenSlugs.has(saved.slug)) continue;
      seenSlugs.add(saved.slug);
      if (latestKnownMap[saved.slug]) continue;
      const hist = historyMap.get(saved.slug);
      const baseline = Math.max(
        seenEpisodes[saved.slug]?.epNum ?? 0,
        parseEpisodeNumber(saved.episode_current) ?? 0,
        parseEpisodeNumber(hist?.episodeName) ?? 0,
        parseEpisodeNumber(hist?.episodeSlug) ?? 0
      );
      if (baseline <= 0) continue;
      if (isLikelyCompletedLabel(saved.episode_current)) continue;
      candidates.push(saved.slug);
    }

    for (const hist of history) {
      if (seenSlugs.has(hist.slug)) continue;
      seenSlugs.add(hist.slug);
      if (latestKnownMap[hist.slug]) continue;
      const baseline = Math.max(
        seenEpisodes[hist.slug]?.epNum ?? 0,
        parseEpisodeNumber(hist.episodeName) ?? 0,
        parseEpisodeNumber(hist.episodeSlug) ?? 0
      );
      if (baseline <= 0) continue;
      if (isLikelyCompletedLabel(hist.episodeName)) continue;
      candidates.push(hist.slug);
    }

    const toCheck = candidates.slice(0, 8);
    if (toCheck.length === 0) return;

    let cancelled = false;
    (async () => {
      const updates: Record<string, LatestEpisodeInfo> = {};
      for (let i = 0; i < toCheck.length; i += 2) {
        if (cancelled) return;
        const batch = toCheck.slice(i, i + 2);
        const results = await Promise.allSettled(batch.map((s) => fetchMovieDetail(s)));
        results.forEach((res, idx) => {
          if (res.status !== 'fulfilled') return;
          const slug = batch[idx];
          const movieData = res.value.movie;
          let maxFromEps = 0;
          for (const srv of res.value.episodes ?? []) {
            for (const ep of srv.server_data ?? []) {
              const n = Math.max(
                parseEpisodeNumber(ep.name) ?? 0,
                parseEpisodeNumber(ep.slug) ?? 0
              );
              if (n > maxFromEps) maxFromEps = n;
            }
          }
          const currentNum = parseEpisodeNumber(movieData.episode_current) ?? 0;
          const latestNum = Math.max(currentNum, maxFromEps);
          if (latestNum > 0) {
            updates[slug] = {
              epNum: latestNum,
              label: movieData.episode_current || `Tập ${latestNum}`,
            };
          }
        });
        if (i + 2 < toCheck.length && !cancelled) {
          await new Promise((r) => window.setTimeout(r, 120));
        }
      }

      if (cancelled || Object.keys(updates).length === 0) return;
      setLatestKnownMap((prev) => {
        const next = { ...prev, ...updates };
        writeCheckCache(next);
        return next;
      });
    })();

    return () => {
      cancelled = true;
    };
  }, [myList, history, historyMap, seenEpisodes, latestKnownMap]);

  const newEpisodeAlerts = useMemo<Record<string, NewEpisodeAlert>>(() => {
    const alerts: Record<string, NewEpisodeAlert> = {};
    const trackedSlugs = new Set<string>([
      ...myList.map((m) => m.slug),
      ...history.map((h) => h.slug),
    ]);

    for (const slug of trackedSlugs) {
      const latest = latestKnownMap[slug];
      if (!latest || latest.epNum <= 0) continue;

      const saved = myList.find((m) => m.slug === slug);
      const hist = historyMap.get(slug);
      const baseline = Math.max(
        seenEpisodes[slug]?.epNum ?? 0,
        parseEpisodeNumber(saved?.episode_current) ?? 0,
        parseEpisodeNumber(hist?.episodeName) ?? 0,
        parseEpisodeNumber(hist?.episodeSlug) ?? 0
      );

      if (baseline > 0 && latest.epNum > baseline) {
        alerts[slug] = {
          slug,
          latestLabel: latest.label,
          latestNum: latest.epNum,
          seenNum: baseline,
        };
      }
    }
    return alerts;
  }, [myList, history, historyMap, seenEpisodes, latestKnownMap]);

  const newEpisodeCount = useMemo(
    () => Object.keys(newEpisodeAlerts).length,
    [newEpisodeAlerts]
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
      newEpisodeAlerts,
      newEpisodeCount,
      markUpdateSeen,
      checkUpdatesFromList,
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
      newEpisodeAlerts,
      newEpisodeCount,
      markUpdateSeen,
      checkUpdatesFromList,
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
