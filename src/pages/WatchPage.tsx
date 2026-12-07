import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Info,
  Plus,
} from 'lucide-react';
import { BrandLoader } from '../components/BrandLoader';
import { EpisodePicker } from '../components/EpisodePicker';
import { HlsPlayer } from '../components/HlsPlayer';
import { MovieRow } from '../components/MovieRow';
import { useLanguage } from '../context/LanguageContext';
import { useMyList } from '../hooks/useMyList';
import { useWatchHistory } from '../hooks/useWatchHistory';
import { fetchDonghuaList, fetchMovieDetail } from '../services/kkphim';
import { extractEpisodeNumber } from '../utils/episode';
import type { EpisodeServer, MovieDetail, MovieItem } from '../types/movie';
import { getBackdropUrl } from '../utils/format';

export function WatchPage() {
  const { slug, epSlug } = useParams<{ slug: string; epSlug?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const rawSv = searchParams.get('sv');
  const svParam = rawSv !== null && rawSv !== '' ? Number(rawSv) : NaN;
  const [movie, setMovie] = useState<MovieDetail | null>(null);
  const [servers, setServers] = useState<EpisodeServer[]>([]);
  const [related, setRelated] = useState<MovieItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const { isInMyList, toggleMyList } = useMyList();
  const { getProgress, saveProgress } = useWatchHistory();
  const { t, lang } = useLanguage();

  useEffect(() => {
    if (!slug) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });

    fetchMovieDetail(slug)
      .then((res) => {
        if (cancelled) return;
        setMovie(res.movie);
        setServers(res.episodes);

        const firstCat = res.movie.category?.[0]?.slug;
        fetchDonghuaList({ category: firstCat, page: 1, limit: 12 })
          .then((listRes) => {
            if (!cancelled) {
              setRelated(listRes.items.filter((m) => m.slug !== slug));
            }
          })
          .catch(() => {});
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Không thể tải phim');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [slug]);

  const savedProgress = slug ? getProgress(slug) : undefined;

  const activeServerIndex = useMemo(() => {
    if (Number.isInteger(svParam) && svParam >= 0 && svParam < servers.length) {
      return svParam;
    }
    if (
      savedProgress &&
      savedProgress.serverIndex >= 0 &&
      savedProgress.serverIndex < servers.length
    ) {
      return savedProgress.serverIndex;
    }
    return 0;
  }, [svParam, servers.length, savedProgress]);

  const activeServer = servers[activeServerIndex];
  const episodeList = activeServer?.server_data ?? [];

  const currentEpIndex = useMemo(() => {
    if (episodeList.length === 0) return -1;
    const targetSlug = epSlug || savedProgress?.episodeSlug;
    if (targetSlug) {
      const found = episodeList.findIndex((ep) => ep.slug === targetSlug);
      if (found >= 0) return found;
    }
    return 0;
  }, [episodeList, epSlug, savedProgress?.episodeSlug]);

  const currentEpisode = currentEpIndex >= 0 ? episodeList[currentEpIndex] : undefined;
  const prevEpisode = currentEpIndex > 0 ? episodeList[currentEpIndex - 1] : undefined;
  const nextEpisode =
    currentEpIndex >= 0 && currentEpIndex < episodeList.length - 1
      ? episodeList[currentEpIndex + 1]
      : undefined;

  const resumeTime = useMemo(() => {
    if (!savedProgress || !currentEpisode) return 0;
    if (savedProgress.episodeSlug === currentEpisode.slug) {
      return savedProgress.currentTime;
    }
    return 0;
  }, [savedProgress, currentEpisode]);

  const goToEpisode = useCallback(
    (targetSlug: string, serverIdx = activeServerIndex) => {
      if (!slug) return;
      navigate(`/watch/${slug}/${targetSlug}?sv=${serverIdx}`);
    },
    [slug, activeServerIndex, navigate]
  );

  const handleProgress = useCallback(
    (time: number, dur: number) => {
      if (!movie || !currentEpisode || !activeServer) return;
      saveProgress({
        slug: movie.slug,
        name: movie.name,
        origin_name: movie.origin_name,
        thumb_url: movie.thumb_url,
        poster_url: movie.poster_url,
        episodeSlug: currentEpisode.slug,
        episodeName: currentEpisode.name,
        serverIndex: activeServerIndex,
        serverName: activeServer.server_name,
        currentTime: time,
        duration: dur,
      });
    },
    [movie, currentEpisode, activeServer, activeServerIndex, saveProgress]
  );

  // Record initial visit to watch history once episode resolves
  useEffect(() => {
    if (!movie || !currentEpisode || !activeServer) return;
    if (savedProgress?.episodeSlug !== currentEpisode.slug) {
      saveProgress({
        slug: movie.slug,
        name: movie.name,
        origin_name: movie.origin_name,
        thumb_url: movie.thumb_url,
        poster_url: movie.poster_url,
        episodeSlug: currentEpisode.slug,
        episodeName: currentEpisode.name,
        serverIndex: activeServerIndex,
        serverName: activeServer.server_name,
        currentTime: 0,
        duration: 0,
      });
    }
  }, [movie, currentEpisode, activeServer, activeServerIndex, savedProgress?.episodeSlug, saveProgress]);

  if (loading && !movie) {
    return (
      <main className="mx-auto min-h-screen max-w-[1400px] px-4 pt-20 pb-12 sm:px-8">
        <BrandLoader variant="section" className="min-h-[70vh]" />
      </main>
    );
  }

  if (error || !movie) {
    return (
      <main className="mx-auto flex min-h-screen max-w-2xl flex-col items-center justify-center px-4 text-center">
        <p className="text-lg font-bold text-red-400">{error || t.watch.notFound}</p>
        <Link
          to="/"
          className="mt-4 inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2 text-sm font-bold text-black"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>{t.watch.backHomeBtn}</span>
        </Link>
      </main>
    );
  }

  const saved = isInMyList(movie.slug);

  return (
    <main className="min-h-screen bg-[#090A0F] pt-20 pb-12">
      {loading && <BrandLoader variant="page-overlay" />}
      <div className="mx-auto max-w-[1400px] px-4 sm:px-8">
        {/* Top bar */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              to={`/movie/${movie.slug}`}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 transition"
              title={t.watch.backToDetail}
            >
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <div className="min-w-0">
              <h1 className="truncate text-base sm:text-xl font-bold text-white">
                {movie.name}
                {currentEpisode && (
                  <span className="ml-2 text-neutral-300">• {currentEpisode.name}</span>
                )}
              </h1>
              <p className="truncate text-xs text-neutral-400">
                {movie.origin_name}
                {activeServer ? ` • Server: ${activeServer.server_name}` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => toggleMyList(movie)}
              className="inline-flex items-center gap-1.5 rounded-md border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20 cursor-pointer"
            >
              {saved ? (
                <>
                  <Check className="h-4 w-4 text-emerald-400" />
                  <span>{t.watch.saved}</span>
                </>
              ) : (
                <>
                  <Plus className="h-4 w-4" />
                  <span>{t.watch.saveMovie}</span>
                </>
              )}
            </button>

            <Link
              to={`/movie/${movie.slug}`}
              className="inline-flex items-center gap-1.5 rounded-md border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20"
            >
              <Info className="h-4 w-4" />
              <span>{t.watch.details}</span>
            </Link>
          </div>
        </div>

        {/* Video Player with Subtle Cinema Ambient Glow */}
        <div className="relative">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -inset-6 rounded-3xl bg-[radial-gradient(ellipse_at_center,rgba(255,255,255,0.06),transparent_70%)]"
          />
          <div className="relative z-10">
            {currentEpisode ? (
              <HlsPlayer
                key={`${movie.slug}-${activeServerIndex}-${currentEpisode.slug}`}
                m3u8Url={currentEpisode.link_m3u8}
                title={`${movie.name} - ${currentEpisode.name}`}
                poster={getBackdropUrl(movie)}
                initialTime={resumeTime}
                hasNextEpisode={Boolean(nextEpisode)}
                nextEpisodeName={nextEpisode?.name}
                onProgress={handleProgress}
                onNextEpisode={() => nextEpisode && goToEpisode(nextEpisode.slug)}
              />
            ) : (
              <div className="flex aspect-video w-full items-center justify-center rounded-lg border border-white/10 bg-[#11131A] text-sm text-neutral-400">
                {t.watch.noPlayLink}
              </div>
            )}
          </div>
        </div>

        {/* Prev / Next bar */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#11131A] px-4 py-3">
          <div className="text-xs sm:text-sm text-neutral-300">
            {t.watch.nowPlaying}{' '}
            <strong className="text-white">
              {currentEpisode?.name || 'N/A'}
            </strong>
            {movie.episode_current && (
              <span className="ml-2 text-neutral-400">({movie.episode_current})</span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!prevEpisode}
              onClick={() => prevEpisode && goToEpisode(prevEpisode.slug)}
              className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-3 py-1.5 text-xs sm:text-sm font-semibold text-white disabled:opacity-35 hover:bg-white/20 cursor-pointer disabled:cursor-not-allowed"
            >
              <ChevronLeft className="h-4 w-4" />
              <span>{t.watch.prevEp}</span>
            </button>

            <button
              type="button"
              disabled={!nextEpisode}
              onClick={() => nextEpisode && goToEpisode(nextEpisode.slug)}
              className="inline-flex items-center gap-1 rounded-lg bg-white px-3.5 py-1.5 text-xs sm:text-sm font-bold text-black disabled:opacity-35 hover:bg-neutral-200 cursor-pointer disabled:cursor-not-allowed"
            >
              <span>{t.watch.nextEp}</span>
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Episode Picker */}
        <section className="mt-6 rounded-xl border border-white/10 bg-[#11131A] p-4 sm:p-6">
          <h2 className="mb-4 text-lg font-bold text-white">{t.watch.episodesTitle}</h2>
          <EpisodePicker
            servers={servers}
            activeServerIndex={activeServerIndex}
            activeEpisodeSlug={currentEpisode?.slug}
            onServerChange={(srvIdx) => {
              const targetServer = servers[srvIdx];
              const currentNum = extractEpisodeNumber(
                currentEpisode?.slug || currentEpisode?.name
              );
              const matchedEp =
                targetServer?.server_data.find((e) => e.slug === currentEpisode?.slug) ||
                (currentNum > 0
                  ? targetServer?.server_data.find(
                      (e) => extractEpisodeNumber(e.slug || e.name) === currentNum
                    )
                  : undefined);
              const nextEpSlug = matchedEp?.slug || targetServer?.server_data[0]?.slug;
              if (nextEpSlug) {
                goToEpisode(nextEpSlug, srvIdx);
              } else {
                const next = new URLSearchParams(searchParams);
                next.set('sv', String(srvIdx));
                setSearchParams(next);
              }
            }}
            onSelectEpisode={(ep, srvIdx) => goToEpisode(ep.slug, srvIdx)}
          />
        </section>

        {/* Synopsis */}
        {movie.content && (
          <section className="mt-6 rounded-xl border border-white/10 bg-[#11131A] p-4 sm:p-6">
            <h2 className="mb-2 text-base font-bold text-white">
              {lang === 'en' ? 'Synopsis' : 'Nội dung phim'}
            </h2>
            <p className="text-sm leading-relaxed text-neutral-300">{movie.content}</p>
          </section>
        )}
      </div>

      {related.length > 0 && (
        <div className="mt-8">
          <MovieRow
            title={lang === 'en' ? 'You May Also Like' : 'Có thể bạn cũng thích'}
            movies={related}
          />
        </div>
      )}
    </main>
  );
}
