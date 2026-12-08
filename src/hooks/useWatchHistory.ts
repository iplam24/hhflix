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
    newEpisodeAlerts,
    newEpisodeCount,
    markUpdateSeen,
    checkUpdatesFromList,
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
    newEpisodeAlerts,
    newEpisodeCount,
    markUpdateSeen,
    checkUpdatesFromList,
  };
}
