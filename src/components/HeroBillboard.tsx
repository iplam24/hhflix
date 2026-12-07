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
      parallaxRef.current.style.transform = `translate3d(0, ${offset.toFixed(1)}px, 0) scale(1.04)`;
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
      <div className="relative h-[64vh] min-h-[450px] sm:h-[82vh] max-h-[820px] w-full skeleton-shimmer bg-neutral-900">
        <div className="absolute inset-0 bg-gradient-to-t from-[#141414] via-transparent to-black/60" />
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
      className="relative h-[64vh] min-h-[450px] sm:h-[82vh] max-h-[820px] w-full overflow-hidden bg-[#141414]"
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
            className="absolute inset-0 h-full w-full object-cover object-center animate-kenburns animate-heroFade"
          />
        )}
        <PreviewVideo
          src={heroStreamUrl}
          active={shouldPlayHeroVideo}
          muted={heroMuted}
          className="absolute inset-0"
        />
      </div>

      {/* Netflix layered vignettes */}
      <div className="absolute inset-0 bg-gradient-to-r from-[#141414] via-[#141414]/65 to-transparent" />
      <div className="absolute inset-0 bg-gradient-to-t from-[#141414] via-[#141414]/25 to-black/45" />

      {/* Staggered Content */}
      <div className="relative z-10 mx-auto flex h-full max-w-[1600px] items-end px-4 pb-20 sm:items-center sm:px-8 sm:pb-12 lg:px-12">
        <div key={current.slug} className="max-w-xl lg:max-w-2xl space-y-3 sm:space-y-4">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.22em] text-neutral-200 animate-heroItem stagger-1">
            <span className="font-display text-lg text-[#E50914] tracking-wider">H</span>
            <span>HHFLIX • PHIM MỚI TUYỂN CHỌN</span>
          </div>

          <h1 className="text-3xl sm:text-5xl lg:text-6xl font-extrabold leading-[1.08] tracking-tight text-white drop-shadow-lg animate-heroItem stagger-2">
            {current.name}
          </h1>

          {current.origin_name && (
            <p className="text-sm sm:text-base font-medium text-neutral-300 animate-heroItem stagger-2">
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
              <span className="rounded border border-white/35 bg-white/10 px-1.5 py-0.5 text-[11px] font-bold text-white">
                {current.quality}
              </span>
            )}
            {current.episode_current && (
              <span className="rounded bg-[#E50914]/90 px-2 py-0.5 text-xs font-bold text-white">
                {current.episode_current}
              </span>
            )}
            {current.lang && (
              <span className="rounded border border-white/20 bg-black/50 px-2 py-0.5 text-xs text-neutral-200">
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
              className="btn-sheen inline-flex items-center gap-2 rounded-md bg-white px-5 sm:px-7 py-2.5 sm:py-3 text-sm sm:text-base font-bold text-black transition-transform duration-200 hover:scale-[1.03] active:scale-[0.98] hover:bg-neutral-100 cursor-pointer shadow-lg"
            >
              <Play className="h-5 w-5 fill-current" />
              <span>{progress ? `Xem tiếp (${progress.episodeName})` : 'Phát ngay'}</span>
            </button>

            <button
              type="button"
              onClick={() => openMovieModal(detail ?? current)}
              className="inline-flex items-center gap-2 rounded-md bg-white/20 px-5 sm:px-6 py-2.5 sm:py-3 text-sm sm:text-base font-semibold text-white backdrop-blur-sm transition-transform duration-200 hover:scale-[1.03] active:scale-[0.98] hover:bg-white/30 cursor-pointer"
            >
              <Info className="h-5 w-5" />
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
              className={`flex h-11 w-11 items-center justify-center rounded-full border-2 border-white/60 bg-black/50 text-white transition-transform duration-200 hover:scale-110 hover:border-white hover:bg-black/80 cursor-pointer ${
                popKey > 0 ? 'animate-pop' : ''
              }`}
            >
              {saved ? <Check className="h-5 w-5 text-emerald-400" /> : <Plus className="h-5 w-5" />}
            </button>
          </div>
        </div>
      </div>

      {/* Bottom-right slide & live preview controls */}
      <div className="absolute bottom-14 sm:bottom-20 right-4 sm:right-10 z-20 flex items-center gap-2.5">
        <button
          type="button"
          onClick={() => setPreviewEnabled((prev) => !prev)}
          aria-label={previewEnabled ? 'Tắt video preview nền' : 'Bật video preview nền'}
          title={previewEnabled ? 'Tắt preview nền' : 'Bật preview nền'}
          className={`flex h-8 w-8 items-center justify-center rounded-full border transition-all duration-200 hover:scale-110 cursor-pointer ${
            previewEnabled
              ? 'border-white/35 bg-black/55 text-white hover:border-white hover:bg-black/85'
              : 'border-white/15 bg-black/40 text-neutral-400 hover:border-white/40 hover:text-white'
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
            className="flex h-8 w-8 items-center justify-center rounded-full border border-white/35 bg-black/55 text-white transition-all duration-200 hover:scale-110 hover:border-white hover:bg-black/85 cursor-pointer"
          >
            {heroMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
        )}

        {featured.length > 1 && (
          <>
            <button
              type="button"
              onClick={() =>
                setActiveIndex((prev) => (prev - 1 + featured.length) % featured.length)
              }
              aria-label="Phim trước"
              className="hidden sm:flex h-8 w-8 items-center justify-center rounded-full border border-white/20 bg-black/55 text-white/80 transition-transform duration-200 hover:scale-110 hover:bg-black/85 hover:text-white cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>

            <div className="flex items-center gap-1.5">
              {featured.map((item, idx) => {
                const active = idx === activeIndex;
                return (
                  <button
                    key={item.slug}
                    type="button"
                    onClick={() => setActiveIndex(idx)}
                    aria-label={`Chọn ${item.name}`}
                    className={`relative h-1.5 overflow-hidden rounded-full transition-all duration-300 cursor-pointer ${
                      active ? 'w-9 bg-white/30' : 'w-2.5 bg-white/40 hover:bg-white/70'
                    }`}
                  >
                    {active && (
                      <span
                        key={`${activeIndex}-${paused || !heroMuted}`}
                        className={`absolute inset-0 rounded-full bg-[#E50914] ${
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
              className="hidden sm:flex h-8 w-8 items-center justify-center rounded-full border border-white/20 bg-black/55 text-white/80 transition-transform duration-200 hover:scale-110 hover:bg-black/85 hover:text-white cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </>
        )}
      </div>
    </section>
  );
}
