import { useLibrary } from '../context/LibraryContext';

export function useMyList() {
  const {
    myList,
    isInMyList,
    toggleMyList,
    removeFromMyList,
    newEpisodeAlerts,
    newEpisodeCount,
    markUpdateSeen,
    checkUpdatesFromList,
  } = useLibrary();
  return {
    myList,
    isInMyList,
    toggleMyList,
    removeFromMyList,
    newEpisodeAlerts,
    newEpisodeCount,
    markUpdateSeen,
    checkUpdatesFromList,
  };
}
