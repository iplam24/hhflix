import type { MovieItem } from '../types/movie';

export const DEFAULT_IMAGE_CDN = '';

export function resolveImageUrl(url?: string, cdn = DEFAULT_IMAGE_CDN): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }
  if (!cdn) return trimmed;
  const cleanCdn = cdn.replace(/\/+$/, '');
  const cleanPath = trimmed.replace(/^\/+/, '');
  return `${cleanCdn}/${cleanPath}`;
}

export function getBackdropUrl(movie: Pick<MovieItem, 'thumb_url' | 'poster_url'>, cdn = DEFAULT_IMAGE_CDN): string {
  return resolveImageUrl(movie.thumb_url || movie.poster_url, cdn);
}

export function getPosterUrl(movie: Pick<MovieItem, 'poster_url' | 'thumb_url'>, cdn = DEFAULT_IMAGE_CDN): string {
  return resolveImageUrl(movie.poster_url || movie.thumb_url, cdn);
}

export function stripHtml(html?: string): string {
  if (!html) return '';
  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    return (doc.body.textContent || '').replace(/\s+/g, ' ').trim();
  }
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hrs > 0) {
    return `${hrs}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(mins)}:${pad(secs)}`;
}
