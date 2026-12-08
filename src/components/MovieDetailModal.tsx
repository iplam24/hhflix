import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ExternalLink,
  Film,
  Play,
  Plus,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useLanguage } from '../context/LanguageContext';
import { useMovieModal } from '../context/ModalContext';
import { fetchMovieDetail } from '../services/kkphim';
import type { EpisodeServer, MovieDetail } from '../types/movie';
import { getBackdropUrl } from '../utils/format';
import { useMyList } from '../hooks/useMyList';
import { useWatchHistory } from '../hooks/useWatchHistory';
import { pickPreferredServerIndex, saveServerPref } from '../utils/serverPreference';
import { EpisodePicker } from './EpisodePicker';
import { PreviewVideo } from './PreviewVideo';

export function MovieDetailModal() {
  const { activeMovie, closeMovieModal } = useMovieModal();
  const [detail, setDetail] = useState<MovieDetail | null>(null);
  const [servers, setServers] = useState<EpisodeServer[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewEnabled, setPreviewEnabled] = useState(true);
  const [previewMuted, setPreviewMuted] = useState(true);
  const [previewReady, setPreviewReady] = useState(false);
  const navigate = useNavigate();
  const { isInMyList, toggleMyList } = useMyList();
  const { getProgress, getWatchedEpisodes } = useWatchHistory();
  const { t } = useLanguage();

  useEffect(() => {
    setPreviewReady(false);
    setPreviewMuted(true);
    setPreviewEnabled(true);
  }, [activeMovie?.slug]);

  useEffect(() => {
    if (!activeMovie) {
      setDetail(null);
      setServers([]);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    fetchMovieDetail(activeMovie.slug)
      .then((res) => {
        if (!cancelled) {
          setDetail(res.movie);
          setServers(res.episodes);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : t.modal.loadError);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeMovie, t.modal.loadError]);

  useEffect(() => {
    if (!activeMovie) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeMovieModal();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [activeMovie, closeMovieModal]);

  const previewStreamUrl = useMemo(() => {
    for (const srv of servers) {
      const ep = srv.server_data?.find((item) => Boolean(item.link_m3u8));
      if (ep?.link_m3u8) return ep.link_m3u8;
    }
    return '';
  }, [servers]);

  if (!activeMovie) return null;

  const movie = detail ?? activeMovie;
  const backdropUrl = getBackdropUrl(movie);
  const saved = isInMyList(movie.slug);
  const progress = getProgress(movie.slug);
  const preferredServerIdx = progress?.serverIndex ?? pickPreferredServerIndex(servers);
  const tmdbScore = movie.tmdb?.vote_average ?? 0;

  const handlePlayPrimary = () => {
    closeMovieModal();
    if (progress?.episodeSlug) {
      navigate(`/watch/${movie.slug}/${progress.episodeSlug}?sv=${preferredServerIdx}`);
    } else {
      const firstEp = servers[preferredServerIdx]?.server_data[0] ?? servers[0]?.server_data[0];
      navigate(
        firstEp
          ? `/watch/${movie.slug}/${firstEp.slug}?sv=${preferredServerIdx}`
          : `/watch/${movie.slug}`
      );
    }
  };

  return (
    <div
      onClick={closeMovieModal}
      className="fixed inset-0 z-50 flex items-end sm:items-start justify-center overflow-y-auto bg-black/80 p-0 sm:p-6 md:py-10 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-4xl max-h-[92dvh] sm:max-h-none overflow-y-auto sm:overflow-hidden rounded-t-2xl sm:rounded-xl bg-[#11131A] text-white shadow-[0_25px_80px_rgba(0,0,0,0.9)] ring-1 ring-white/12 animate-modalIn pb-[env(safe-area-inset-bottom)] sm:pb-0"
      >
        {/* 16:9 Live Preview Media Box */}
        <div className="relative aspect-video w-full overflow-hidden bg-[#090A0F]">
          {backdropUrl && (
            <img
              src={backdropUrl}
              alt={movie.name}
              className="h-full w-full object-cover"
            />
          )}
          <PreviewVideo
            key={movie.slug}
            src={previewStreamUrl}
            active={Boolean(activeMovie && previewEnabled && previewStreamUrl)}
            muted={previewMuted}
            skipIntroSeconds={90}
            onReady={() => setPreviewReady(true)}
            onAutoplayMuted={() => setPreviewMuted(true)}
            className="absolute inset-0 z-[1]"
          />
          <div className="pointer-events-none absolute inset-0 z-[2] bg-gradient-to-t from-[#11131A]/70 via-transparent to-black/30 sm:from-[#11131A] sm:via-[#11131A]/40 sm:to-black/30" />

          <button
            type="button"
            onClick={closeMovieModal}
            aria-label={t.modal.close}
            className="absolute top-3 right-3 sm:top-3.5 sm:right-3.5 z-20 flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-full border border-white/15 bg-black/65 text-white backdrop-blur-md hover:bg-white hover:text-black transition cursor-pointer"
          >
            <X className="h-4 w-4 sm:h-5 sm:w-5" />
          </button>

          {previewStreamUrl && (
            <div className="absolute bottom-3 right-3 sm:bottom-6 sm:right-6 z-20 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPreviewEnabled((v) => !v)}
                aria-label={previewEnabled ? t.hero.togglePreviewOff : t.hero.togglePreviewOn}
                title={previewEnabled ? t.hero.togglePreviewOff : t.hero.togglePreviewOn}
                className={`relative flex h-8 w-8 items-center justify-center rounded-full border backdrop-blur-md transition cursor-pointer ${
                  previewEnabled
                    ? 'border-white/50 bg-white/20 text-white'
                    : 'border-white/15 bg-black/60 text-neutral-400 hover:text-white'
                }`}
              >
                <Film className="h-3.5 w-3.5" />
                {previewEnabled && (
                  <span
                    className={`absolute -top-0.5 -right-0.5 h-1.5 w-1.5 rounded-full ${
                      previewReady ? 'bg-emerald-400' : 'bg-white/60 animate-pulse'
                    }`}
                  />
                )}
              </button>

              {previewEnabled && (
                <button
                  type="button"
                  onClick={() => setPreviewMuted((v) => !v)}
                  aria-label={previewMuted ? t.hero.unmutePreview : t.hero.mutePreview}
                  title={previewMuted ? t.hero.unmuteShort : t.hero.muteShort}
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-white/25 bg-black/60 text-white backdrop-blur-md transition hover:border-white/50 cursor-pointer"
                >
                  {previewMuted ? (
                    <VolumeX className="h-4 w-4 text-neutral-300" />
                  ) : (
                    <Volume2 className="h-4 w-4 text-emerald-400" />
                  )}
                </button>
              )}
            </div>
          )}

          {/* Desktop overlaid title & actions */}
          <div className="hidden sm:block sm:absolute sm:inset-x-0 sm:bottom-0 sm:z-10 sm:p-8 sm:pr-28">
            <h2 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-white drop-shadow">
              {movie.name}
            </h2>
            {movie.origin_name &&
              movie.origin_name.trim().toLowerCase() !== movie.name.trim().toLowerCase() && (
                <p className="mt-1 text-sm text-neutral-300">{movie.origin_name}</p>
              )}

            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handlePlayPrimary}
                className="inline-flex items-center gap-2 rounded-lg bg-white px-5 py-2.5 text-sm font-bold text-black transition-colors hover:bg-neutral-200 cursor-pointer"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>
                  {progress ? `${t.modal.continuePrefix} (${progress.episodeName})` : t.modal.playNow}
                </span>
              </button>

              <button
                type="button"
                onClick={() => toggleMyList(movie)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-black/50 px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:border-white/45 cursor-pointer"
              >
                {saved ? (
                  <>
                    <Check className="h-4 w-4 text-emerald-400" />
                    <span>{t.modal.saved}</span>
                  </>
                ) : (
                  <>
                    <Plus className="h-4 w-4" />
                    <span>{t.modal.myList}</span>
                  </>
                )}
              </button>

              <Link
                to={`/movie/${movie.slug}`}
                onClick={closeMovieModal}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-3.5 py-2 text-xs font-medium text-neutral-200 hover:bg-white/15"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>{t.modal.openFullPage}</span>
              </Link>
            </div>
          </div>
        </div>

        {/* Mobile title & actions below unobstructed preview */}
        <div className="sm:hidden px-4 pt-3 pb-2 space-y-3">
          <div>
            <h2 className="text-xl font-extrabold tracking-tight text-white">
              {movie.name}
            </h2>
            {movie.origin_name &&
              movie.origin_name.trim().toLowerCase() !== movie.name.trim().toLowerCase() && (
                <p className="mt-0.5 text-xs text-neutral-400">{movie.origin_name}</p>
              )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePlayPrimary}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg bg-white px-4 py-2.5 text-sm font-bold text-black hover:bg-neutral-200 cursor-pointer"
            >
              <Play className="h-4 w-4 fill-current shrink-0" />
              <span className="truncate">
                {progress ? `${t.modal.continuePrefix} (${progress.episodeName})` : t.modal.playNow}
              </span>
            </button>

            <button
              type="button"
              onClick={() => toggleMyList(movie)}
              aria-label={saved ? t.modal.saved : t.modal.myList}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-white/20 bg-white/5 px-3 py-2.5 text-xs font-semibold text-white cursor-pointer"
            >
              {saved ? (
                <Check className="h-4 w-4 text-emerald-400" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
              <span>{saved ? t.modal.saved : t.modal.myList}</span>
            </button>

            <Link
              to={`/movie/${movie.slug}`}
              onClick={closeMovieModal}
              title={t.modal.openFullPage}
              aria-label={t.modal.openFullPage}
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/10 text-neutral-200 hover:bg-white/15"
            >
              <ExternalLink className="h-4 w-4" />
            </Link>
          </div>
        </div>

        <div className="space-y-5 sm:space-y-6 p-4 sm:p-8 pt-2">
          <div className="grid gap-5 sm:gap-6 md:grid-cols-3">
            <div className="md:col-span-2 space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm font-semibold">
                {tmdbScore > 0 && (
                  <span className="text-emerald-400 font-bold">★ {tmdbScore.toFixed(1)}</span>
                )}
                {movie.year && <span className="text-neutral-200">{movie.year}</span>}
                {movie.quality && (
                  <span className="rounded border border-white/20 px-1.5 py-0.5 text-[11px]">
                    {movie.quality}
                  </span>
                )}
                {movie.episode_current && (
                  <span className="rounded bg-white/10 px-2 py-0.5 text-xs text-neutral-200">
                    {movie.episode_current}
                  </span>
                )}
                {movie.lang && <span className="text-neutral-300">• {movie.lang}</span>}
              </div>

              {loading && !detail ? (
                <div className="space-y-2 pt-1">
                  <div className="h-4 w-full rounded skeleton-shimmer" />
                  <div className="h-4 w-5/6 rounded skeleton-shimmer" />
                </div>
              ) : (
                <p className="text-xs sm:text-sm leading-relaxed text-neutral-300">
                  {detail?.content || t.modal.noDescription}
                </p>
              )}
            </div>

            <div className="space-y-2 text-xs sm:text-sm text-neutral-400">
              {detail?.category && detail.category.length > 0 && (
                <div>
                  <span className="text-neutral-500">{t.modal.genres} </span>
                  <span className="text-neutral-200">
                    {detail.category.map((c) => c.name).join(', ')}
                  </span>
                </div>
              )}
              {detail?.time && (
                <div>
                  <span className="text-neutral-500">{t.modal.duration} </span>
                  <span className="text-neutral-200">{detail.time}</span>
                </div>
              )}
              {detail?.episode_total && (
                <div>
                  <span className="text-neutral-500">{t.modal.totalEpisodes} </span>
                  <span className="text-neutral-200">{detail.episode_total}</span>
                </div>
              )}
              {detail?.actor && detail.actor.filter(Boolean).length > 0 && (
                <div>
                  <span className="text-neutral-500">{t.modal.cast} </span>
                  <span className="text-neutral-200">
                    {detail.actor.filter(Boolean).slice(0, 4).join(', ')}
                  </span>
                </div>
              )}
              {detail?.director && detail.director.filter(Boolean).length > 0 && (
                <div>
                  <span className="text-neutral-500">{t.modal.director} </span>
                  <span className="text-neutral-200">
                    {detail.director.filter(Boolean).join(', ')}
                  </span>
                </div>
              )}
            </div>
          </div>

          <div className="border-t border-white/10 pt-5">
            <h3 className="mb-3 text-sm sm:text-base font-bold text-white">{t.modal.episodesTitle}</h3>
            {error ? (
              <div className="rounded-md border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">
                {error}
              </div>
            ) : loading ? (
              <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                {Array.from({ length: 12 }).map((_, i) => (
                  <div key={i} className="h-9 rounded skeleton-shimmer" />
                ))}
              </div>
            ) : (
              <EpisodePicker
                servers={servers}
                activeServerIndex={preferredServerIdx}
                activeEpisodeSlug={progress?.episodeSlug}
                watchedEpisodeSlugs={getWatchedEpisodes(movie.slug)}
                onServerChange={(idx) => saveServerPref(servers[idx]?.server_name)}
                onSelectEpisode={(ep, serverIdx) => {
                  saveServerPref(servers[serverIdx]?.server_name);
                  closeMovieModal();
                  navigate(`/watch/${movie.slug}/${ep.slug}?sv=${serverIdx}`);
                }}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
