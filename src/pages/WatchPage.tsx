import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Info,
  Lightbulb,
  LightbulbOff,
  Plus,
  Server,
  Share2,
} from 'lucide-react';
import { BrandLoader } from '../components/BrandLoader';
import { EpisodePicker } from '../components/EpisodePicker';
import { HlsPlayer } from '../components/HlsPlayer';
import { MovieCommunitySection } from '../components/MovieCommunitySection';
import { MovieRow } from '../components/MovieRow';
import { useLanguage } from '../context/LanguageContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useMyList } from '../hooks/useMyList';
import { useWatchHistory } from '../hooks/useWatchHistory';
import {
  createSessionId,
  getOrCreateViewerId,
  sendWatchLeave,
  sendWatchPing,
} from '../services/liveStats';
import { fetchDonghuaList, fetchMovieDetail } from '../services/kkphim';
import { extractEpisodeNumber } from '../utils/episode';
import {
  extractServerPref,
  pickPreferredServerIndex,
  saveServerPref,
  type AudioPref,
} from '../utils/serverPreference';
import type { EpisodeServer, MovieDetail, MovieItem } from '../types/movie';
import { formatTime, getBackdropUrl } from '../utils/format';

const recentViewMap = new Map<string, number>();

const AUDIO_LABELS: Record<AudioPref, string> = {
  vietsub: 'Vietsub',
  'thuyet-minh': 'Thuyết Minh',
  'long-tieng': 'Lồng Tiếng',
};
const AUDIO_ORDER: AudioPref[] = ['vietsub', 'thuyet-minh', 'long-tieng'];

interface ParsedServerChip {
  idx: number;
  srv: EpisodeServer;
  audio: AudioPref;
  is4k: boolean;
  isHls: boolean;
  label: string;
}

function parseServerChip(serverName: string): Omit<ParsedServerChip, 'idx' | 'srv'> {
  const raw = String(serverName || '').trim();
  const audio = extractServerPref(raw).audio;
  const is4k = /\b4k\b|2160p/i.test(raw);
  const isHls = /\bhls\b/i.test(raw);
  let label = raw
    .replace(/\(embed\)/gi, '')
    .replace(/\(không\s*qc\s*•?\s*hls\)/gi, '')
    .replace(/\(hls\)/gi, '')
    .replace(/hhpanda/gi, '')
    .replace(/\b(vietsub|thuyết\s*minh|thuyet\s*minh|lồng\s*tiếng|long\s*tieng)\b/gi, '');
  if (is4k) {
    label = label.replace(/\b(4k|2160p)\b/gi, '');
  }
  label = label
    .replace(/[•\-–|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!label) {
    label = is4k ? 'Ultra' : 'VIP';
  }
  return { audio, is4k, isHls, label };
}

export function WatchPage() {
  const { slug, epSlug } = useParams<{ slug: string; epSlug?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const rawSv = searchParams.get('sv');
  const svParam = rawSv !== null && rawSv !== '' ? Number(rawSv) : NaN;
  const rawT = searchParams.get('t');
  const tParam = rawT !== null && rawT !== '' ? Number.parseInt(rawT, 10) : NaN;
  const [movie, setMovie] = useState<MovieDetail | null>(null);
  const [servers, setServers] = useState<EpisodeServer[]>([]);
  const [related, setRelated] = useState<MovieItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lightsOut, setLightsOut] = useState(false);
  const [shareToast, setShareToast] = useState<string | null>(null);
  const [liveCounts, setLiveCounts] = useState<{
    movieWatching: number;
    movieViews: number;
  } | null>(null);
  const latestTimeRef = useRef(0);

  const { isInMyList, toggleMyList } = useMyList();
  const {
    getProgress,
    saveProgress,
    getWatchedEpisodes,
    recordWatchTime,
    markUpdateSeen,
  } = useWatchHistory();
  const { t, lang } = useLanguage();

  useEffect(() => {
    if (!movie?.slug) return;
    markUpdateSeen(movie.slug, movie.episode_current);
  }, [movie?.slug, movie?.episode_current, markUpdateSeen]);

  useEffect(() => {
    if (!slug) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setLiveCounts(null);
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
    return pickPreferredServerIndex(servers);
  }, [svParam, servers, savedProgress]);

  const activeServer = servers[activeServerIndex];
  const episodeList = activeServer?.server_data ?? [];

  const audioGroups = useMemo(() => {
    const bucket = new Map<AudioPref, ParsedServerChip[]>();
    servers.forEach((srv, idx) => {
      const parsed = parseServerChip(srv.server_name);
      const list = bucket.get(parsed.audio) ?? [];
      list.push({ idx, srv, ...parsed });
      bucket.set(parsed.audio, list);
    });
    return AUDIO_ORDER.filter((audio) => (bucket.get(audio)?.length ?? 0) > 0).map((audio) => ({
      audio,
      label: AUDIO_LABELS[audio],
      items: bucket.get(audio)!,
    }));
  }, [servers]);

  const activeAudio: AudioPref = useMemo(() => {
    if (activeServer) {
      return extractServerPref(activeServer.server_name).audio;
    }
    return audioGroups[0]?.audio ?? 'vietsub';
  }, [activeServer, audioGroups]);

  const visibleServers = useMemo(() => {
    return audioGroups.find((g) => g.audio === activeAudio)?.items ?? audioGroups[0]?.items ?? [];
  }, [audioGroups, activeAudio]);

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
    if (Number.isFinite(tParam) && tParam > 0) {
      return tParam;
    }
    if (!savedProgress || !currentEpisode) return 0;
    if (savedProgress.episodeSlug === currentEpisode.slug) {
      return savedProgress.currentTime;
    }
    return 0;
  }, [tParam, savedProgress, currentEpisode]);

  useDocumentTitle(
    movie ? (currentEpisode ? `${movie.name} - ${currentEpisode.name}` : movie.name) : null
  );

  useEffect(() => {
    if (!lightsOut) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightsOut(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightsOut]);

  useEffect(() => {
    if (!shareToast) return;
    const timer = window.setTimeout(() => setShareToast(null), 2600);
    return () => window.clearTimeout(timer);
  }, [shareToast]);

  const handleShareTimestamp = useCallback(
    async (seconds?: number) => {
      if (!movie || !currentEpisode) return;
      const targetSec = Math.max(
        0,
        Math.floor(seconds !== undefined ? seconds : latestTimeRef.current)
      );
      const url = `${window.location.origin}/watch/${movie.slug}/${currentEpisode.slug}?sv=${activeServerIndex}&t=${targetSec}`;

      try {
        if (navigator.clipboard && window.isSecureContext) {
          await navigator.clipboard.writeText(url);
        } else {
          const textarea = document.createElement('textarea');
          textarea.value = url;
          textarea.style.position = 'fixed';
          textarea.style.opacity = '0';
          document.body.appendChild(textarea);
          textarea.select();
          document.execCommand('copy');
          document.body.removeChild(textarea);
        }
      } catch {
        // Ignore clipboard errors; still show confirmation with formatted timestamp
      }
      setShareToast(`${t.player.shareCopiedPrefix} ${formatTime(targetSec)}`);
    },
    [movie, currentEpisode, activeServerIndex, t.player.shareCopiedPrefix]
  );

  const goToEpisode = useCallback(
    (targetSlug: string, serverIdx = activeServerIndex) => {
      if (!slug) return;
      navigate(`/watch/${slug}/${targetSlug}?sv=${serverIdx}`);
    },
    [slug, activeServerIndex, navigate]
  );

  const handleSwitchServer = useCallback(
    (srvIdx: number) => {
      const targetServer = servers[srvIdx];
      saveServerPref(targetServer?.server_name);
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
      if (nextEpSlug && slug) {
        if (matchedEp && latestTimeRef.current > 3) {
          navigate(
            `/watch/${slug}/${nextEpSlug}?sv=${srvIdx}&t=${Math.floor(latestTimeRef.current)}`
          );
        } else {
          goToEpisode(nextEpSlug, srvIdx);
        }
      } else {
        const next = new URLSearchParams(searchParams);
        next.set('sv', String(srvIdx));
        setSearchParams(next);
      }
    },
    [servers, currentEpisode, slug, navigate, goToEpisode, searchParams, setSearchParams]
  );

  const handleSelectAudio = useCallback(
    (targetAudio: AudioPref) => {
      const group = audioGroups.find((g) => g.audio === targetAudio);
      if (!group || group.items.length === 0) return;
      const currentIs4k = activeServer ? /\b4k\b|2160p/i.test(activeServer.server_name) : false;
      const target =
        (currentIs4k ? group.items.find((it) => it.is4k) : undefined) ?? group.items[0];
      if (target && target.idx !== activeServerIndex) {
        handleSwitchServer(target.idx);
      }
    },
    [audioGroups, activeServer, activeServerIndex, handleSwitchServer]
  );

  const handleProgress = useCallback(
    (time: number, dur: number) => {
      latestTimeRef.current = time;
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

  useEffect(() => {
    const movieSlug = movie?.slug;
    const episodeSlug = currentEpisode?.slug;
    if (!movieSlug || !episodeSlug) return;

    let disposed = false;
    const sessionId = createSessionId();
    const viewerId = getOrCreateViewerId();
    const movieTitle = movie.name;
    const episodeName = currentEpisode.name;
    const thumbUrl = movie.thumb_url || movie.poster_url || '';

    const viewKey = `${movieSlug}:${episodeSlug}`;
    const now = Date.now();
    const lastViewTs = recentViewMap.get(viewKey) || 0;
    const isNewView = !lastViewTs || now - lastViewTs > 10000;
    if (isNewView) {
      recentViewMap.set(viewKey, now);
    }

    const doPing = async (countAsNewView: boolean) => {
      const res = await sendWatchPing({
        sessionId,
        viewerId,
        slug: movieSlug,
        title: movieTitle,
        episode: episodeName,
        thumbUrl,
        isNewView: countAsNewView,
      });
      if (!disposed && res) {
        setLiveCounts({
          movieWatching: res.movieWatching,
          movieViews: res.movieViews,
        });
      }
    };

    void doPing(isNewView);

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void doPing(false);
      }
    }, 25000);

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void doPing(false);
      }
    };

    const onPageHide = () => {
      sendWatchLeave(sessionId);
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onPageHide);

    return () => {
      disposed = true;
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onPageHide);
      sendWatchLeave(sessionId);
    };
  }, [movie?.slug, movie?.name, movie?.thumb_url, movie?.poster_url, currentEpisode?.slug, currentEpisode?.name]);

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
  const currentEpNum = extractEpisodeNumber(currentEpisode?.slug || currentEpisode?.name);
  const movieEpCurrentNum = extractEpisodeNumber(movie.episode_current);
  const episodeStatusBadge = movie.episode_current
    ? movieEpCurrentNum === 0 || movieEpCurrentNum >= currentEpNum
      ? `(${movie.episode_current})`
      : episodeList.length > 1
        ? `(${episodeList.length} ${lang === 'en' ? 'eps' : 'tập'})`
        : ''
    : episodeList.length > 1
      ? `(${episodeList.length} ${lang === 'en' ? 'eps' : 'tập'})`
      : '';

  return (
    <main className="min-h-screen bg-[#090A0F] pt-[calc(4.5rem+env(safe-area-inset-top))] sm:pt-20 pb-24 md:pb-12">
      {loading && <BrandLoader variant="page-overlay" />}
      {lightsOut && (
        <div
          aria-hidden="true"
          onClick={() => setLightsOut(false)}
          className="fixed inset-0 z-[45] bg-black/92 cursor-pointer"
        />
      )}
      {shareToast &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed bottom-20 md:bottom-6 left-1/2 z-[60] -translate-x-1/2 rounded-full border border-emerald-400/30 bg-[#12151E]/95 px-4 py-2 text-xs sm:text-sm font-semibold text-emerald-300 shadow-2xl backdrop-blur-md animate-fadeIn">
            {shareToast}
          </div>,
          document.body
        )}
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
              {liveCounts && (
                <div className="mt-1 inline-flex items-center gap-2 text-[11px] font-medium text-neutral-300">
                  <span className="inline-flex items-center gap-1.5 text-emerald-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    <span>
                      {liveCounts.movieWatching.toLocaleString()} {t.watch.watchingNowSuffix}
                    </span>
                  </span>
                  <span className="text-neutral-600">•</span>
                  <span className="text-neutral-300">
                    {liveCounts.movieViews.toLocaleString()} {t.watch.viewsSuffix}
                  </span>
                </div>
              )}
            </div>
          </div>

          <div className="hidden sm:flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setLightsOut((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                lightsOut
                  ? 'border-amber-400/40 bg-amber-400/15 text-amber-200 hover:bg-amber-400/25'
                  : 'border-white/20 bg-white/10 text-white hover:bg-white/20'
              }`}
            >
              {lightsOut ? (
                <LightbulbOff className="h-4 w-4" />
              ) : (
                <Lightbulb className="h-4 w-4" />
              )}
              <span>{lightsOut ? t.watch.lightsOn : t.watch.lightsOut}</span>
            </button>

            <button
              type="button"
              onClick={() => handleShareTimestamp()}
              className="inline-flex items-center gap-1.5 rounded-md border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20 cursor-pointer"
            >
              <Share2 className="h-4 w-4" />
              <span>{t.watch.shareBtn}</span>
            </button>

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
        <div className={lightsOut ? 'relative z-[50]' : 'relative'}>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -inset-6 rounded-3xl bg-[radial-gradient(ellipse_at_center,rgba(255,255,255,0.06),transparent_70%)]"
          />
          <div className="relative z-10">
            {currentEpisode ? (
              <HlsPlayer
                key={`${movie.slug}-${activeServerIndex}-${currentEpisode.slug}`}
                m3u8Url={currentEpisode.link_m3u8}
                embedUrl={currentEpisode.link_embed}
                serverLabel={activeServer?.server_name}
                title={`${movie.name} - ${currentEpisode.name}`}
                poster={getBackdropUrl(movie)}
                initialTime={resumeTime}
                hasNextEpisode={Boolean(nextEpisode)}
                nextEpisodeName={nextEpisode?.name}
                nextEpisodeM3u8Url={nextEpisode?.link_m3u8}
                nextEpisodeEmbedUrl={nextEpisode?.link_embed}
                lightsOut={lightsOut}
                onToggleLightsOut={() => setLightsOut((v) => !v)}
                onShareTimestamp={handleShareTimestamp}
                onProgress={handleProgress}
                onWatchTick={(delta) => recordWatchTime(delta, movie)}
                onNextEpisode={() => nextEpisode && goToEpisode(nextEpisode.slug)}
              />
            ) : (
              <div className="flex aspect-video w-full items-center justify-center rounded-lg border border-white/10 bg-[#11131A] text-sm text-neutral-400">
                {t.watch.noPlayLink}
              </div>
            )}
          </div>
        </div>

        {/* Mobile quick actions bar right below player */}
        <div className="mt-3 grid grid-cols-4 gap-1.5 sm:hidden">
          <button
            type="button"
            onClick={() => setLightsOut((v) => !v)}
            className={`inline-flex items-center justify-center gap-1 rounded-md border px-2 py-2 text-[11px] font-semibold transition cursor-pointer ${
              lightsOut
                ? 'border-amber-400/40 bg-amber-400/15 text-amber-200'
                : 'border-white/15 bg-white/10 text-white'
            }`}
          >
            {lightsOut ? (
              <LightbulbOff className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <Lightbulb className="h-3.5 w-3.5 shrink-0" />
            )}
            <span className="truncate">{lightsOut ? t.watch.lightsOn : t.watch.lightsOut}</span>
          </button>

          <button
            type="button"
            onClick={() => handleShareTimestamp()}
            className="inline-flex items-center justify-center gap-1 rounded-md border border-white/15 bg-white/10 px-2 py-2 text-[11px] font-semibold text-white cursor-pointer"
          >
            <Share2 className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{t.watch.shareBtn}</span>
          </button>

          <button
            type="button"
            onClick={() => toggleMyList(movie)}
            className="inline-flex items-center justify-center gap-1 rounded-md border border-white/15 bg-white/10 px-2 py-2 text-[11px] font-semibold text-white cursor-pointer"
          >
            {saved ? (
              <Check className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
            ) : (
              <Plus className="h-3.5 w-3.5 shrink-0" />
            )}
            <span className="truncate">{saved ? t.watch.saved : t.watch.saveMovie}</span>
          </button>

          <Link
            to={`/movie/${movie.slug}`}
            className="inline-flex items-center justify-center gap-1 rounded-md border border-white/15 bg-white/10 px-2 py-2 text-[11px] font-semibold text-white"
          >
            <Info className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{t.watch.details}</span>
          </Link>
        </div>

        {/* Unified Server Switcher & Prev/Next Bar */}
        <div className="mt-3 rounded-xl border border-white/10 bg-[#11131A] divide-y divide-white/[0.07]">
          {servers.length > 0 && (
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between px-3.5 py-2.5 sm:px-4">
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-300">
                  <Server className="h-3.5 w-3.5 text-sky-400 shrink-0" />
                  <span>{t.watch.switchServer}</span>
                </span>

                {audioGroups.length > 1 ? (
                  <div className="inline-flex items-center rounded-lg border border-white/10 bg-[#090A0F]/80 p-0.5">
                    {audioGroups.map((group) => {
                      const active = group.audio === activeAudio;
                      return (
                        <button
                          key={group.audio}
                          type="button"
                          onClick={() => handleSelectAudio(group.audio)}
                          className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                            active
                              ? 'bg-white/15 text-white shadow-sm'
                              : 'text-neutral-400 hover:text-neutral-200'
                          }`}
                        >
                          {group.label}
                        </button>
                      );
                    })}
                  </div>
                ) : audioGroups.length === 1 ? (
                  <span className="rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[11px] font-medium text-neutral-300">
                    {audioGroups[0].label}
                  </span>
                ) : null}
              </div>

              <div className="flex flex-nowrap overflow-x-auto no-scrollbar sm:flex-wrap items-center gap-1.5 pb-0.5 sm:pb-0">
                {visibleServers.map(({ idx, is4k, isHls, label, srv }) => {
                  const active = idx === activeServerIndex;
                  return (
                    <button
                      key={`${srv.server_name}-${idx}`}
                      type="button"
                      onClick={() => handleSwitchServer(idx)}
                      title={srv.server_name}
                      className={`shrink-0 inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                        active
                          ? 'bg-white text-black font-bold shadow'
                          : is4k
                            ? 'border border-amber-400/35 bg-amber-400/10 text-amber-200 hover:bg-amber-400/20 hover:text-white'
                            : 'bg-white/[0.06] text-neutral-300 hover:bg-white/15 hover:text-white'
                      }`}
                    >
                      {is4k && (
                        <span className="rounded bg-amber-400 px-1.5 py-0.5 text-[10px] font-extrabold leading-none tracking-wide text-black">
                          4K
                        </span>
                      )}
                      <span>{label}</span>
                      {isHls && (
                        <span
                          className={`rounded px-1 py-0.5 text-[9px] font-bold leading-none uppercase ${
                            active
                              ? 'bg-emerald-600/20 text-emerald-800'
                              : 'bg-emerald-500/15 text-emerald-300'
                          }`}
                        >
                          HLS
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Prev / Next row */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5 sm:px-4">
            <div className="text-xs sm:text-sm text-neutral-300">
              {t.watch.nowPlaying}{' '}
              <strong className="text-white">{currentEpisode?.name || 'N/A'}</strong>
              {episodeStatusBadge && (
                <span className="ml-2 text-neutral-400">{episodeStatusBadge}</span>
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
        </div>

        {/* Episode Picker */}
        <section className="mt-6 rounded-xl border border-white/10 bg-[#11131A] p-4 sm:p-6">
          <h2 className="mb-4 text-lg font-bold text-white">{t.watch.episodesTitle}</h2>
          <EpisodePicker
            servers={servers}
            activeServerIndex={activeServerIndex}
            activeEpisodeSlug={currentEpisode?.slug}
            watchedEpisodeSlugs={getWatchedEpisodes(movie.slug)}
            onSelectEpisode={(ep, srvIdx) => {
              saveServerPref(servers[srvIdx]?.server_name);
              goToEpisode(ep.slug, srvIdx);
            }}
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

        {/* Community Ratings & Comments */}
        <MovieCommunitySection slug={movie.slug} episodeName={currentEpisode?.name} />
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
