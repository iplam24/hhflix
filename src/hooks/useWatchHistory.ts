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
  } = useLibrary();
  return {
    history,
    saveProgress,
    getProgress,
    removeProgress,
    clearHistory,
    markEpisodeWatched,
    getWatchedEpisodes,
  };
}
