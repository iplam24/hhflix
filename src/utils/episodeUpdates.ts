export const SEEN_EPISODES_KEY = 'hhflix_seen_episodes';
export const EP_CHECK_CACHE_KEY = 'hhflix_ep_check_cache';

const MAX_SEEN_ENTRIES = 200;
const CHECK_CACHE_TTL_MS = 15 * 60 * 1000;

export interface SeenEpisodeEntry {
  epNum: number;
  epLabel: string;
  updatedAt: number;
}

export type SeenEpisodesMap = Record<string, SeenEpisodeEntry>;

export interface LatestEpisodeInfo {
  epNum: number;
  label: string;
}

export interface NewEpisodeAlert {
  slug: string;
  latestLabel: string;
  latestNum: number;
  seenNum: number;
}

export interface EpisodeCheckCache {
  checkedAt: number;
  latestBySlug: Record<string, LatestEpisodeInfo>;
}

export function parseEpisodeNumber(text?: string): number | null {
  if (!text) return null;
  const cleaned = text.trim();
  if (!cleaned) return null;

  // Match "12/24", "Hoàn Tất (40/40)", etc. -> take current numerator
  const slashMatch = cleaned.match(/(\d+)\s*\/\s*\d+/);
  if (slashMatch) {
    const n = Number.parseInt(slashMatch[1], 10);
    return Number.isFinite(n) && n > 0 ? n : null;
  }

  // Match "Tập 120", "Tap 12", "Episode 5", "Ep. 08", "ep-15", "e10"
  const prefixedMatch = cleaned.match(/(?:tập|tap|episode|ep|e)[\s._-]*(\d+)/i);
  if (prefixedMatch) {
    const n = Number.parseInt(prefixedMatch[1], 10);
    return Number.isFinite(n) && n > 0 ? n : null;
  }

  // Pure numeric strings like "12" or "005"
  if (/^\d+$/.test(cleaned)) {
    const n = Number.parseInt(cleaned, 10);
    return Number.isFinite(n) && n > 0 ? n : null;
  }

  return null;
}

export function isLikelyCompletedLabel(text?: string): boolean {
  if (!text) return false;
  return /\b(full|hoàn tất|hoan tat|completed)\b/i.test(text);
}

export function readSeenEpisodes(): SeenEpisodesMap {
  try {
    const raw = localStorage.getItem(SEEN_EPISODES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const clean: SeenEpisodesMap = {};
    for (const [slug, val] of Object.entries(parsed)) {
      if (!val || typeof val !== 'object') continue;
      const item = val as Record<string, unknown>;
      if (
        typeof item.epNum === 'number' &&
        Number.isFinite(item.epNum) &&
        item.epNum > 0
      ) {
        clean[slug] = {
          epNum: item.epNum,
          epLabel: typeof item.epLabel === 'string' ? item.epLabel : `Tập ${item.epNum}`,
          updatedAt:
            typeof item.updatedAt === 'number' && Number.isFinite(item.updatedAt)
              ? item.updatedAt
              : 0,
        };
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function writeSeenEpisodes(map: SeenEpisodesMap): void {
  try {
    const entries = Object.entries(map);
    let target = map;
    if (entries.length > MAX_SEEN_ENTRIES) {
      const sorted = entries
        .sort((a, b) => b[1].updatedAt - a[1].updatedAt)
        .slice(0, MAX_SEEN_ENTRIES);
      target = Object.fromEntries(sorted);
    }
    localStorage.setItem(SEEN_EPISODES_KEY, JSON.stringify(target));
  } catch {
    // Ignore storage quota errors
  }
}

export function readCheckCache(): EpisodeCheckCache | null {
  try {
    const raw = sessionStorage.getItem(EP_CHECK_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as EpisodeCheckCache;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      typeof parsed.checkedAt !== 'number' ||
      Date.now() - parsed.checkedAt > CHECK_CACHE_TTL_MS ||
      !parsed.latestBySlug ||
      typeof parsed.latestBySlug !== 'object'
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function writeCheckCache(latestBySlug: Record<string, LatestEpisodeInfo>): void {
  try {
    const payload: EpisodeCheckCache = {
      checkedAt: Date.now(),
      latestBySlug,
    };
    sessionStorage.setItem(EP_CHECK_CACHE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore session storage errors
  }
}
