import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Film,
  Info,
  Play,
  Plus,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import type { MovieDetail, MovieItem } from '../types/movie';
import { fetchMovieDetail } from '../services/kkphim';
import { getBackdropUrl } from '../utils/format';
import { useMyList } from '../hooks/useMyList';
import { useWatchHistory } from '../hooks/useWatchHistory';
import { useMovieModal } from '../context/ModalContext';
import { useHoverPreview } from '../context/HoverPreviewContext';
import { useLanguage } from '../context/LanguageContext';
import { BrandLoader } from './BrandLoader';
import { PreviewVideo } from './PreviewVideo';

interface HeroBillboardProps {
  movies: MovieItem[];
  loading?: boolean;
}

export function HeroBillboard({ movies, loading = false }: HeroBillboardProps) {
  const featured = movies.slice(0, 5);
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [popKey, setPopKey] = useState(0);
  const [detailsMap, setDetailsMap] = useState<Record<string, MovieDetail>>({});
  const [streamMap, setStreamMap] = useState<Record<string, string>>({});
  const [prevBackdrop, setPrevBackdrop] = useState<string | null>(null);
  const [heroInView, setHeroInView] = useState(true);
  const [heroPreviewArmed, setHeroPreviewArmed] = useState(false);
  const [heroVideoReady, setHeroVideoReady] = useState(false);
  const [previewEnabled, setPreviewEnabled] = useState(true);
  const [heroMuted, setHeroMuted] = useState(true);
  const [pageVisible, setPageVisible] = useState(() =>
    typeof document === 'undefined' ? true : document.visibilityState === 'visible'
  );

  const heroSectionRef = useRef<HTMLElement | null>(null);
  const parallaxRef = useRef<HTMLDivElement | null>(null);
  const lastBackdropRef = useRef<string>('');
  const fetchedSlugsRef = useRef<Set<string>>(new Set());

  const navigate = useNavigate();
  const { isInMyList, toggleMyList } = useMyList();
  const { getProgress } = useWatchHistory();
  const { activeMovie, openMovieModal } = useMovieModal();
  const { hasActiveHoverPreview } = useHoverPreview();
  const { t } = useLanguage();

  const current = featured[activeIndex];
  const currentDetail = current ? detailsMap[current.slug] : undefined;
  const backdropUrl = current ? getBackdropUrl(currentDetail ?? current) : '';

  const slideDurationMs = previewEnabled ? 18000 : 9000;
  const slideAutoPlaying = Boolean(
    featured.length > 1 &&
      !paused &&
      heroMuted &&
      heroInView &&
      pageVisible &&
      !activeMovie &&
      !hasActiveHoverPreview
  );

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onVisibilityChange = () => {
      setPageVisible(document.visibilityState === 'visible');
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, []);

  useEffect(() => {
    if (!slideAutoPlaying) return;
    const timer = window.setTimeout(() => {
      setActiveIndex((prev) => (prev + 1) % featured.length);
    }, slideDurationMs);
    return () => window.clearTimeout(timer);
  }, [activeIndex, featured.length, slideAutoPlaying, slideDurationMs]);

  const loadSlideDetail = useCallback((slug: string) => {
    if (!slug || fetchedSlugsRef.current.has(slug)) return;
    fetchedSlugsRef.current.add(slug);

    fetchMovieDetail(slug)
      .then((res) => {
        if (res.movie) {
          setDetailsMap((prev) => ({ ...prev, [slug]: res.movie }));
        }
        let firstM3u8 = '';
        for (const srv of res.episodes || []) {
          const ep = srv.server_data?.find((item) => Boolean(item.link_m3u8));
          if (ep?.link_m3u8) {
            firstM3u8 = ep.link_m3u8;
            break;
          }
        }
        if (firstM3u8) {
          setStreamMap((prev) => ({ ...prev, [slug]: firstM3u8 }));
        }
      })
      .catch(() => {
        // Allow retry if detail fetch failed transiently
        fetchedSlugsRef.current.delete(slug);
      });
  }, []);

  useEffect(() => {
    if (!current?.slug) return;
    loadSlideDetail(current.slug);
  }, [current?.slug, loadSlideDetail]);

  // Pre-warm the next slide's detail + HLS URL so switching slides starts preview immediately
  const nextSlug =
    featured.length > 1 ? featured[(activeIndex + 1) % featured.length]?.slug : undefined;

  useEffect(() => {
    if (!previewEnabled || !nextSlug || fetchedSlugsRef.current.has(nextSlug)) return;
    const timer = window.setTimeout(() => {
      loadSlideDetail(nextSlug);
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [previewEnabled, nextSlug, loadSlideDetail]);

  // Smooth two-layer backdrop crossfade on slide change
  useEffect(() => {
    if (!backdropUrl || backdropUrl === lastBackdropRef.current) return;
    if (lastBackdropRef.current) {
      setPrevBackdrop(lastBackdropRef.current);
      lastBackdropRef.current = backdropUrl;
      const timer = window.setTimeout(() => setPrevBackdrop(null), 700);
      return () => window.clearTimeout(timer);
    }
    lastBackdropRef.current = backdropUrl;
  }, [backdropUrl]);

  // Arm hero HLS preview quickly once slide settles
  useEffect(() => {
    setHeroPreviewArmed(false);
    setHeroVideoReady(false);
    if (!current?.slug || !previewEnabled) return;
    const timer = window.setTimeout(() => {
      setHeroPreviewArmed(true);
    }, 150);
    return () => window.clearTimeout(timer);
  }, [current?.slug, previewEnabled]);

  useEffect(() => {
    const el = heroSectionRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setHeroInView(entry.isIntersecting);
        }
      },
      { threshold: 0.2 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [loading, current?.slug]);

  useEffect(() => {
    let rafId = 0;
    const updateParallax = () => {
      rafId = 0;
      if (!parallaxRef.current) return;
      const offset = Math.min(window.scrollY * 0.14, 72);
      parallaxRef.current.style.transform = `translate3d(0, ${offset.toFixed(1)}px, 0)`;
    };
    const onScroll = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(updateParallax);
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  if (loading || !current) {
    return (
      <div className="relative min-h-[520px] h-[74svh] max-h-[620px] sm:h-[600px] lg:h-[660px] w-full bg-[#090A0F]">
        <BrandLoader
          variant="container"
          size="lg"
          className="bg-transparent backdrop-blur-none"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#090A0F] via-transparent to-black/50" />
      </div>
    );
  }

  const detail = currentDetail;
  const saved = isInMyList(current.slug);
  const progress = getProgress(current.slug);
  const tmdbScore = detail?.tmdb?.vote_average ?? current.tmdb?.vote_average ?? 0;
  const heroStreamUrl = streamMap[current.slug];
  const shouldPlayHeroVideo = Boolean(
    previewEnabled &&
      heroPreviewArmed &&
      heroStreamUrl &&
      heroInView &&
      pageVisible &&
      !activeMovie &&
      !hasActiveHoverPreview
  );

  const showOriginName =
    Boolean(current.origin_name) &&
    current.origin_name.trim().toLowerCase() !== current.name.trim().toLowerCase();

  const handlePlay = () => {
    if (progress?.episodeSlug) {
      navigate(`/watch/${current.slug}/${progress.episodeSlug}`);
    } else {
      navigate(`/watch/${current.slug}`);
    }
  };

  return (
    <section
      ref={heroSectionRef}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className="relative min-h-[520px] h-[74svh] max-h-[620px] sm:h-[600px] lg:h-[660px] w-full overflow-hidden bg-[#090A0F]"
    >
      {/* Parallax Backdrop Crossfade + Optional HLS Preview */}
      <div
        ref={parallaxRef}
        className="pointer-events-none absolute inset-0 will-change-transform"
      >
        {prevBackdrop && (
          <img
            src={prevBackdrop}
            alt=""
            aria-hidden="true"
            decoding="async"
            className="absolute inset-0 h-full w-full object-cover object-center"
          />
        )}
        {backdropUrl && (
          <img
            key={backdropUrl}
            src={backdropUrl}
            alt={current.name}
            decoding="async"
            fetchPriority="high"
            className={`absolute inset-0 h-full w-full object-cover object-center animate-heroFade ${
              shouldPlayHeroVideo && heroVideoReady ? '' : 'animate-kenburns'
            }`}
          />
        )}
        <PreviewVideo
          key={current.slug}
          src={heroStreamUrl}
          active={shouldPlayHeroVideo}
          muted={heroMuted}
          skipIntroSeconds={90}
          onReady={() => setHeroVideoReady(true)}
          onAutoplayMuted={() => setHeroMuted(true)}
          className="absolute inset-0 z-[1]"
        />
      </div>

      {/* Obsidian Luxury Cinema Vignettes */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#090A0F] via-[#090A0F]/55 to-transparent" />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#090A0F] via-[#090A0F]/18 to-[#090A0F]/35" />

      {/* Hero Content (Fixed geometry so async detail loads cause 0px shift) */}
      <div className="relative z-10 mx-auto flex h-full max-w-[1600px] items-end px-4 pt-24 pb-16 sm:items-center sm:px-8 sm:pt-0 sm:pb-12 lg:px-12">
        <div key={current.slug} className="max-w-xl lg:max-w-2xl space-y-3 animate-fadeIn">
          <h1 className="line-clamp-2 text-3xl sm:text-5xl lg:text-6xl font-extrabold leading-[1.08] tracking-tight text-white drop-shadow-lg">
            {current.name}
          </h1>

          {showOriginName && (
            <p className="truncate text-sm sm:text-base font-medium text-neutral-300">
              {current.origin_name}
            </p>
          )}

          <div className="flex min-h-[28px] flex-wrap items-center gap-2 text-xs sm:text-sm font-semibold">
            {tmdbScore > 0 && (
              <span className="text-emerald-400 font-bold">
                ★ {tmdbScore.toFixed(1)} TMDB
              </span>
            )}
            {current.year && <span className="text-neutral-200">{current.year}</span>}
            {current.quality && (
              <span className="rounded border border-white/20 bg-white/10 px-2 py-0.5 text-[11px] font-bold text-white">
                {current.quality}
              </span>
            )}
            {current.episode_current && (
              <span className="rounded bg-white/15 px-2 py-0.5 text-xs font-semibold text-white">
                {current.episode_current}
              </span>
            )}
            {current.lang && (
              <span className="rounded border border-white/15 bg-black/45 px-2 py-0.5 text-xs text-neutral-300">
                {current.lang}
              </span>
            )}
          </div>

          <p className="h-[66px] sm:h-[72px] overflow-hidden line-clamp-3 text-sm sm:text-base leading-relaxed text-neutral-300 drop-shadow">
            {detail?.content ||
              (detail?.category?.length
                ? `${t.hero.genresPrefix} ${detail.category.map((c) => c.name).join(' • ')}.`
                : t.hero.fallbackDesc)}
          </p>

          <div className="flex flex-wrap items-center gap-2 sm:gap-3 pt-1">
            <button
              type="button"
              onClick={handlePlay}
              className="inline-flex items-center gap-2 rounded-lg bg-white px-4 sm:px-7 py-2.5 sm:py-3 text-sm sm:text-base font-bold text-black shadow-lg transition-colors duration-200 hover:bg-neutral-200 cursor-pointer"
            >
              <Play className="h-4 w-4 sm:h-5 sm:w-5 fill-current" />
              <span>
                {progress ? `${t.hero.continuePrefix} (${progress.episodeName})` : t.hero.playNow}
              </span>
            </button>

            <button
              type="button"
              onClick={() => openMovieModal(detail ?? current)}
              className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-white/10 px-4 sm:px-6 py-2.5 sm:py-3 text-sm sm:text-base font-semibold text-white backdrop-blur-md transition-colors duration-200 hover:border-white/30 hover:bg-white/15 cursor-pointer"
            >
              <Info className="h-4 w-4 sm:h-5 sm:w-5 text-neutral-200" />
              <span>{t.hero.moreInfo}</span>
            </button>

            <button
              key={popKey}
              type="button"
              onClick={() => {
                toggleMyList(current);
                setPopKey((k) => k + 1);
              }}
              aria-label={saved ? t.hero.removeList : t.hero.addList}
              title={saved ? t.hero.removeList : t.hero.addList}
              className={`flex h-10 w-10 sm:h-11 sm:w-11 items-center justify-center rounded-full border transition-colors duration-200 cursor-pointer ${
                saved
                  ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300'
                  : 'border-white/20 bg-white/10 text-white backdrop-blur-md hover:border-white/40 hover:bg-white/15'
              } ${popKey > 0 ? 'animate-pop' : ''}`}
            >
              {saved ? <Check className="h-5 w-5" /> : <Plus className="h-5 w-5" />}
            </button>
          </div>
        </div>
      </div>

      {/* Preview & Mute Controls + Desktop Filmstrip Switcher */}
      <div className="absolute top-[calc(4.75rem+env(safe-area-inset-top))] right-4 sm:top-auto sm:bottom-12 sm:right-10 z-20 flex items-center gap-2.5">
        <button
          type="button"
          onClick={() => setPreviewEnabled((prev) => !prev)}
          aria-label={previewEnabled ? t.hero.togglePreviewOff : t.hero.togglePreviewOn}
          title={previewEnabled ? t.hero.togglePreviewOff : t.hero.togglePreviewOn}
          className={`relative flex h-8 w-8 items-center justify-center rounded-full border backdrop-blur-md transition-colors duration-200 cursor-pointer ${
            previewEnabled
              ? 'border-white/50 bg-white/20 text-white'
              : 'border-white/15 bg-black/55 text-neutral-400 hover:border-white/35 hover:text-white'
          }`}
        >
          <Film className="h-3.5 w-3.5" />
          {previewEnabled && (
            <span
              className={`absolute -top-0.5 -right-0.5 h-1.5 w-1.5 rounded-full ${
                heroVideoReady ? 'bg-emerald-400' : 'bg-white/60 animate-pulse'
              }`}
            />
          )}
        </button>

        {previewEnabled && heroStreamUrl && (
          <button
            type="button"
            onClick={() => setHeroMuted((prev) => !prev)}
            aria-label={heroMuted ? t.hero.unmutePreview : t.hero.mutePreview}
            title={heroMuted ? t.hero.unmuteShort : t.hero.muteShort}
            className="flex h-8 w-8 items-center justify-center rounded-full border border-white/25 bg-black/60 text-white backdrop-blur-md transition-colors duration-200 hover:border-white/50 cursor-pointer"
          >
            {heroMuted ? (
              <VolumeX className="h-4 w-4 text-neutral-300" />
            ) : (
              <Volume2 className="h-4 w-4 text-emerald-400" />
            )}
          </button>
        )}

        {featured.length > 1 && (
          <div className="hidden sm:flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setActiveIndex((prev) => (prev - 1 + featured.length) % featured.length)
              }
              aria-label={t.hero.prevMovie}
              className="hidden sm:flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-black/60 text-white/80 backdrop-blur-md transition-colors duration-200 hover:border-white/40 hover:text-white cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>

            <div className="flex items-center gap-1.5">
              {featured.map((item, idx) => {
                const active = idx === activeIndex;
                const thumb = getBackdropUrl(detailsMap[item.slug] ?? item);
                return (
                  <button
                    key={item.slug}
                    type="button"
                    onClick={() => setActiveIndex(idx)}
                    aria-label={`${t.hero.choosePrefix} ${item.name}`}
                    title={item.name}
                    className={`relative aspect-video w-12 sm:w-16 overflow-hidden rounded-md bg-[#12151E] transition-all duration-300 cursor-pointer ${
                      active
                        ? 'ring-2 ring-white/90 opacity-100'
                        : 'ring-1 ring-white/20 opacity-55 hover:opacity-90'
                    }`}
                  >
                    {thumb ? (
                      <img
                        src={thumb}
                        alt=""
                        aria-hidden="true"
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                    ) : null}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-transparent to-transparent" />
                    {active && (
                      <span
                        key={`${activeIndex}-${slideAutoPlaying}-${slideDurationMs}`}
                        style={
                          slideAutoPlaying
                            ? { animationDuration: `${slideDurationMs}ms` }
                            : undefined
                        }
                        className={`absolute inset-x-0 bottom-0 h-[2.5px] bg-gradient-to-r from-emerald-400 to-sky-400 ${
                          slideAutoPlaying ? 'animate-slideProgress' : ''
                        }`}
                      />
                    )}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setActiveIndex((prev) => (prev + 1) % featured.length)}
              aria-label={t.hero.nextMovie}
              className="hidden sm:flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-black/60 text-white/80 backdrop-blur-md transition-colors duration-200 hover:border-white/40 hover:text-white cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>

      {/* Mobile centered slide dots */}
      {featured.length > 1 && (
        <div className="flex sm:hidden absolute bottom-7 left-1/2 -translate-x-1/2 z-20 items-center gap-1.5">
          {featured.map((item, idx) => {
            const active = idx === activeIndex;
            return (
              <button
                key={item.slug}
                type="button"
                onClick={() => setActiveIndex(idx)}
                aria-label={`${t.hero.choosePrefix} ${item.name}`}
                className={`h-1.5 rounded-full transition-all duration-300 cursor-pointer ${
                  active ? 'w-5 bg-white' : 'w-1.5 bg-white/40'
                }`}
              />
            );
          })}
        </div>
      )}
    </section>
  );
}
