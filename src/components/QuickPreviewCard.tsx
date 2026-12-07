import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { Check, ChevronDown, Play, Plus, Volume2, VolumeX } from 'lucide-react';
import { useHoverPreview } from '../context/HoverPreviewContext';
import { useLanguage } from '../context/LanguageContext';
import { useMovieModal } from '../context/ModalContext';
import { useMyList } from '../hooks/useMyList';
import { useWatchHistory } from '../hooks/useWatchHistory';
import { fetchMovieDetail } from '../services/kkphim';
import type { MovieDetail } from '../types/movie';
import { getBackdropUrl } from '../utils/format';
import { PreviewVideo } from './PreviewVideo';

const PREVIEW_WIDTH = 360;
const ESTIMATED_HEIGHT = 360;
const VIEWPORT_PADDING = 16;

function stripHtml(raw?: string) {
  if (!raw) return '';
  return raw.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

export function QuickPreviewCard() {
  const { preview, isExiting, keepPreviewOpen, cancelScheduledPreview, closePreview } =
    useHoverPreview();
  const { openMovieModal } = useMovieModal();
  const { isInMyList, toggleMyList } = useMyList();
  const { getProgress } = useWatchHistory();
  const { t } = useLanguage();
  const navigate = useNavigate();

  const [detail, setDetail] = useState<MovieDetail | null>(null);
  const [m3u8Url, setM3u8Url] = useState<string | undefined>(undefined);
  const [videoReady, setVideoReady] = useState(false);
  const [muted, setMuted] = useState(true);

  const slug = preview?.movie.slug;

  useEffect(() => {
    setDetail(null);
    setM3u8Url(undefined);
    setVideoReady(false);

    if (!slug) return;
    let cancelled = false;

    fetchMovieDetail(slug)
      .then((res) => {
        if (cancelled) return;
        if (res.movie) {
          setDetail(res.movie);
        }
        let firstStream: string | undefined;
        for (const srv of res.episodes || []) {
          const ep = srv.server_data?.find((item) => Boolean(item.link_m3u8));
          if (ep?.link_m3u8) {
            firstStream = ep.link_m3u8;
            break;
          }
        }
        setM3u8Url(firstStream);
      })
      .catch(() => {
        // Silent fallback to backdrop + card metadata
      });

    return () => {
      cancelled = true;
    };
  }, [slug]);

  if (!preview || typeof document === 'undefined') {
    return null;
  }

  const { movie, anchorRect } = preview;
  const activeData = detail ?? movie;
  const backdropUrl = getBackdropUrl(activeData);
  const saved = isInMyList(movie.slug);
  const progress = getProgress(movie.slug);
  const tmdbScore = detail?.tmdb?.vote_average ?? movie.tmdb?.vote_average ?? 0;
  const categories = (detail?.category ?? movie.category ?? []).slice(0, 3);
  const synopsis = stripHtml(detail?.content);

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 720;
  const hPad = vw >= 768 ? 52 : VIEWPORT_PADDING;

  const anchorCenterX = anchorRect.left + anchorRect.width / 2;
  const rawLeft = anchorCenterX - PREVIEW_WIDTH / 2;
  const clampedLeft = Math.min(
    Math.max(hPad, rawLeft),
    Math.max(hPad, vw - PREVIEW_WIDTH - hPad)
  );

  const rawTop = anchorRect.top - 42;
  const clampedTop = Math.min(
    Math.max(72, rawTop),
    Math.max(72, vh - ESTIMATED_HEIGHT - VIEWPORT_PADDING)
  );

  const originX =
    rawLeft < hPad
      ? 'left'
      : rawLeft + PREVIEW_WIDTH > vw - hPad
        ? 'right'
        : 'center';

  const handlePlay = () => {
    closePreview(true);
    if (progress?.episodeSlug) {
      navigate(`/watch/${movie.slug}/${progress.episodeSlug}`);
    } else {
      navigate(`/watch/${movie.slug}`);
    }
  };

  const handleOpenModal = () => {
    closePreview(true);
    openMovieModal(activeData);
  };

  return createPortal(
    <div
      role="dialog"
      aria-label={`${t.card.quickViewPrefix} ${movie.name}`}
      style={{
        position: 'fixed',
        top: clampedTop,
        left: clampedLeft,
        width: PREVIEW_WIDTH,
        zIndex: 55,
        transformOrigin: `${originX} center`,
      }}
      onMouseEnter={keepPreviewOpen}
      onMouseLeave={cancelScheduledPreview}
      className={`overflow-hidden rounded-xl bg-[#12151E]/98 text-white backdrop-blur-xl ring-1 ring-white/15 shadow-[0_24px_64px_rgba(0,0,0,0.92)] select-none ${
        isExiting ? 'animate-previewOut' : 'animate-previewIn'
      }`}
    >
      {/* Top 16:9 Backdrop + Lazy HLS Preview */}
      <div
        onClick={handleOpenModal}
        className="relative aspect-video w-full cursor-pointer overflow-hidden bg-[#090A0F]"
      >
        {backdropUrl && (
          <img
            src={backdropUrl}
            alt={movie.name}
            className={`h-full w-full object-cover ${videoReady ? '' : 'animate-kenburns'}`}
          />
        )}

        <PreviewVideo
          src={m3u8Url}
          active={Boolean(m3u8Url && !isExiting)}
          muted={muted}
          className="absolute inset-0"
          onReady={() => setVideoReady(true)}
        />

        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#12151E] via-transparent to-black/35" />

        {/* Top-left Preview Badge */}
        <div className="pointer-events-none absolute top-2.5 left-3 flex items-center gap-1.5">
          {videoReady ? (
            <span className="inline-flex items-center gap-1.5 rounded border border-white/15 bg-black/70 px-2 py-0.5 text-[10px] font-bold tracking-wider text-neutral-100 backdrop-blur-md">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulseDot" />
              PREVIEW
            </span>
          ) : (
            movie.quality && (
              <span className="rounded border border-white/15 bg-black/65 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white">
                {movie.quality}
              </span>
            )
          )}
        </div>

        {/* Bottom-right Mute / Unmute Toggle */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setMuted((prev) => !prev);
          }}
          aria-label={muted ? t.hero.unmutePreview : t.hero.mutePreview}
          className="absolute right-3 bottom-3 z-10 flex h-8 w-8 items-center justify-center rounded-full border border-white/25 bg-black/65 text-neutral-200 backdrop-blur-md transition-colors duration-200 hover:border-white hover:text-white cursor-pointer"
        >
          {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4 text-emerald-400" />}
        </button>

        {/* Bottom-left Title Overlay */}
        <div className="pointer-events-none absolute right-14 bottom-2.5 left-3">
          <h4 className="line-clamp-1 text-sm font-extrabold tracking-tight text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)]">
            {movie.name}
          </h4>
        </div>
      </div>

      {/* Bottom Action & Metadata Drawer */}
      <div className="space-y-2.5 p-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePlay}
              aria-label={t.card.playAria}
              title={
                progress?.episodeName
                  ? `${t.hero.continuePrefix} ${progress.episodeName}`
                  : t.card.watchNow
              }
              className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-black shadow transition-colors duration-200 hover:bg-neutral-200 cursor-pointer"
            >
              <Play className="h-4 w-4 fill-current translate-x-[1px]" />
            </button>

            <button
              type="button"
              onClick={() => toggleMyList(movie)}
              aria-label={saved ? t.card.removeList : t.card.addList}
              title={saved ? t.card.savedTitle : t.card.addTitle}
              className={`flex h-9 w-9 items-center justify-center rounded-full border transition-colors duration-200 cursor-pointer ${
                saved
                  ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300'
                  : 'border-white/25 bg-white/5 text-neutral-200 hover:border-white hover:bg-white/10'
              }`}
            >
              {saved ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
            </button>
          </div>

          <button
            type="button"
            onClick={handleOpenModal}
            aria-label={t.card.details}
            title={t.card.moreDetails}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-white/25 bg-white/5 text-neutral-200 transition-colors duration-200 hover:border-white hover:bg-white/10 cursor-pointer"
          >
            <ChevronDown className="h-4 w-4" />
          </button>
        </div>

        {/* Metadata Chips */}
        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-neutral-300">
          {tmdbScore > 0 ? (
            <span className="text-emerald-400">★ {tmdbScore.toFixed(1)} TMDB</span>
          ) : (
            <span className="text-neutral-200">{t.card.newUpdate}</span>
          )}
          {movie.year ? <span>{movie.year}</span> : null}
          {movie.episode_current ? (
            <span className="text-neutral-200">{movie.episode_current}</span>
          ) : null}
          {movie.quality ? (
            <span className="rounded border border-white/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-neutral-200">
              {movie.quality}
            </span>
          ) : null}
        </div>

        {/* Genre Dots */}
        {categories.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-neutral-400">
            {categories.map((cat, idx) => (
              <span key={cat.slug} className="inline-flex items-center gap-1.5">
                {idx > 0 && <span className="text-neutral-600">•</span>}
                <span>{cat.name}</span>
              </span>
            ))}
          </div>
        )}

        {/* 2-line Synopsis */}
        {synopsis ? (
          <p className="line-clamp-2 text-xs leading-relaxed text-neutral-400">{synopsis}</p>
        ) : movie.origin_name &&
          movie.origin_name.trim().toLowerCase() !== movie.name.trim().toLowerCase() ? (
          <p className="line-clamp-1 text-xs text-neutral-400">{movie.origin_name}</p>
        ) : null}
      </div>
    </div>,
    document.body
  );
}
