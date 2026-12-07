import { useEffect, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Info, Play, Plus } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import type { MovieDetail, MovieItem } from '../types/movie';
import { fetchMovieDetail } from '../services/kkphim';
import { getBackdropUrl } from '../utils/format';
import { useMyList } from '../hooks/useMyList';
import { useWatchHistory } from '../hooks/useWatchHistory';
import { useMovieModal } from '../context/ModalContext';

interface HeroBillboardProps {
  movies: MovieItem[];
  loading?: boolean;
}

export function HeroBillboard({ movies, loading = false }: HeroBillboardProps) {
  const featured = movies.slice(0, 5);
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [detailsMap, setDetailsMap] = useState<Record<string, MovieDetail>>({});
  const navigate = useNavigate();
  const { isInMyList, toggleMyList } = useMyList();
  const { getProgress } = useWatchHistory();
  const { openMovieModal } = useMovieModal();

  const current = featured[activeIndex];

  useEffect(() => {
    if (featured.length <= 1 || paused) return;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % featured.length);
    }, 9000);
    return () => window.clearInterval(timer);
  }, [featured.length, paused]);

  useEffect(() => {
    if (!current || detailsMap[current.slug]) return;
    let cancelled = false;
    fetchMovieDetail(current.slug)
      .then((res) => {
        if (!cancelled && res.movie) {
          setDetailsMap((prev) => ({ ...prev, [current.slug]: res.movie }));
        }
      })
      .catch(() => {
        // Silently ignore hero detail error; fallback metadata still displays
      });
    return () => {
      cancelled = true;
    };
  }, [current, detailsMap]);

  if (loading || !current) {
    return (
      <div className="relative h-[62vh] min-h-[430px] sm:h-[78vh] w-full animate-pulse bg-neutral-900">
        <div className="absolute inset-0 bg-gradient-to-t from-[#141414] via-transparent to-black/60" />
      </div>
    );
  }

  const detail = detailsMap[current.slug];
  const backdropUrl = getBackdropUrl(detail ?? current);
  const saved = isInMyList(current.slug);
  const progress = getProgress(current.slug);
  const tmdbScore = detail?.tmdb?.vote_average ?? current.tmdb?.vote_average ?? 0;

  const handlePlay = () => {
    if (progress?.episodeSlug) {
      navigate(`/watch/${current.slug}/${progress.episodeSlug}`);
    } else {
      navigate(`/watch/${current.slug}`);
    }
  };

  return (
    <section
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className="relative h-[64vh] min-h-[450px] sm:h-[82vh] max-h-[820px] w-full overflow-hidden bg-[#141414]"
    >
      {backdropUrl && (
        <img
          key={backdropUrl}
          src={backdropUrl}
          alt={current.name}
          className="absolute inset-0 h-full w-full object-cover object-center transition-opacity duration-700"
        />
      )}

      {/* Netflix layered vignettes */}
      <div className="absolute inset-0 bg-gradient-to-r from-[#141414] via-[#141414]/65 to-transparent" />
      <div className="absolute inset-0 bg-gradient-to-t from-[#141414] via-[#141414]/25 to-black/45" />

      {/* Content */}
      <div className="relative z-10 mx-auto flex h-full max-w-[1600px] items-end px-4 pb-20 sm:items-center sm:px-8 sm:pb-12 lg:px-12">
        <div className="max-w-xl lg:max-w-2xl space-y-3 sm:space-y-4 animate-fadeIn">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.22em] text-neutral-200">
            <span className="font-display text-lg text-[#E50914] tracking-wider">H</span>
            <span>HHFLIX • HOẠT HÌNH TRUNG QUỐC</span>
          </div>

          <h1 className="text-3xl sm:text-5xl lg:text-6xl font-extrabold leading-[1.08] tracking-tight text-white drop-shadow-lg">
            {current.name}
          </h1>

          {current.origin_name && (
            <p className="text-sm sm:text-base font-medium text-neutral-300">
              {current.origin_name}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm font-semibold">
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

          <p className="line-clamp-3 text-sm sm:text-base leading-relaxed text-neutral-200/95 drop-shadow">
            {detail?.content ||
              (detail?.category?.length
                ? `Thể loại: ${detail.category.map((c) => c.name).join(' • ')}.`
                : 'Bộ hoạt hình 3D Trung Quốc đặc sắc với chất lượng hình ảnh sắc nét.')}
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={handlePlay}
              className="inline-flex items-center gap-2 rounded-md bg-white px-5 sm:px-7 py-2.5 sm:py-3 text-sm sm:text-base font-bold text-black transition hover:bg-neutral-200 cursor-pointer shadow-lg"
            >
              <Play className="h-5 w-5 fill-current" />
              <span>{progress ? `Xem tiếp (${progress.episodeName})` : 'Phát ngay'}</span>
            </button>

            <button
              type="button"
              onClick={() => openMovieModal(detail ?? current)}
              className="inline-flex items-center gap-2 rounded-md bg-white/20 px-5 sm:px-6 py-2.5 sm:py-3 text-sm sm:text-base font-semibold text-white backdrop-blur-md transition hover:bg-white/30 cursor-pointer"
            >
              <Info className="h-5 w-5" />
              <span>Thông tin chi tiết</span>
            </button>

            <button
              type="button"
              onClick={() => toggleMyList(current)}
              title={saved ? 'Xóa khỏi danh sách' : 'Thêm vào danh sách'}
              className="flex h-11 w-11 items-center justify-center rounded-full border-2 border-white/60 bg-black/45 text-white transition hover:border-white hover:bg-black/75 cursor-pointer"
            >
              {saved ? <Check className="h-5 w-5 text-emerald-400" /> : <Plus className="h-5 w-5" />}
            </button>
          </div>
        </div>
      </div>

      {/* Bottom-right slide controls (dots + compact arrows so text never overlaps) */}
      {featured.length > 1 && (
        <div className="absolute bottom-14 sm:bottom-20 right-4 sm:right-10 z-20 flex items-center gap-2.5">
          <button
            type="button"
            onClick={() =>
              setActiveIndex((prev) => (prev - 1 + featured.length) % featured.length)
            }
            aria-label="Phim trước"
            className="hidden sm:flex h-8 w-8 items-center justify-center rounded-full border border-white/20 bg-black/55 text-white/80 hover:bg-black/85 hover:text-white transition cursor-pointer"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          <div className="flex items-center gap-1.5">
            {featured.map((item, idx) => (
              <button
                key={item.slug}
                type="button"
                onClick={() => setActiveIndex(idx)}
                aria-label={`Chọn ${item.name}`}
                className={`h-1.5 rounded-full transition-all cursor-pointer ${
                  idx === activeIndex ? 'w-7 bg-[#E50914]' : 'w-2.5 bg-white/40 hover:bg-white/70'
                }`}
              />
            ))}
          </div>

          <button
            type="button"
            onClick={() => setActiveIndex((prev) => (prev + 1) % featured.length)}
            aria-label="Phim tiếp theo"
            className="hidden sm:flex h-8 w-8 items-center justify-center rounded-full border border-white/20 bg-black/55 text-white/80 hover:bg-black/85 hover:text-white transition cursor-pointer"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      )}
    </section>
  );
}
