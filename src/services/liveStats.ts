import { decodePayload, signRequest, type EncodedEnvelope } from '../utils/wire';

const VIEWER_ID_KEY = 'xphim_viewer_id';
const API_BASE = '/api/v1';

export interface WatchingMovieItem {
  slug: string;
  title: string;
  thumbUrl: string;
  viewers: number;
}

export interface TopWatchedMovieItem {
  slug: string;
  title: string;
  thumbUrl: string;
  views: number;
}

export interface LiveWatchStats {
  watchingNow: number;
  totalViewers: number;
  totalViews: number;
  todayViews: number;
  watchingMovies: WatchingMovieItem[];
  topWatchedMovies: TopWatchedMovieItem[];
  movieWatching?: number;
  movieViews?: number;
  updatedAt: number;
}

export interface WatchPingPayload {
  sessionId: string;
  viewerId: string;
  slug: string;
  title: string;
  episode: string;
  thumbUrl: string;
  isNewView: boolean;
}

export interface WatchPingResponse {
  watchingNow: number;
  totalViewers: number;
  totalViews: number;
  todayViews: number;
  movieWatching: number;
  movieViews: number;
  updatedAt: number;
}

function generateRandomId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

let volatileViewerId = '';

export function getOrCreateViewerId(): string {
  try {
    const existing = localStorage.getItem(VIEWER_ID_KEY);
    if (existing && existing.trim()) {
      return existing.trim();
    }
    const created = generateRandomId('v');
    localStorage.setItem(VIEWER_ID_KEY, created);
    return created;
  } catch {
    if (!volatileViewerId) {
      volatileViewerId = generateRandomId('v');
    }
    return volatileViewerId;
  }
}

export function createSessionId(): string {
  return generateRandomId('s');
}

function buildSignedHeaders(pathAndQuery: string, includeJson = false): Record<string, string> {
  const ts = Math.floor(Date.now() / 1000);
  const sig = signRequest(pathAndQuery, ts);
  return {
    Accept: 'application/json',
    'X-HH-Client': 'hhflix-web',
    'X-XP-Ts': String(ts),
    'X-XP-Sig': sig,
    ...(includeJson ? { 'Content-Type': 'application/json' } : {}),
  };
}

async function parseStatsResponse<T>(response: Response): Promise<T> {
  if (!response.ok) {
    throw new Error(`Lỗi tải thống kê (${response.status})`);
  }
  const raw = (await response.json()) as unknown;
  return response.headers.get('X-XP-Enc') === '1'
    ? decodePayload<T>(raw as EncodedEnvelope)
    : (raw as T);
}

export async function fetchLiveStats(
  slug?: string,
  signal?: AbortSignal
): Promise<LiveWatchStats> {
  const query = slug ? `?slug=${encodeURIComponent(slug)}` : '';
  const url = `${API_BASE}/stats${query}`;
  const response = await fetch(url, {
    method: 'GET',
    cache: 'no-store',
    headers: buildSignedHeaders(url),
    signal,
  });
  return parseStatsResponse<LiveWatchStats>(response);
}

export async function sendWatchPing(
  payload: WatchPingPayload
): Promise<WatchPingResponse | null> {
  const url = `${API_BASE}/stats/ping`;
  try {
    const response = await fetch(url, {
      method: 'POST',
      cache: 'no-store',
      headers: buildSignedHeaders(url, true),
      body: JSON.stringify(payload),
    });
    if (!response.ok) return null;
    return await parseStatsResponse<WatchPingResponse>(response);
  } catch {
    return null;
  }
}

export function sendWatchLeave(sessionId: string): void {
  if (!sessionId) return;
  const url = `${API_BASE}/stats/leave`;
  try {
    void fetch(url, {
      method: 'POST',
      keepalive: true,
      cache: 'no-store',
      headers: buildSignedHeaders(url, true),
      body: JSON.stringify({ sessionId }),
    }).catch(() => {});
  } catch {
    // Ignore unload errors
  }
}
