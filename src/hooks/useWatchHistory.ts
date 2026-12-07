import { useLibrary } from '../context/LibraryContext';

export function useWatchHistory() {
  const { history, saveProgress, getProgress, removeProgress, clearHistory } = useLibrary();
  return { history, saveProgress, getProgress, removeProgress, clearHistory };
}
