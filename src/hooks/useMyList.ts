import { useLibrary } from '../context/LibraryContext';

export function useMyList() {
  const { myList, isInMyList, toggleMyList, removeFromMyList } = useLibrary();
  return { myList, isInMyList, toggleMyList, removeFromMyList };
}
