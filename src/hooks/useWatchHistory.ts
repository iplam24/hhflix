import { useCallback, useEffect, useState } from 'react';
import type { WatchProgress } from '../types/movie';

const STORAGE_KEY = 'hhflix_watch_history';
const SYNC_EVENT = 'hhflix-watch-history-sync';
const MAX_HISTORY_ITEMS = 30;

function readHistory(): WatchProgress[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as WatchProgress[]) : [];
  } catch {
    return [];
  }
}

function writeHistory(items: WatchProgress[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    window.dispatchEvent(new CustomEvent(SYNC_EVENT));
  } catch {
    // Ignore quota errors
  }
}

export function useWatchHistory() {
  const [history, setHistory] = useState<WatchProgress[]>(() => readHistory());

  useEffect(() => {
    const sync = () => setHistory(readHistory());
    window.addEventListener(SYNC_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(SYNC_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const saveProgress = useCallback((entry: Omit<WatchProgress, 'updatedAt'>) => {
    const current = readHistory();
    const filtered = current.filter((item) => item.slug !== entry.slug);
    const next: WatchProgress[] = [
      { ...entry, updatedAt: Date.now() },
      ...filtered,
    ].slice(0, MAX_HISTORY_ITEMS);
    writeHistory(next);
    setHistory(next);
  }, []);

  const getProgress = useCallback(
    (slug: string): WatchProgress | undefined =>
      history.find((item) => item.slug === slug),
    [history]
  );

  const removeProgress = useCallback((slug: string) => {
    const next = readHistory().filter((item) => item.slug !== slug);
    writeHistory(next);
    setHistory(next);
  }, []);

  const clearHistory = useCallback(() => {
    writeHistory([]);
    setHistory([]);
  }, []);

  return {
    history,
    saveProgress,
    getProgress,
    removeProgress,
    clearHistory,
  };
}
