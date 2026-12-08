import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Check, Play, Plus } from 'lucide-react';
import { BrandLoader } from '../components/BrandLoader';
import { EpisodePicker } from '../components/EpisodePicker';
import { MovieRow } from '../components/MovieRow';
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

  const { isInMyList, toggleMyList } = useMyList();
  const { getProgress, getWatchedEpisodes } = useWatchHistory();
  const { t } = useLanguage();
  useDocumentTitle(movie?.name);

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

  if (loading && !movie) {
    return (
      <main className="min-h-screen bg-[#090A0F] pt-20">
        <BrandLoader variant="section" className="min-h-[72vh]" />
      </main>
    );
  }

  if (error || !movie) {
    return (
      <main className="mx-auto flex min-h-screen max-w-3xl flex-col items-center justify-center px-4 text-center">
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
    <main className="min-h-screen bg-[#090A0F] pb-10">
      {loading && <BrandLoader variant="page-overlay" />}
      {/* Cinematic Backdrop */}
      <div className="relative min-h-[58vh] w-full overflow-hidden pt-20 pb-10">
        {backdropUrl && (
          <img
            src={backdropUrl}
            alt={movie.name}
            className="absolute inset-0 h-full w-full object-cover opacity-45"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-r from-[#090A0F] via-[#090A0F]/85 to-[#090A0F]/40" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#090A0F] via-transparent to-black/60" />

        <div className="relative z-10 mx-auto max-w-[1600px] px-4 sm:px-8 lg:px-12">
          <Link
            to="/"
            className="mb-6 inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-neutral-300 hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>{t.detail.backHome}</span>
          </Link>

          <div className="flex flex-col gap-6 md:flex-row md:items-end">
            {posterUrl && (
              <div className="hidden sm:block w-44 md:w-52 shrink-0 overflow-hidden rounded-lg shadow-2xl ring-1 ring-white/20">
                <img src={posterUrl} alt={movie.name} className="aspect-[2/3] w-full object-cover" />
              </div>
            )}

            <div className="max-w-3xl space-y-4">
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

              <p className="text-sm sm:text-base leading-relaxed text-neutral-200">
                {movie.content || t.detail.noDescription}
              </p>

              {movie.category && movie.category.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {movie.category.map((cat) => (
                    <Link
                      key={cat.slug}
                      to={`/browse?category=${cat.slug}`}
                      className="rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-medium text-neutral-200 hover:bg-white/20"
                    >
                      {cat.name}
                    </Link>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={handlePlay}
                  className="inline-flex items-center gap-2 rounded-md bg-white px-6 py-3 text-sm sm:text-base font-bold text-black hover:bg-neutral-200 transition cursor-pointer"
                >
                  <Play className="h-5 w-5 fill-current" />
                  <span>{progress ? `${t.hero.continuePrefix} (${progress.episodeName})` : t.hero.playNow}</span>
                </button>

                <button
                  type="button"
                  onClick={() => toggleMyList(movie)}
                  className="inline-flex items-center gap-2 rounded-lg border border-white/25 bg-black/50 px-5 py-3 text-sm font-semibold text-white hover:border-white cursor-pointer"
                >
                  {saved ? (
                    <>
                      <Check className="h-5 w-5 text-emerald-400" />
                      <span>{t.modal.saved}</span>
                    </>
                  ) : (
                    <>
                      <Plus className="h-5 w-5" />
                      <span>{t.nav.myListFull}</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Episodes */}
      <section className="mx-auto max-w-[1600px] px-4 py-8 sm:px-8 lg:px-12">
        <h2 className="mb-4 text-xl font-bold text-white">{t.detail.episodesTitle}</h2>
        <div className="rounded-xl border border-white/10 bg-[#11131A] p-4 sm:p-6">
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

      {/* Related */}
      {related.length > 0 && (
        <MovieRow title="Phim cùng thể loại" movies={related} />
      )}
    </main>
  );
}
