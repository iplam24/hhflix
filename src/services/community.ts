import { decodePayload, signRequest, type EncodedEnvelope } from '../utils/wire';

const API_BASE = '/api/v1';

export interface AuthUser {
  id: string;
  username: string;
  displayName: string;
  avatarColor: string;
  createdAt: number;
}

export interface RatingDistribution {
  1: number;
  2: number;
  3: number;
  4: number;
  5: number;
}

export interface RatingSummary {
  avgScore: number;
  ratingCount: number;
  distribution: RatingDistribution;
  userScore: number | null;
}

export interface MovieComment {
  id: string;
  slug: string;
  userId: string;
  username: string;
  displayName: string;
  avatarColor: string;
  episodeName: string;
  content: string;
  likesCount: number;
  likedByMe: boolean;
  isOwner: boolean;
  createdAt: number;
}

export interface CommentsResponse {
  items: MovieComment[];
  total: number;
  hasMore: boolean;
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

async function parseApiResponse<T>(response: Response): Promise<T> {
  let raw: unknown = null;
  try {
    raw = await response.json();
  } catch {
    // Ignore parse error for non-JSON responses
  }

  if (!response.ok) {
    const errMsg =
      raw && typeof raw === 'object' && 'error' in raw && typeof (raw as { error?: unknown }).error === 'string'
        ? (raw as { error: string }).error
        : `Lỗi máy chủ (${response.status})`;
    throw new Error(errMsg);
  }

  return response.headers.get('X-XP-Enc') === '1'
    ? decodePayload<T>(raw as EncodedEnvelope)
    : (raw as T);
}

async function requestJson<T>(
  method: 'GET' | 'POST',
  pathAndQuery: string,
  body?: unknown,
  signal?: AbortSignal
): Promise<T> {
  const response = await fetch(pathAndQuery, {
    method,
    credentials: 'same-origin',
    cache: 'no-store',
    headers: buildSignedHeaders(pathAndQuery, body !== undefined),
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    signal,
  });
  return parseApiResponse<T>(response);
}

export async function fetchCurrentUser(signal?: AbortSignal): Promise<AuthUser | null> {
  const data = await requestJson<{ user: AuthUser | null }>(
    'GET',
    `${API_BASE}/auth/me`,
    undefined,
    signal
  );
  return data.user ?? null;
}

export async function registerAccount(input: {
  username: string;
  displayName: string;
  password: string;
}): Promise<AuthUser> {
  const data = await requestJson<{ user: AuthUser }>(
    'POST',
    `${API_BASE}/auth/register`,
    input
  );
  return data.user;
}

export async function loginAccount(input: {
  username: string;
  password: string;
}): Promise<AuthUser> {
  const data = await requestJson<{ user: AuthUser }>(
    'POST',
    `${API_BASE}/auth/login`,
    input
  );
  return data.user;
}

export async function logoutAccount(): Promise<void> {
  await requestJson<{ ok: boolean }>('POST', `${API_BASE}/auth/logout`, {});
}

export async function fetchMovieRating(
  slug: string,
  signal?: AbortSignal
): Promise<RatingSummary> {
  return requestJson<RatingSummary>(
    'GET',
    `${API_BASE}/ratings?slug=${encodeURIComponent(slug)}`,
    undefined,
    signal
  );
}

export async function submitMovieRating(
  slug: string,
  score: number
): Promise<RatingSummary> {
  return requestJson<RatingSummary>('POST', `${API_BASE}/ratings`, { slug, score });
}

export async function fetchMovieComments(
  params: {
    slug: string;
    sort?: 'newest' | 'top';
    limit?: number;
    offset?: number;
  },
  signal?: AbortSignal
): Promise<CommentsResponse> {
  const q = new URLSearchParams({
    slug: params.slug,
    sort: params.sort || 'newest',
    limit: String(params.limit || 20),
    offset: String(params.offset || 0),
  });
  return requestJson<CommentsResponse>(
    'GET',
    `${API_BASE}/comments?${q.toString()}`,
    undefined,
    signal
  );
}

export async function postMovieComment(input: {
  slug: string;
  episodeName?: string;
  content: string;
}): Promise<MovieComment> {
  const data = await requestJson<{ comment: MovieComment }>(
    'POST',
    `${API_BASE}/comments`,
    input
  );
  return data.comment;
}

export async function toggleMovieCommentLike(
  commentId: string
): Promise<{ liked: boolean; likesCount: number }> {
  return requestJson<{ liked: boolean; likesCount: number }>(
    'POST',
    `${API_BASE}/comments/like`,
    { commentId }
  );
}

export async function deleteMovieComment(commentId: string): Promise<void> {
  await requestJson<{ ok: boolean }>('POST', `${API_BASE}/comments/delete`, { commentId });
}
