import type { EpisodeServer } from '../types/movie';

const SERVER_PREF_KEY = 'xphim_server_pref';

export type AudioPref = 'vietsub' | 'thuyet-minh' | 'long-tieng';

export interface ServerPreference {
  prefer4k: boolean;
  audio: AudioPref;
}

export function extractServerPref(serverName: string): ServerPreference {
  const lower = String(serverName || '').toLowerCase();
  const prefer4k = /\b4k\b|2160p/i.test(lower);
  let audio: AudioPref = 'vietsub';
  if (lower.includes('thuyết minh') || lower.includes('thuyet minh')) {
    audio = 'thuyet-minh';
  } else if (lower.includes('lồng tiếng') || lower.includes('long tieng')) {
    audio = 'long-tieng';
  }
  return { prefer4k, audio };
}

export function getServerPref(): ServerPreference | null {
  try {
    const raw = window.localStorage.getItem(SERVER_PREF_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ServerPreference> | null;
    if (!parsed || typeof parsed !== 'object') return null;
    const audio: AudioPref =
      parsed.audio === 'thuyet-minh' || parsed.audio === 'long-tieng'
        ? parsed.audio
        : 'vietsub';
    return {
      prefer4k: Boolean(parsed.prefer4k),
      audio,
    };
  } catch {
    return null;
  }
}

export function saveServerPref(serverName?: string): void {
  if (!serverName) return;
  try {
    const pref = extractServerPref(serverName);
    window.localStorage.setItem(SERVER_PREF_KEY, JSON.stringify(pref));
  } catch {
    // Ignore storage errors
  }
}

export function pickPreferredServerIndex(servers: EpisodeServer[]): number {
  if (servers.length <= 1) return 0;
  const pref = getServerPref();
  if (!pref) return 0;

  let bestIdx = 0;
  let bestScore = -1;

  servers.forEach((srv, idx) => {
    const info = extractServerPref(srv.server_name);
    let score = 0;
    if (pref.prefer4k && info.prefer4k) score += 6;
    if (pref.audio === info.audio) score += 4;
    if (!pref.prefer4k && /hls/i.test(srv.server_name)) score += 1;

    if (score > bestScore) {
      bestScore = score;
      bestIdx = idx;
    }
  });

  return bestIdx;
}
