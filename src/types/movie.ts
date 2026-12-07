export interface NamedSlug {
  id?: string;
  name: string;
  slug: string;
}

export interface TmdbInfo {
  type?: string | null;
  id?: string | null;
  season?: number | null;
  vote_average?: number;
  vote_count?: number;
}

export interface ImdbInfo {
  id?: string | null;
  vote_average?: number;
  vote_count?: number;
}

export interface MovieItem {
  _id: string;
  name: string;
  slug: string;
  origin_name: string;
  type: string;
  poster_url: string;
  thumb_url: string;
  sub_docquyen?: boolean;
  chieurap?: boolean;
  time?: string;
  episode_current?: string;
  quality?: string;
  lang?: string;
  year?: number;
  category?: NamedSlug[];
  country?: NamedSlug[];
  tmdb?: TmdbInfo;
  imdb?: ImdbInfo;
  modified?: {
    time?: string;
  };
}

export interface EpisodeItem {
  name: string;
  slug: string;
  filename?: string;
  link_embed: string;
  link_m3u8: string;
}

export interface EpisodeServer {
  server_name: string;
  server_data: EpisodeItem[];
}

export interface MovieDetail extends MovieItem {
  content: string;
  status?: string;
  episode_total?: string;
  notify?: string;
  showtimes?: string;
  trailer_url?: string;
  actor?: string[];
  director?: string[];
  view?: number;
}

export interface MovieDetailResponse {
  status: boolean;
  msg?: string;
  movie: MovieDetail;
  episodes: EpisodeServer[];
}

export interface PaginationInfo {
  totalItems: number;
  totalItemsPerPage: number;
  currentPage: number;
  totalPages?: number;
  pageRanges?: number;
}

export interface MovieListResult {
  items: MovieItem[];
  pagination: PaginationInfo;
  cdnDomain: string;
}

export interface WatchProgress {
  slug: string;
  name: string;
  origin_name: string;
  thumb_url: string;
  poster_url: string;
  episodeSlug: string;
  episodeName: string;
  serverIndex: number;
  serverName: string;
  currentTime: number;
  duration: number;
  updatedAt: number;
}

export interface SavedMovie {
  slug: string;
  name: string;
  origin_name: string;
  thumb_url: string;
  poster_url: string;
  year?: number;
  quality?: string;
  episode_current?: string;
  lang?: string;
  addedAt: number;
}
