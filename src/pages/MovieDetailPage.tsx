import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Check, Film, Play, Plus, Volume2, VolumeX } from 'lucide-react';
import { BrandLoader } from '../components/BrandLoader';
import { EpisodePicker } from '../components/EpisodePicker';
import { MovieCommunitySection } from '../components/MovieCommunitySection';
import { MovieRow } from '../components/MovieRow';
import { PreviewVideo } from '../components/PreviewVideo';
import { useLanguage } from '../context/LanguageContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useMyList } from '../hooks/useMyList';
import { useWatchHistory } from '../hooks/useWatchHistory';
import { fetchDonghuaList, fetchMovieDetail } from '../services/kkphim';
import type { EpisodeServer, MovieDetail, MovieItem } from '../types/movie';
import { getBackdropUrl, getPosterUrl } from '../utils/format';
import { pickPreferredServerIndex, saveServerPref } from '../utils/serverPreference';

export function MovieDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const [movie, setMovie] = useState<MovieDetail | null>(null);
  const [servers, setServers] = useState<EpisodeServer[]>([]);
  const [related, setRelated] = useState<MovieItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [previewEnabled, setPreviewEnabled] = useState(true);
  const [previewMuted, setPreviewMuted] = useState(true);
  const [previewReady, setPreviewReady] = useState(false);
  const [heroInView, setHeroInView] = useState(true);
  const [pageVisible, setPageVisible] = useState(() =>
    typeof document === 'undefined' ? true : document.visibilityState === 'visible'
  );

  const heroContainerRef = useRef<HTMLDivElement>(null);

  const { isInMyList, toggleMyList } = useMyList();
  const { getProgress, getWatchedEpisodes } = useWatchHistory();
  const { t } = useLanguage();
  useDocumentTitle(movie?.name);

  useEffect(() => {
    setPreviewReady(false);
    setPreviewMuted(true);
    setPreviewEnabled(true);
  }, [slug]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onVisibility = () => {
      setPageVisible(document.visibilityState === 'visible');
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  useEffect(() => {
    const el = heroContainerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]) setHeroInView(entries[0].isIntersecting);
      },
      { threshold: 0.15 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [loading, movie?.slug]);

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
        fetchDonghuaList({
          category: firstCat,
          page: 1,
          limit: 14,
        })
          .then((listRes) => {
            if (!cancelled) {
              setRelated(listRes.items.filter((m) => m.slug !== slug));
            }
          })
          .catch(() => {});
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Không thể tải chi tiết phim');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [slug]);

  const previewStreamUrl = useMemo(() => {
    for (const srv of servers) {
      const ep = srv.server_data?.find((item) => Boolean(item.link_m3u8));
      if (ep?.link_m3u8) return ep.link_m3u8;
    }
    return '';
  }, [servers]);

  if (loading && !movie) {
    return (
      <main className="min-h-screen bg-[#090A0F] pt-20 pb-24 md:pb-10">
        <BrandLoader variant="section" className="min-h-[72vh]" />
      </main>
    );
  }

  if (error || !movie) {
    return (
      <main className="mx-auto flex min-h-screen max-w-3xl flex-col items-center justify-center px-4 text-center pb-24 md:pb-10">
        <p className="text-lg font-bold text-red-400">{error || t.detail.notFound}</p>
        <Link
          to="/"
          className="mt-4 inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2 text-sm font-bold text-black"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>{t.detail.backHomeBtn}</span>
        </Link>
      </main>
    );
  }

  const backdropUrl = getBackdropUrl(movie);
  const posterUrl = getPosterUrl(movie);
  const saved = isInMyList(movie.slug);
  const progress = getProgress(movie.slug);
  const preferredServerIdx = progress?.serverIndex ?? pickPreferredServerIndex(servers);
  const tmdbScore = movie.tmdb?.vote_average ?? 0;

  const handlePlay = () => {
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
    <main className="min-h-screen bg-[#090A0F] pb-24 md:pb-10">
      {loading && <BrandLoader variant="page-overlay" />}

      {/* Unified Mobile 16:9 Live Preview + Desktop Full-Bleed Backdrop */}
      <div
        ref={heroContainerRef}
        className="relative w-full pt-[calc(4rem+env(safe-area-inset-top))] sm:pt-20 sm:min-h-[58vh] sm:pb-10 sm:overflow-hidden"
      >
        <div className="relative aspect-video w-full overflow-hidden bg-black sm:aspect-auto sm:absolute sm:inset-0">
          {backdropUrl && (
            <img
              src={backdropUrl}
              alt={movie.name}
              className="absolute inset-0 h-full w-full object-cover opacity-90 sm:opacity-45"
            />
          )}
          <PreviewVideo
            key={movie.slug}
            src={previewStreamUrl}
            active={Boolean(previewEnabled && previewStreamUrl && heroInView && pageVisible)}
            muted={previewMuted}
            skipIntroSeconds={90}
            onReady={() => setPreviewReady(true)}
            onAutoplayMuted={() => setPreviewMuted(true)}
            className="absolute inset-0 z-[1]"
          />
          <div className="pointer-events-none absolute inset-0 z-[2] bg-gradient-to-t from-[#090A0F] via-transparent to-black/35 sm:hidden" />
          <div className="pointer-events-none hidden sm:block absolute inset-0 z-[2] bg-gradient-to-r from-[#090A0F] via-[#090A0F]/85 to-[#090A0F]/40" />
          <div className="pointer-events-none hidden sm:block absolute inset-0 z-[2] bg-gradient-to-t from-[#090A0F] via-transparent to-black/60" />

          <Link
            to="/"
            aria-label={t.detail.backHome}
            className="sm:hidden absolute top-3 left-3 z-20 flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-black/60 text-white backdrop-blur-md"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>

          {previewStreamUrl && (
            <div className="absolute bottom-3 right-3 sm:bottom-6 sm:right-10 z-20 flex items-center gap-2">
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
        </div>

        {/* Info & CTA Block */}
        <div className="relative z-10 mx-auto max-w-[1600px] px-4 pt-3 sm:pt-0 sm:px-8 lg:px-12">
          <Link
            to="/"
            className="hidden sm:inline-flex mb-6 items-center gap-1.5 text-xs sm:text-sm font-medium text-neutral-300 hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>{t.detail.backHome}</span>
          </Link>

          {/* Compact Mobile Poster + Heading Row */}
          <div className="sm:hidden mb-3 flex items-start gap-3.5">
            {posterUrl && (
              <div className="w-24 shrink-0 overflow-hidden rounded-lg shadow-xl ring-1 ring-white/15">
                <img src={posterUrl} alt={movie.name} className="aspect-[2/3] w-full object-cover" />
              </div>
            )}
            <div className="min-w-0 flex-1 space-y-1.5">
              <h1 className="text-xl font-extrabold leading-snug tracking-tight text-white">
                {movie.name}
              </h1>
              {movie.origin_name && (
                <p className="truncate text-xs text-neutral-300">{movie.origin_name}</p>
              )}
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[11px] font-semibold">
                {tmdbScore > 0 && (
                  <span className="text-emerald-400 font-bold">★ {tmdbScore.toFixed(1)}</span>
                )}
                {movie.year && <span>{movie.year}</span>}
                {movie.quality && (
                  <span className="rounded border border-white/30 px-1.5 py-0.5 text-[10px]">
                    {movie.quality}
                  </span>
                )}
                {movie.episode_current && (
                  <span className="rounded bg-white/15 px-1.5 py-0.5 text-[11px] font-semibold text-white">
                    {movie.episode_current}
                  </span>
                )}
              </div>
              {(movie.lang || movie.time) && (
                <p className="text-[11px] text-neutral-400 truncate">
                  {[movie.lang, movie.time].filter(Boolean).join(' • ')}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-col gap-4 sm:gap-6 md:flex-row md:items-end">
            {posterUrl && (
              <div className="hidden sm:block w-44 md:w-52 shrink-0 overflow-hidden rounded-lg shadow-2xl ring-1 ring-white/20">
                <img src={posterUrl} alt={movie.name} className="aspect-[2/3] w-full object-cover" />
              </div>
            )}

            <div className="max-w-3xl space-y-3 sm:space-y-4">
              <div className="hidden sm:block space-y-3">
                <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-white">
                  {movie.name}
                </h1>
                {movie.origin_name && (
                  <p className="text-base text-neutral-300">{movie.origin_name}</p>
                )}

                <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm font-semibold">
                  {tmdbScore > 0 && (
                    <span className="text-emerald-400 font-bold">★ {tmdbScore.toFixed(1)} TMDB</span>
                  )}
                  {movie.year && <span>{movie.year}</span>}
                  {movie.quality && (
                    <span className="rounded border border-white/30 px-1.5 py-0.5 text-[11px]">
                      {movie.quality}
                    </span>
                  )}
                  {movie.episode_current && (
                    <span className="rounded bg-white/15 px-2 py-0.5 text-xs font-semibold text-white">
                      {movie.episode_current}
                    </span>
                  )}
                  {movie.lang && <span className="text-neutral-300">• {movie.lang}</span>}
                  {movie.time && <span className="text-neutral-400">• {movie.time}</span>}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 pt-1">
                <button
                  type="button"
                  onClick={handlePlay}
                  className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 rounded-md bg-white px-5 sm:px-6 py-2.5 sm:py-3 text-sm sm:text-base font-bold text-black hover:bg-neutral-200 transition cursor-pointer"
                >
                  <Play className="h-4 w-4 sm:h-5 sm:w-5 fill-current shrink-0" />
                  <span className="truncate">
                    {progress ? `${t.hero.continuePrefix} (${progress.episodeName})` : t.hero.playNow}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => toggleMyList(movie)}
                  className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border border-white/25 bg-black/50 px-4 sm:px-5 py-2.5 sm:py-3 text-xs sm:text-sm font-semibold text-white hover:border-white cursor-pointer"
                >
                  {saved ? (
                    <>
                      <Check className="h-4 w-4 sm:h-5 sm:w-5 text-emerald-400" />
                      <span>{t.modal.saved}</span>
                    </>
                  ) : (
                    <>
                      <Plus className="h-4 w-4 sm:h-5 sm:w-5" />
                      <span>{t.nav.myListFull}</span>
                    </>
                  )}
                </button>
              </div>

              <p className="text-xs sm:text-base leading-relaxed text-neutral-200">
                {movie.content || t.detail.noDescription}
              </p>

              {movie.category && movie.category.length > 0 && (
                <div className="flex flex-nowrap overflow-x-auto no-scrollbar sm:flex-wrap gap-2 pb-1">
                  {movie.category.map((cat) => (
                    <Link
                      key={cat.slug}
                      to={`/browse?category=${cat.slug}`}
                      className="shrink-0 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-medium text-neutral-200 hover:bg-white/20"
                    >
                      {cat.name}
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Episodes */}
      <section className="mx-auto max-w-[1600px] px-4 py-6 sm:py-8 sm:px-8 lg:px-12">
        <h2 className="mb-4 text-lg sm:text-xl font-bold text-white">{t.detail.episodesTitle}</h2>
        <div className="rounded-xl border border-white/10 bg-[#11131A] p-3.5 sm:p-6">
          <EpisodePicker
            servers={servers}
            activeServerIndex={preferredServerIdx}
            activeEpisodeSlug={progress?.episodeSlug}
            watchedEpisodeSlugs={getWatchedEpisodes(movie.slug)}
            onServerChange={(idx) => saveServerPref(servers[idx]?.server_name)}
            onSelectEpisode={(ep, serverIdx) => {
              saveServerPref(servers[serverIdx]?.server_name);
              navigate(`/watch/${movie.slug}/${ep.slug}?sv=${serverIdx}`);
            }}
          />
        </div>
      </section>

      {/* Community Ratings & Comments */}
      <div className="mx-auto max-w-[1600px] px-4 pb-8 sm:px-8 lg:px-12">
        <MovieCommunitySection slug={movie.slug} />
      </div>

      {/* Related */}
      {related.length > 0 && (
        <MovieRow title="Phim cùng thể loại" movies={related} />
      )}
    </main>
  );
}
