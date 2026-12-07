import { useCallback, useEffect, useState } from 'react';
import type { MovieItem, SavedMovie } from '../types/movie';

const STORAGE_KEY = 'hhflix_my_list';
const SYNC_EVENT = 'hhflix-my-list-sync';

function readMyList(): SavedMovie[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedMovie[]) : [];
  } catch {
    return [];
  }
}

function writeMyList(items: SavedMovie[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    window.dispatchEvent(new CustomEvent(SYNC_EVENT));
  } catch {
    // Ignore quota errors
  }
}

export function useMyList() {
  const [myList, setMyList] = useState<SavedMovie[]>(() => readMyList());

  useEffect(() => {
    const sync = () => setMyList(readMyList());
    window.addEventListener(SYNC_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(SYNC_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const isInMyList = useCallback(
    (slug: string): boolean => myList.some((item) => item.slug === slug),
    [myList]
  );

  const toggleMyList = useCallback((movie: Pick<MovieItem, 'slug' | 'name' | 'origin_name' | 'thumb_url' | 'poster_url' | 'year' | 'quality' | 'episode_current' | 'lang'>) => {
    const current = readMyList();
    const exists = current.some((item) => item.slug === movie.slug);
    let next: SavedMovie[];
    if (exists) {
      next = current.filter((item) => item.slug !== movie.slug);
    } else {
      const saved: SavedMovie = {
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
      };
      next = [saved, ...current];
    }
    writeMyList(next);
    setMyList(next);
    return !exists;
  }, []);

  const removeFromMyList = useCallback((slug: string) => {
    const next = readMyList().filter((item) => item.slug !== slug);
    writeMyList(next);
    setMyList(next);
  }, []);

  return {
    myList,
    isInMyList,
    toggleMyList,
    removeFromMyList,
  };
}
