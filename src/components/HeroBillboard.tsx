import { useEffect, useRef, useState } from 'react';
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
import { PreviewVideo } from './PreviewVideo';
import { VMark } from './BrandLogo';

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

  const heroSectionRef = useRef<HTMLElement | null>(null);
  const parallaxRef = useRef<HTMLDivElement | null>(null);
  const lastBackdropRef = useRef<string>('');

  const navigate = useNavigate();
  const { isInMyList, toggleMyList } = useMyList();
  const { getProgress } = useWatchHistory();
  const { activeMovie, openMovieModal } = useMovieModal();
  const { hasActiveHoverPreview } = useHoverPreview();

  const current = featured[activeIndex];
  const currentDetail = current ? detailsMap[current.slug] : undefined;
  const backdropUrl = current ? getBackdropUrl(currentDetail ?? current) : '';

  useEffect(() => {
    if (featured.length <= 1 || paused || !heroMuted) return;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % featured.length);
    }, 9000);
    return () => window.clearInterval(timer);
  }, [featured.length, paused, heroMuted]);

  useEffect(() => {
    if (!current || detailsMap[current.slug]) return;
    let cancelled = false;
    fetchMovieDetail(current.slug)
      .then((res) => {
        if (cancelled) return;
        if (res.movie) {
          setDetailsMap((prev) => ({ ...prev, [current.slug]: res.movie }));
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
          setStreamMap((prev) => ({ ...prev, [current.slug]: firstM3u8 }));
        }
      })
      .catch(() => {
        // Ignore hero detail failure; list metadata still renders
      });
    return () => {
      cancelled = true;
    };
  }, [current, detailsMap]);

  // 750ms two-layer backdrop crossfade on slide change
  useEffect(() => {
    if (!backdropUrl || backdropUrl === lastBackdropRef.current) return;
    if (lastBackdropRef.current) {
      setPrevBackdrop(lastBackdropRef.current);
      lastBackdropRef.current = backdropUrl;
      const timer = window.setTimeout(() => setPrevBackdrop(null), 800);
      return () => window.clearTimeout(timer);
    }
    lastBackdropRef.current = backdropUrl;
  }, [backdropUrl]);

  // Delay hero HLS preview start by 2.2s for snappy initial slide settle
  useEffect(() => {
    setHeroPreviewArmed(false);
    setHeroVideoReady(false);
    if (!current?.slug || !previewEnabled) return;
    const timer = window.setTimeout(() => {
      setHeroPreviewArmed(true);
    }, 2200);
    return () => window.clearTimeout(timer);
  }, [current?.slug, previewEnabled]);

  // Pause hero video when hero section scrolls off screen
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

  // rAF-throttled vertical parallax without React re-renders
  useEffect(() => {
    let rafId = 0;
    const updateParallax = () => {
      rafId = 0;
      if (!parallaxRef.current) return;
      const offset = Math.min(window.scrollY * 0.16, 85);
      parallaxRef.current.style.transform = `translate3d(0, ${offset.toFixed(1)}px, 0) scale3d(1.04, 1.04, 1)`;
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
      <div className="relative h-[64vh] min-h-[450px] sm:h-[82vh] max-h-[820px] w-full skeleton-shimmer bg-[#0B1320]">
        <div className="absolute inset-0 bg-gradient-to-t from-[#070B12] via-transparent to-black/60" />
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
      !activeMovie &&
      !hasActiveHoverPreview
  );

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
      className="relative h-[64vh] min-h-[450px] sm:h-[82vh] max-h-[820px] w-full overflow-hidden bg-[#070B12]"
    >
      {/* Parallax Backdrop Crossfade + Delayed HLS Preview */}
      <div
        ref={parallaxRef}
        className="pointer-events-none absolute inset-0 scale-[1.04] will-change-transform"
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
          src={heroStreamUrl}
          active={shouldPlayHeroVideo}
          muted={heroMuted}
          onReady={() => setHeroVideoReady(true)}
          className="absolute inset-0"
        />
      </div>

      {/* Deep Midnight Cinema Vignettes + Emerald/Cyan Ambient Aurora */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_60%_50%_at_75%_30%,rgba(6,182,212,0.16),transparent_65%)]" />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#070B12] via-[#070B12]/72 to-transparent" />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#070B12] via-[#070B12]/25 to-[#070B12]/50" />

      {/* Staggered Content */}
      <div className="relative z-10 mx-auto flex h-full max-w-[1600px] items-end px-4 pb-24 sm:items-center sm:px-8 sm:pb-16 lg:px-12">
        <div key={current.slug} className="max-w-xl lg:max-w-2xl space-y-3 sm:space-y-4">
          <div className="inline-flex items-center gap-2 rounded-full border border-cyan-400/25 bg-cyan-500/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.2em] text-emerald-300 backdrop-blur-md animate-heroItem stagger-1">
            <VMark className="h-4 w-4" />
            <span>VXPHIM • TUYỂN CHỌN ĐẶC SẮC</span>
          </div>

          <h1 className="text-3xl sm:text-5xl lg:text-6xl font-extrabold leading-[1.08] tracking-tight text-white drop-shadow-lg animate-heroItem stagger-2">
            {current.name}
          </h1>

          {current.origin_name && (
            <p className="text-sm sm:text-base font-medium text-cyan-100/80 animate-heroItem stagger-2">
              {current.origin_name}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm font-semibold animate-heroItem stagger-3">
            {tmdbScore > 0 && (
              <span className="text-emerald-400 font-bold">
                ★ {tmdbScore.toFixed(1)} TMDB
              </span>
            )}
            {current.year && <span className="text-neutral-200">{current.year}</span>}
            {current.quality && (
              <span className="rounded-md border border-cyan-400/35 bg-cyan-500/10 px-2 py-0.5 text-[11px] font-bold text-cyan-200">
                {current.quality}
              </span>
            )}
            {current.episode_current && (
              <span className="rounded-md bg-gradient-to-r from-emerald-500 to-cyan-500 px-2.5 py-0.5 text-xs font-extrabold text-slate-950">
                {current.episode_current}
              </span>
            )}
            {current.lang && (
              <span className="rounded-md border border-white/20 bg-[#0B1320]/75 px-2 py-0.5 text-xs text-neutral-200">
                {current.lang}
              </span>
            )}
          </div>

          <p className="line-clamp-3 text-sm sm:text-base leading-relaxed text-neutral-200/95 drop-shadow animate-heroItem stagger-4">
            {detail?.content ||
              (detail?.category?.length
                ? `Thể loại: ${detail.category.map((c) => c.name).join(' • ')}.`
                : 'Phim tuyển chọn chất lượng cao, phát mượt mà không quảng cáo.')}
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1 animate-heroItem stagger-5">
            <button
              type="button"
              onClick={handlePlay}
              className="btn-sheen inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-emerald-400 via-cyan-400 to-blue-500 px-6 sm:px-7 py-2.5 sm:py-3 text-sm sm:text-base font-extrabold text-slate-950 shadow-[0_0_28px_rgba(6,182,212,0.35)] transition-transform duration-200 hover:scale-[1.03] active:scale-[0.98] cursor-pointer"
            >
              <Play className="h-5 w-5 fill-current" />
              <span>{progress ? `Xem tiếp (${progress.episodeName})` : 'Phát ngay'}</span>
            </button>

            <button
              type="button"
              onClick={() => openMovieModal(detail ?? current)}
              className="inline-flex items-center gap-2 rounded-full border border-cyan-400/25 bg-[#0D1726]/80 px-5 sm:px-6 py-2.5 sm:py-3 text-sm sm:text-base font-semibold text-white backdrop-blur-md transition-all duration-200 hover:scale-[1.03] hover:border-cyan-300/60 hover:bg-[#132238] active:scale-[0.98] cursor-pointer"
            >
              <Info className="h-5 w-5 text-cyan-300" />
              <span>Thông tin chi tiết</span>
            </button>

            <button
              key={popKey}
              type="button"
              onClick={() => {
                toggleMyList(current);
                setPopKey((k) => k + 1);
              }}
              title={saved ? 'Xóa khỏi danh sách' : 'Thêm vào danh sách'}
              className={`flex h-11 w-11 items-center justify-center rounded-full border transition-all duration-200 hover:scale-110 cursor-pointer ${
                saved
                  ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-300'
                  : 'border-cyan-400/35 bg-[#0B1320]/70 text-white hover:border-cyan-300 hover:bg-[#132238]'
              } ${popKey > 0 ? 'animate-pop' : ''}`}
            >
              {saved ? <Check className="h-5 w-5" /> : <Plus className="h-5 w-5" />}
            </button>
          </div>
        </div>
      </div>

      {/* Bottom-right Filmstrip Thumbnail Switcher & Preview Controls */}
      <div className="absolute bottom-14 sm:bottom-18 right-4 sm:right-10 z-20 flex items-center gap-2.5">
        <button
          type="button"
          onClick={() => setPreviewEnabled((prev) => !prev)}
          aria-label={previewEnabled ? 'Tắt video preview nền' : 'Bật video preview nền'}
          title={previewEnabled ? 'Tắt preview nền' : 'Bật preview nền'}
          className={`flex h-8 w-8 items-center justify-center rounded-full border backdrop-blur-md transition-all duration-200 hover:scale-110 cursor-pointer ${
            previewEnabled
              ? 'border-cyan-400/40 bg-[#0B1320]/75 text-cyan-200 hover:border-emerald-400'
              : 'border-white/15 bg-[#0B1320]/50 text-neutral-400 hover:border-white/40 hover:text-white'
          }`}
        >
          <Film className="h-3.5 w-3.5" />
        </button>

        {previewEnabled && heroStreamUrl && (
          <button
            type="button"
            onClick={() => setHeroMuted((prev) => !prev)}
            aria-label={heroMuted ? 'Bật tiếng preview' : 'Tắt tiếng preview'}
            title={heroMuted ? 'Bật tiếng' : 'Tắt tiếng'}
            className="flex h-8 w-8 items-center justify-center rounded-full border border-cyan-400/40 bg-[#0B1320]/75 text-white backdrop-blur-md transition-all duration-200 hover:scale-110 hover:border-emerald-400 cursor-pointer"
          >
            {heroMuted ? (
              <VolumeX className="h-4 w-4 text-neutral-300" />
            ) : (
              <Volume2 className="h-4 w-4 text-emerald-400" />
            )}
          </button>
        )}

        {featured.length > 1 && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setActiveIndex((prev) => (prev - 1 + featured.length) % featured.length)
              }
              aria-label="Phim trước"
              className="hidden sm:flex h-8 w-8 items-center justify-center rounded-full border border-cyan-400/25 bg-[#0B1320]/75 text-white/85 backdrop-blur-md transition-transform duration-200 hover:scale-110 hover:border-emerald-400/60 hover:text-white cursor-pointer"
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
                    aria-label={`Chọn ${item.name}`}
                    title={item.name}
                    className={`relative aspect-video w-12 sm:w-16 overflow-hidden rounded-md bg-[#0E1726] transition-all duration-300 cursor-pointer ${
                      active
                        ? 'ring-2 ring-cyan-400 scale-105 opacity-100 shadow-[0_0_16px_rgba(34,211,238,0.4)]'
                        : 'ring-1 ring-white/20 opacity-60 hover:opacity-95 hover:ring-cyan-400/50'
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
                    <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
                    {active && (
                      <span
                        key={`${activeIndex}-${paused || !heroMuted}`}
                        className={`absolute inset-x-0 bottom-0 h-[3px] bg-gradient-to-r from-emerald-400 via-cyan-400 to-blue-500 ${
                          paused || !heroMuted ? '' : 'animate-slideProgress'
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
              aria-label="Phim tiếp theo"
              className="hidden sm:flex h-8 w-8 items-center justify-center rounded-full border border-cyan-400/25 bg-[#0B1320]/75 text-white/85 backdrop-blur-md transition-transform duration-200 hover:scale-110 hover:border-emerald-400/60 hover:text-white cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
