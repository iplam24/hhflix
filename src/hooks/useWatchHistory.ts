import { useLibrary } from '../context/LibraryContext';

export function useWatchHistory() {
  const {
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
  } = useLibrary();
  return {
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
  };
}
