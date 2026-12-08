import type { MovieDetail } from '../types/movie';

export const WATCH_STATS_KEY = 'hhflix_watch_stats';
const MAX_DAY_RETENTION = 35;
const MAX_MOVIE_ENTRIES = 50;

export interface StatCounter {
  name: string;
  slug: string;
  seconds: number;
}

export interface MovieWatchStat {
  slug: string;
  name: string;
  origin_name?: string;
  thumb_url?: string;
  type: string;
  seconds: number;
  lastWatchedAt: number;
}

export interface WatchStatsData {
  version: 1;
  totalSeconds: number;
  byType: Record<string, number>;
  byGenre: Record<string, StatCounter>;
  byCountry: Record<string, StatCounter>;
  byDay: Record<string, number>;
  byMovie: Record<string, MovieWatchStat>;
  updatedAt: number;
}

export interface DailyWatchStat {
  dateKey: string;
  label: string;
  shortDay: string;
  seconds: number;
  isToday: boolean;
}

export function createEmptyWatchStats(): WatchStatsData {
  return {
    version: 1,
    totalSeconds: 0,
    byType: {},
    byGenre: {},
    byCountry: {},
    byDay: {},
    byMovie: {},
    updatedAt: 0,
  };
}

function sanitizeNumberRecord(input: unknown): Record<string, number> {
  if (!input || typeof input !== 'object') return {};
  const out: Record<string, number> = {};
  for (const [key, val] of Object.entries(input as Record<string, unknown>)) {
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
      out[key] = val;
    }
  }
  return out;
}

function sanitizeCounterRecord(input: unknown): Record<string, StatCounter> {
  if (!input || typeof input !== 'object') return {};
  const out: Record<string, StatCounter> = {};
  for (const [key, val] of Object.entries(input as Record<string, unknown>)) {
    if (!val || typeof val !== 'object') continue;
    const item = val as Record<string, unknown>;
    if (
      typeof item.name === 'string' &&
      typeof item.slug === 'string' &&
      typeof item.seconds === 'number' &&
      Number.isFinite(item.seconds) &&
      item.seconds > 0
    ) {
      out[key] = {
        name: item.name,
        slug: item.slug,
        seconds: item.seconds,
      };
    }
  }
  return out;
}

function sanitizeMovieRecord(input: unknown): Record<string, MovieWatchStat> {
  if (!input || typeof input !== 'object') return {};
  const out: Record<string, MovieWatchStat> = {};
  for (const [key, val] of Object.entries(input as Record<string, unknown>)) {
    if (!val || typeof val !== 'object') continue;
    const item = val as Record<string, unknown>;
    if (
      typeof item.slug === 'string' &&
      typeof item.name === 'string' &&
      typeof item.seconds === 'number' &&
      Number.isFinite(item.seconds) &&
      item.seconds > 0
    ) {
      out[key] = {
        slug: item.slug,
        name: item.name,
        origin_name: typeof item.origin_name === 'string' ? item.origin_name : undefined,
        thumb_url: typeof item.thumb_url === 'string' ? item.thumb_url : undefined,
        type: typeof item.type === 'string' ? item.type : 'single',
        seconds: item.seconds,
        lastWatchedAt:
          typeof item.lastWatchedAt === 'number' && Number.isFinite(item.lastWatchedAt)
            ? item.lastWatchedAt
            : 0,
      };
    }
  }
  return out;
}

export function readWatchStats(): WatchStatsData {
  try {
    const raw = localStorage.getItem(WATCH_STATS_KEY);
    if (!raw) return createEmptyWatchStats();
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return createEmptyWatchStats();
    return {
      version: 1,
      totalSeconds:
        typeof parsed.totalSeconds === 'number' &&
        Number.isFinite(parsed.totalSeconds) &&
        parsed.totalSeconds > 0
          ? parsed.totalSeconds
          : 0,
      byType: sanitizeNumberRecord(parsed.byType),
      byGenre: sanitizeCounterRecord(parsed.byGenre),
      byCountry: sanitizeCounterRecord(parsed.byCountry),
      byDay: sanitizeNumberRecord(parsed.byDay),
      byMovie: sanitizeMovieRecord(parsed.byMovie),
      updatedAt:
        typeof parsed.updatedAt === 'number' && Number.isFinite(parsed.updatedAt)
          ? parsed.updatedAt
          : 0,
    };
  } catch {
    return createEmptyWatchStats();
  }
}

export function writeWatchStats(stats: WatchStatsData): void {
  try {
    localStorage.setItem(WATCH_STATS_KEY, JSON.stringify(stats));
  } catch {
    // Ignore storage quota / security errors
  }
}

export function getLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function normalizeMovieType(
  type?: string,
  episodeTotal?: string
): 'hoathinh' | 'tvshows' | 'series' | 'single' {
  const normalized = (type || '').toLowerCase().trim();
  if (normalized === 'hoathinh' || normalized === 'anime') return 'hoathinh';
  if (normalized === 'tvshows') return 'tvshows';
  if (normalized === 'series') return 'series';
  if (normalized === 'single') return 'single';

  const parsedTotal = Number.parseInt((episodeTotal || '').replace(/\D+/g, ''), 10);
  if (Number.isFinite(parsedTotal) && parsedTotal > 1) {
    return 'series';
  }
  return 'single';
}

function pruneByDay(byDay: Record<string, number>, now: Date): Record<string, number> {
  const cutoff = new Date(now);
  cutoff.setDate(cutoff.getDate() - MAX_DAY_RETENTION);
  const cutoffKey = getLocalDateKey(cutoff);
  const next: Record<string, number> = {};
  for (const [key, seconds] of Object.entries(byDay)) {
    if (key >= cutoffKey && seconds > 0) {
      next[key] = seconds;
    }
  }
  return next;
}

function pruneByMovie(byMovie: Record<string, MovieWatchStat>): Record<string, MovieWatchStat> {
  const entries = Object.values(byMovie);
  if (entries.length <= MAX_MOVIE_ENTRIES) return byMovie;

  const bySeconds = [...entries].sort((a, b) => b.seconds - a.seconds);
  const byRecent = [...entries].sort((a, b) => b.lastWatchedAt - a.lastWatchedAt);

  const kept = new Map<string, MovieWatchStat>();
  for (const item of bySeconds.slice(0, 30)) {
    kept.set(item.slug, item);
  }
  for (const item of byRecent) {
    if (kept.size >= MAX_MOVIE_ENTRIES) break;
    kept.set(item.slug, item);
  }

  const next: Record<string, MovieWatchStat> = {};
  for (const [slug, stat] of kept) {
    next[slug] = stat;
  }
  return next;
}

export function accumulateWatchTime(
  prev: WatchStatsData,
  deltaSeconds: number,
  movie: Pick<
    MovieDetail,
    'slug' | 'name' | 'origin_name' | 'thumb_url' | 'poster_url' | 'type' | 'episode_total' | 'category' | 'country'
  >
): WatchStatsData {
  if (!Number.isFinite(deltaSeconds) || deltaSeconds <= 0 || !movie.slug) {
    return prev;
  }

  const delta = Math.min(Math.max(Math.round(deltaSeconds), 1), 120);
  const now = new Date();
  const nowMs = now.getTime();
  const todayKey = getLocalDateKey(now);
  const movieType = normalizeMovieType(movie.type, movie.episode_total);

  const nextByType = {
    ...prev.byType,
    [movieType]: (prev.byType[movieType] || 0) + delta,
  };

  const nextByGenre = { ...prev.byGenre };
  for (const cat of movie.category ?? []) {
    if (!cat.slug || !cat.name) continue;
    const existing = nextByGenre[cat.slug];
    nextByGenre[cat.slug] = {
      name: cat.name,
      slug: cat.slug,
      seconds: (existing?.seconds || 0) + delta,
    };
  }

  const nextByCountry = { ...prev.byCountry };
  for (const country of movie.country ?? []) {
    if (!country.slug || !country.name) continue;
    const existing = nextByCountry[country.slug];
    nextByCountry[country.slug] = {
      name: country.name,
      slug: country.slug,
      seconds: (existing?.seconds || 0) + delta,
    };
  }

  const rawByDay = {
    ...prev.byDay,
    [todayKey]: (prev.byDay[todayKey] || 0) + delta,
  };
  const nextByDay = pruneByDay(rawByDay, now);

  const existingMovie = prev.byMovie[movie.slug];
  const rawByMovie: Record<string, MovieWatchStat> = {
    ...prev.byMovie,
    [movie.slug]: {
      slug: movie.slug,
      name: movie.name || existingMovie?.name || movie.slug,
      origin_name: movie.origin_name || existingMovie?.origin_name,
      thumb_url: movie.thumb_url || movie.poster_url || existingMovie?.thumb_url,
      type: movieType,
      seconds: (existingMovie?.seconds || 0) + delta,
      lastWatchedAt: nowMs,
    },
  };
  const nextByMovie = pruneByMovie(rawByMovie);

  return {
    version: 1,
    totalSeconds: prev.totalSeconds + delta,
    byType: nextByType,
    byGenre: nextByGenre,
    byCountry: nextByCountry,
    byDay: nextByDay,
    byMovie: nextByMovie,
    updatedAt: nowMs,
  };
}

const VI_WEEKDAYS = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const EN_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function getLast7Days(
  byDay: Record<string, number>,
  lang: 'vi' | 'en' = 'vi'
): DailyWatchStat[] {
  const now = new Date();
  const weekdays = lang === 'vi' ? VI_WEEKDAYS : EN_WEEKDAYS;
  const result: DailyWatchStat[] = [];

  for (let offset = 6; offset >= 0; offset -= 1) {
    const d = new Date(now);
    d.setDate(now.getDate() - offset);
    const dateKey = getLocalDateKey(d);
    const dayLabel = `${d.getDate()}/${d.getMonth() + 1}`;
    result.push({
      dateKey,
      label: dayLabel,
      shortDay: weekdays[d.getDay()],
      seconds: byDay[dateKey] || 0,
      isToday: offset === 0,
    });
  }

  return result;
}

export function getWatchStreak(byDay: Record<string, number>): number {
  const now = new Date();
  const todayKey = getLocalDateKey(now);
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const yesterdayKey = getLocalDateKey(yesterday);

  let startOffset = -1;
  if ((byDay[todayKey] || 0) > 0) {
    startOffset = 0;
  } else if ((byDay[yesterdayKey] || 0) > 0) {
    startOffset = 1;
  } else {
    return 0;
  }

  let streak = 0;
  for (let offset = startOffset; offset < MAX_DAY_RETENTION + 5; offset += 1) {
    const d = new Date(now);
    d.setDate(now.getDate() - offset);
    const key = getLocalDateKey(d);
    if ((byDay[key] || 0) > 0) {
      streak += 1;
    } else {
      break;
    }
  }
  return streak;
}

export function formatWatchDuration(seconds: number, lang: 'vi' | 'en' = 'vi'): string {
  const safe = Math.max(0, Math.round(seconds));
  if (safe === 0) {
    return lang === 'vi' ? '0 phút' : '0m';
  }
  if (safe < 60) {
    return lang === 'vi' ? `${safe} giây` : `${safe}s`;
  }
  const totalMinutes = Math.floor(safe / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) {
    return lang === 'vi' ? `${minutes} phút` : `${minutes}m`;
  }
  if (minutes === 0) {
    return lang === 'vi' ? `${hours} giờ` : `${hours}h`;
  }
  return lang === 'vi' ? `${hours}g ${minutes}p` : `${hours}h ${minutes}m`;
}
