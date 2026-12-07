const RECENT_SEARCHES_KEY = 'hhflix_recent_searches';
const MAX_RECENT_SEARCHES = 6;

export const TRENDING_KEYWORDS = [
  'Phàm Nhân Tu Tiên',
  'Đấu Phá Thương Khung',
  'Tiên Nghịch',
  'Thế Giới Hoàn Mỹ',
  'One Piece',
  'Conan',
  'Trò Chơi Con Mực',
  'Avengers',
  'Cổ Trang',
  'Hành Động',
];

export function getRecentSearches(): string[] {
  try {
    const raw = window.localStorage.getItem(RECENT_SEARCHES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      .slice(0, MAX_RECENT_SEARCHES);
  } catch {
    return [];
  }
}

export function addRecentSearch(term: string): string[] {
  const cleaned = term.trim();
  if (!cleaned) return getRecentSearches();

  const existing = getRecentSearches();
  const next = [
    cleaned,
    ...existing.filter((item) => item.toLowerCase() !== cleaned.toLowerCase()),
  ].slice(0, MAX_RECENT_SEARCHES);

  try {
    window.localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors in private browsing
  }
  return next;
}

export function removeRecentSearch(term: string): string[] {
  const lower = term.trim().toLowerCase();
  const next = getRecentSearches().filter((item) => item.toLowerCase() !== lower);
  try {
    window.localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}

export function clearRecentSearches(): string[] {
  try {
    window.localStorage.removeItem(RECENT_SEARCHES_KEY);
  } catch {
    // Ignore storage errors
  }
  return [];
}
