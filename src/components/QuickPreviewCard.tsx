import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { Check, ChevronDown, Play, Plus, Volume2, VolumeX } from 'lucide-react';
import { useHoverPreview } from '../context/HoverPreviewContext';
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
      aria-label={`Xem nhanh ${movie.name}`}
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
      className={`overflow-hidden rounded-2xl bg-[#0B1320]/96 text-white backdrop-blur-xl ring-1 ring-cyan-400/25 shadow-[0_24px_64px_rgba(0,0,0,0.88),0_0_32px_rgba(6,182,212,0.14)] select-none ${
        isExiting ? 'animate-previewOut' : 'animate-previewIn'
      }`}
    >
      {/* Top 16:9 Backdrop + Lazy HLS Preview */}
      <div
        onClick={handleOpenModal}
        className="relative aspect-video w-full cursor-pointer overflow-hidden bg-[#070B12]"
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

        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0B1320] via-transparent to-black/35" />

        {/* Top-left Preview Badge */}
        <div className="pointer-events-none absolute top-2.5 left-3 flex items-center gap-1.5">
          {videoReady ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/35 bg-[#070B12]/75 px-2.5 py-0.5 text-[10px] font-extrabold tracking-wider text-cyan-200 backdrop-blur-md">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulseDot" />
              PREVIEW
            </span>
          ) : (
            movie.quality && (
              <span className="rounded-md bg-gradient-to-r from-emerald-500 to-cyan-500 px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-950 shadow">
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
          aria-label={muted ? 'Bật tiếng preview' : 'Tắt tiếng preview'}
          className="absolute right-3 bottom-3 z-10 flex h-8 w-8 items-center justify-center rounded-full border border-cyan-400/35 bg-[#070B12]/70 text-cyan-100 backdrop-blur-md transition-transform duration-200 hover:scale-105 hover:border-emerald-400 hover:bg-[#0B1320] cursor-pointer"
        >
          {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4 text-emerald-400" />}
        </button>

        {/* Bottom-left Title Overlay */}
        <div className="pointer-events-none absolute right-14 bottom-2.5 left-3">
          <h4 className="line-clamp-1 text-sm font-black tracking-tight text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)]">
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
              aria-label="Phát ngay"
              title={progress?.episodeName ? `Tiếp tục ${progress.episodeName}` : 'Xem ngay'}
              className="btn-sheen flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-r from-emerald-400 to-cyan-400 text-slate-950 shadow-[0_0_18px_rgba(16,185,129,0.35)] transition-transform duration-200 hover:scale-105 cursor-pointer"
            >
              <Play className="h-4 w-4 fill-current translate-x-[1px]" />
            </button>

            <button
              type="button"
              onClick={() => toggleMyList(movie)}
              aria-label={saved ? 'Xóa khỏi danh sách' : 'Thêm vào danh sách'}
              title={saved ? 'Đã lưu' : 'Thêm vào Danh sách'}
              className={`flex h-9 w-9 items-center justify-center rounded-full border transition-all duration-200 hover:scale-105 cursor-pointer ${
                saved
                  ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-300'
                  : 'border-cyan-400/30 bg-white/5 text-neutral-200 hover:border-cyan-300 hover:bg-cyan-500/15'
              }`}
            >
              {saved ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
            </button>
          </div>

          <button
            type="button"
            onClick={handleOpenModal}
            aria-label="Chi tiết phim"
            title="Chi tiết & Chọn tập"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-cyan-400/30 bg-white/5 text-neutral-200 transition-all duration-200 hover:scale-105 hover:border-cyan-300 hover:bg-cyan-500/15 cursor-pointer"
          >
            <ChevronDown className="h-4 w-4" />
          </button>
        </div>

        {/* Metadata Chips */}
        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-neutral-300">
          {tmdbScore > 0 ? (
            <span className="text-emerald-400">
              ★ {tmdbScore.toFixed(1)} TMDB
            </span>
          ) : (
            <span className="text-emerald-400">Mới cập nhật</span>
          )}
          {movie.year ? <span>{movie.year}</span> : null}
          {movie.episode_current ? (
            <span className="text-cyan-200">{movie.episode_current}</span>
          ) : null}
          {movie.quality ? (
            <span className="rounded border border-cyan-400/35 bg-cyan-500/10 px-1.5 py-0.5 text-[10px] font-bold uppercase text-cyan-200">
              {movie.quality}
            </span>
          ) : null}
        </div>

        {/* Genre Dots */}
        {categories.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-neutral-300">
            {categories.map((cat, idx) => (
              <span key={cat.slug} className="inline-flex items-center gap-1.5">
                {idx > 0 && <span className="text-cyan-500/60">•</span>}
                <span>{cat.name}</span>
              </span>
            ))}
          </div>
        )}

        {/* 2-line Synopsis */}
        {synopsis ? (
          <p className="line-clamp-2 text-xs leading-relaxed text-neutral-400">{synopsis}</p>
        ) : movie.origin_name ? (
          <p className="line-clamp-1 text-xs text-neutral-400">{movie.origin_name}</p>
        ) : null}
      </div>
    </div>,
    document.body
  );
}
