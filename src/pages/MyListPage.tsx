import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Clock,
  Eye,
  Film,
  Flame,
  Globe,
  Play,
  RefreshCw,
  RotateCcw,
  Tag,
  Trash2,
  TrendingUp,
  Tv,
  Users,
  X,
} from 'lucide-react';
import { MovieCard } from '../components/MovieCard';
import { useLanguage } from '../context/LanguageContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useMyList } from '../hooks/useMyList';
import { useWatchHistory } from '../hooks/useWatchHistory';
import { fetchLiveStats, type LiveWatchStats } from '../services/liveStats';
import { formatTime, resolveImageUrl } from '../utils/format';
import {
  formatWatchDuration,
  getLast7Days,
  getWatchStreak,
} from '../utils/watchStats';

type LibraryTab = 'list' | 'history' | 'stats';

function parseTab(value: string | null): LibraryTab {
  if (value === 'history' || value === 'stats') return value;
  return 'list';
}

export function MyListPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [tab, setTab] = useState<LibraryTab>(() => parseTab(searchParams.get('tab')));
  const [confirmReset, setConfirmReset] = useState(false);
  const [yearFilter, setYearFilter] = useState('');
  const [liveStats, setLiveStats] = useState<LiveWatchStats | null>(null);
  const [liveLoading, setLiveLoading] = useState(false);

  const { myList, removeFromMyList } = useMyList();
  const {
    history,
    removeProgress,
    clearHistory,
    watchStats,
    clearWatchStats,
    totalWatchedEpisodes,
    newEpisodeAlerts,
    newEpisodeCount,
  } = useWatchHistory();
  const { t, lang } = useLanguage();
  useDocumentTitle(t.myList.title);
  const navigate = useNavigate();

  useEffect(() => {
    setTab(parseTab(searchParams.get('tab')));
  }, [searchParams]);

  useEffect(() => {
    if (!confirmReset) return;
    const timer = window.setTimeout(() => setConfirmReset(false), 4000);
    return () => window.clearTimeout(timer);
  }, [confirmReset]);

  const loadLiveStats = useCallback(async (signal?: AbortSignal) => {
    setLiveLoading(true);
    try {
      const data = await fetchLiveStats(undefined, signal);
      setLiveStats(data);
    } catch {
      // Ignore abort / transient fetch errors
    } finally {
      if (!signal?.aborted) {
        setLiveLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (tab !== 'stats') return;
    const controller = new AbortController();
    void loadLiveStats(controller.signal);

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadLiveStats();
      }
    }, 15000);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void loadLiveStats();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      controller.abort();
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [tab, loadLiveStats]);

  const handleSelectTab = (next: LibraryTab) => {
    setTab(next);
    setConfirmReset(false);
    if (next === 'list') {
      setSearchParams({}, { replace: true });
    } else {
      setSearchParams({ tab: next }, { replace: true });
    }
  };

  const streak = useMemo(() => getWatchStreak(watchStats.byDay), [watchStats.byDay]);
  const last7Days = useMemo(
    () => getLast7Days(watchStats.byDay, lang),
    [watchStats.byDay, lang]
  );
  const maxDaySeconds = useMemo(
    () => Math.max(1, ...last7Days.map((d) => d.seconds)),
    [last7Days]
  );

  const topGenres = useMemo(
    () =>
      Object.values(watchStats.byGenre)
        .sort((a, b) => b.seconds - a.seconds)
        .slice(0, 6),
    [watchStats.byGenre]
  );
  const maxGenreSeconds = topGenres[0]?.seconds || 1;

  const topCountries = useMemo(
    () =>
      Object.values(watchStats.byCountry)
        .sort((a, b) => b.seconds - a.seconds)
        .slice(0, 8),
    [watchStats.byCountry]
  );

  const topMovies = useMemo(
    () =>
      Object.values(watchStats.byMovie)
        .sort((a, b) => b.seconds - a.seconds)
        .slice(0, 5),
    [watchStats.byMovie]
  );

  const formatBreakdown = useMemo(() => {
    const items = [
      { key: 'series', label: t.myList.formatSeries, color: 'from-sky-400 to-blue-500' },
      { key: 'single', label: t.myList.formatSingle, color: 'from-emerald-400 to-teal-500' },
      { key: 'hoathinh', label: t.myList.formatAnime, color: 'from-violet-400 to-purple-500' },
      { key: 'tvshows', label: t.myList.formatTvShows, color: 'from-amber-400 to-orange-500' },
    ];
    const totalFormatSeconds = items.reduce(
      (sum, item) => sum + (watchStats.byType[item.key] || 0),
      0
    );
    return items.map((item) => {
      const seconds = watchStats.byType[item.key] || 0;
      const pct =
        totalFormatSeconds > 0 ? Math.round((seconds / totalFormatSeconds) * 100) : 0;
      return { ...item, seconds, pct };
    });
  }, [watchStats.byType, t]);

  const watchedTitlesCount = Math.max(
    Object.keys(watchStats.byMovie).length,
    history.length
  );

  const availableYears = useMemo(() => {
    const years = new Set<number>();
    for (const item of myList) {
      if (item.year && Number.isFinite(item.year)) {
        years.add(item.year);
      }
    }
    return Array.from(years).sort((a, b) => b - a);
  }, [myList]);

  const filteredMyList = useMemo(() => {
    if (!yearFilter) return myList;
    const target = Number(yearFilter);
    return myList.filter((item) => item.year === target);
  }, [myList, yearFilter]);

  return (
    <main className="mx-auto min-h-screen max-w-[1600px] px-4 pt-24 pb-24 md:pb-12 sm:px-8 lg:px-12">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white">
            {t.myList.title}
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-neutral-400">{t.myList.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#11131A] p-1 border border-white/10">
          <button
            type="button"
            onClick={() => handleSelectTab('list')}
            className={`rounded-md px-3 sm:px-4 py-1.5 text-xs sm:text-sm font-semibold transition cursor-pointer ${
              tab === 'list' ? 'bg-white text-black font-bold' : 'text-neutral-300 hover:text-white'
            }`}
          >
            {t.myList.tabList} ({myList.length})
          </button>
          <button
            type="button"
            onClick={() => handleSelectTab('history')}
            className={`rounded-md px-3 sm:px-4 py-1.5 text-xs sm:text-sm font-semibold transition cursor-pointer ${
              tab === 'history'
                ? 'bg-white text-black font-bold'
                : 'text-neutral-300 hover:text-white'
            }`}
          >
            {t.myList.tabHistory} ({history.length})
          </button>
          <button
            type="button"
            onClick={() => handleSelectTab('stats')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 sm:px-4 py-1.5 text-xs sm:text-sm font-semibold transition cursor-pointer ${
              tab === 'stats'
                ? 'bg-white text-black font-bold'
                : 'text-neutral-300 hover:text-white'
            }`}
          >
            <BarChart3 className="h-3.5 w-3.5" />
            <span>{t.myList.tabStats}</span>
          </button>
        </div>
      </div>

      {newEpisodeCount > 0 && tab !== 'stats' && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs sm:text-sm font-semibold text-emerald-200">
          <span className="inline-block h-2 w-2 shrink-0 rounded-full bg-emerald-400" />
          <span>
            {t.myList.newUpdatesBannerPrefix} <strong>{newEpisodeCount}</strong>{' '}
            {t.myList.newUpdatesBannerSuffix}
          </span>
        </div>
      )}

      {tab === 'list' ? (
        myList.length === 0 ? (
          <div className="rounded-xl border border-white/10 bg-[#11131A] py-16 text-center">
            <p className="text-base font-semibold text-neutral-200">{t.myList.emptyList}</p>
            <p className="mt-1 text-xs text-neutral-400">{t.myList.emptyListHint}</p>
            <Link
              to="/browse"
              className="mt-4 inline-block rounded-lg bg-white px-5 py-2 text-sm font-bold text-black hover:bg-neutral-200"
            >
              {t.myList.exploreCatalog}
            </Link>
          </div>
        ) : (
          <div className="space-y-4">
            {availableYears.length > 0 && (
              <div className="flex justify-end">
                <select
                  value={yearFilter}
                  onChange={(e) => setYearFilter(e.target.value)}
                  aria-label={t.browse.filterYear}
                  className="rounded-lg border border-white/15 bg-[#11131A] px-3 py-1.5 text-xs sm:text-sm text-white outline-none focus:border-white/40 cursor-pointer"
                >
                  <option value="">{t.browse.allYears}</option>
                  {availableYears.map((y) => (
                    <option key={y} value={String(y)}>
                      {t.browse.yearPrefix} {y}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4">
              {filteredMyList.map((item) => {
                const epAlert = newEpisodeAlerts[item.slug];
                return (
                  <div key={item.slug} className="relative group/saved [&>div]:w-full">
                    <MovieCard
                      movie={{
                        _id: item.slug,
                        slug: item.slug,
                        name: item.name,
                        origin_name: item.origin_name,
                        type: 'movie',
                        thumb_url: item.thumb_url,
                        poster_url: item.poster_url,
                        year: item.year,
                        quality: item.quality,
                        episode_current: epAlert?.latestLabel || item.episode_current,
                        lang: item.lang,
                      }}
                    />
                    {epAlert && (
                      <span className="pointer-events-none absolute top-2 right-2 z-20 rounded bg-emerald-500 px-2 py-0.5 text-[10px] font-extrabold text-black shadow">
                        {t.rows.newEpisodeBadge} • {epAlert.latestLabel}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => removeFromMyList(item.slug)}
                      title={t.myList.removeFromList}
                      className="absolute top-2 left-2 z-30 flex h-7 w-7 items-center justify-center rounded-full bg-black/80 text-neutral-300 opacity-0 transition-opacity hover:bg-white hover:text-black group-hover/saved:opacity-100 cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )
      ) : tab === 'history' ? (
        history.length === 0 ? (
          <div className="rounded-xl border border-white/10 bg-[#11131A] py-16 text-center">
            <p className="text-base font-semibold text-neutral-200">{t.myList.emptyHistory}</p>
            <Link
              to="/"
              className="mt-4 inline-block rounded-lg bg-white px-5 py-2 text-sm font-bold text-black hover:bg-neutral-200"
            >
              {t.myList.watchNow}
            </Link>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex justify-end">
              <button
                type="button"
                onClick={clearHistory}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-neutral-300 hover:bg-red-500/20 hover:text-red-300 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{t.myList.clearAllHistory}</span>
              </button>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4">
              {history.map((item) => {
                const imgSrc = resolveImageUrl(item.thumb_url || item.poster_url);
                const epAlert = newEpisodeAlerts[item.slug];
                const pct =
                  item.duration > 0
                    ? Math.min(100, Math.max(4, Math.round((item.currentTime / item.duration) * 100)))
                    : 15;
                return (
                  <div
                    key={item.slug}
                    onClick={() => navigate(`/watch/${item.slug}/${item.episodeSlug}`)}
                    className="group relative aspect-video cursor-pointer overflow-hidden rounded-lg bg-[#11131A] ring-1 ring-white/[0.08] hover:ring-white/30"
                  >
                    {imgSrc && (
                      <img
                        src={imgSrc}
                        alt={item.name}
                        className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.06]"
                      />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/30 to-black/15" />

                    {epAlert && (
                      <span className="pointer-events-none absolute top-2 left-2 z-20 rounded bg-emerald-500 px-2 py-0.5 text-[10px] font-extrabold text-black shadow">
                        {t.rows.newEpisodeBadge} • {epAlert.latestLabel}
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        removeProgress(item.slug);
                      }}
                      title={t.myList.removeFromHistory}
                      className="absolute top-2 right-2 z-20 flex h-7 w-7 items-center justify-center rounded-full bg-black/80 text-neutral-300 hover:bg-white hover:text-black cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>

                    <div className="absolute inset-0 flex items-center justify-center opacity-0 transition-opacity group-hover:opacity-100">
                      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-black shadow-lg">
                        <Play className="h-6 w-6 fill-current ml-0.5" />
                      </div>
                    </div>

                    <div className="absolute inset-x-0 bottom-2.5 px-3">
                      <p className="truncate text-sm font-bold text-white">{item.name}</p>
                      <p className="truncate text-[11px] text-neutral-300">
                        {item.episodeName}
                        {item.currentTime > 10 ? ` • ${formatTime(item.currentTime)}` : ''}
                      </p>
                    </div>

                    <div className="absolute inset-x-0 bottom-0 h-1 bg-white/20">
                      <div
                        className="h-full bg-gradient-to-r from-emerald-400 to-sky-400"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )
      ) : (
        <div className="space-y-6">
          {/* Live Community Viewer Stats */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="inline-flex h-2.5 w-2.5 rounded-full bg-emerald-400 animate-pulse" />
                  <h2 className="text-base sm:text-lg font-extrabold text-white">
                    {t.myList.liveStatsTitle}
                  </h2>
                  <span className="rounded-full border border-emerald-400/30 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                    {t.myList.liveBadge}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-neutral-400">{t.myList.liveStatsSubtitle}</p>
              </div>

              <button
                type="button"
                onClick={() => void loadLiveStats()}
                disabled={liveLoading}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#11131A] px-3 py-1.5 text-xs font-semibold text-neutral-200 transition hover:border-white/30 hover:bg-white/10 disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${liveLoading ? 'animate-spin' : ''}`} />
                <span>{t.myList.liveRefresh}</span>
              </button>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              <div className="rounded-xl border border-emerald-500/25 bg-[#11131A] p-4">
                <div className="flex items-center justify-between text-xs text-neutral-400">
                  <span className="truncate">{t.myList.liveWatchingNow}</span>
                  <Eye className="h-4 w-4 shrink-0 text-emerald-400" />
                </div>
                <p className="mt-2 text-xl sm:text-2xl font-extrabold text-emerald-300">
                  {liveStats ? liveStats.watchingNow.toLocaleString() : '—'}
                </p>
              </div>

              <div className="rounded-xl border border-white/10 bg-[#11131A] p-4">
                <div className="flex items-center justify-between text-xs text-neutral-400">
                  <span className="truncate">{t.myList.liveTotalViewers}</span>
                  <Users className="h-4 w-4 shrink-0 text-sky-400" />
                </div>
                <p className="mt-2 text-xl sm:text-2xl font-extrabold text-white">
                  {liveStats ? liveStats.totalViewers.toLocaleString() : '—'}
                </p>
              </div>

              <div className="rounded-xl border border-white/10 bg-[#11131A] p-4">
                <div className="flex items-center justify-between text-xs text-neutral-400">
                  <span className="truncate">{t.myList.liveTotalViews}</span>
                  <TrendingUp className="h-4 w-4 shrink-0 text-violet-400" />
                </div>
                <p className="mt-2 text-xl sm:text-2xl font-extrabold text-white">
                  {liveStats ? liveStats.totalViews.toLocaleString() : '—'}
                </p>
              </div>

              <div className="rounded-xl border border-white/10 bg-[#11131A] p-4">
                <div className="flex items-center justify-between text-xs text-neutral-400">
                  <span className="truncate">{t.myList.liveTodayViews}</span>
                  <Activity className="h-4 w-4 shrink-0 text-amber-400" />
                </div>
                <p className="mt-2 text-xl sm:text-2xl font-extrabold text-white">
                  {liveStats ? liveStats.todayViews.toLocaleString() : '—'}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-xl border border-white/10 bg-[#11131A] p-4 sm:p-5">
                <div className="mb-3 flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                  <h3 className="text-sm sm:text-base font-bold text-white">
                    {t.myList.liveWatchingMovies}
                  </h3>
                </div>

                {!liveStats || liveStats.watchingMovies.length === 0 ? (
                  <p className="py-4 text-xs text-neutral-400">{t.myList.liveNoWatchingNow}</p>
                ) : (
                  <div className="space-y-2.5">
                    {liveStats.watchingMovies.map((item) => {
                      const imgSrc = resolveImageUrl(item.thumbUrl);
                      return (
                        <Link
                          key={item.slug}
                          to={`/watch/${item.slug}`}
                          className="group flex items-center justify-between gap-3 rounded-lg border border-white/[0.06] bg-white/[0.03] p-2 transition hover:border-white/25 hover:bg-white/[0.07]"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="h-11 w-16 shrink-0 overflow-hidden rounded bg-black/50">
                              {imgSrc && (
                                <img
                                  src={imgSrc}
                                  alt={item.title}
                                  className="h-full w-full object-cover"
                                />
                              )}
                            </div>
                            <p className="truncate text-xs sm:text-sm font-semibold text-neutral-100 group-hover:text-white">
                              {item.title}
                            </p>
                          </div>
                          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                            <span>
                              {item.viewers.toLocaleString()} {t.myList.liveViewerSuffix}
                            </span>
                          </span>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-white/10 bg-[#11131A] p-4 sm:p-5">
                <div className="mb-3 flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-sky-400" />
                  <h3 className="text-sm sm:text-base font-bold text-white">
                    {t.myList.liveTopWatchedMovies}
                  </h3>
                </div>

                {!liveStats || liveStats.topWatchedMovies.length === 0 ? (
                  <p className="py-4 text-xs text-neutral-400">{t.myList.liveNoViewsYet}</p>
                ) : (
                  <div className="space-y-2.5">
                    {liveStats.topWatchedMovies.map((item, idx) => {
                      const imgSrc = resolveImageUrl(item.thumbUrl);
                      return (
                        <Link
                          key={item.slug}
                          to={`/watch/${item.slug}`}
                          className="group flex items-center justify-between gap-3 rounded-lg border border-white/[0.06] bg-white/[0.03] p-2 transition hover:border-white/25 hover:bg-white/[0.07]"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="w-5 shrink-0 text-center text-xs font-extrabold text-amber-300">
                              #{idx + 1}
                            </span>
                            <div className="h-11 w-16 shrink-0 overflow-hidden rounded bg-black/50">
                              {imgSrc && (
                                <img
                                  src={imgSrc}
                                  alt={item.title}
                                  className="h-full w-full object-cover"
                                />
                              )}
                            </div>
                            <p className="truncate text-xs sm:text-sm font-semibold text-neutral-100 group-hover:text-white">
                              {item.title}
                            </p>
                          </div>
                          <span className="shrink-0 rounded-full border border-sky-400/25 bg-sky-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-sky-200">
                            {item.views.toLocaleString()} {t.myList.liveViewSuffix}
                          </span>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </section>

          <div className="border-t border-white/10 pt-6">
            <h2 className="mb-3 text-base sm:text-lg font-extrabold text-white">
              {t.myList.livePersonalTitle}
            </h2>
          </div>

          {/* Browser-local persistence warning banner */}
          <div className="flex flex-col gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3 min-w-0">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
              <div className="min-w-0">
                <p className="text-sm font-bold text-amber-200">
                  {t.myList.statsCacheWarningTitle}
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-amber-100/80">
                  {t.myList.statsCacheWarningBody}
                </p>
              </div>
            </div>

            {watchStats.totalSeconds > 0 && (
              <button
                type="button"
                onClick={() => {
                  if (confirmReset) {
                    clearWatchStats();
                    setConfirmReset(false);
                  } else {
                    setConfirmReset(true);
                  }
                }}
                className={`inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                  confirmReset
                    ? 'border-red-400/50 bg-red-500/20 text-red-200 hover:bg-red-500/30'
                    : 'border-white/15 bg-black/30 text-neutral-200 hover:bg-white/10'
                }`}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{confirmReset ? t.myList.statsResetConfirm : t.myList.statsReset}</span>
              </button>
            )}
          </div>

          {watchStats.totalSeconds <= 0 ? (
            <div className="rounded-xl border border-white/10 bg-[#11131A] px-4 py-16 text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-white/5 text-neutral-400">
                <BarChart3 className="h-6 w-6" />
              </div>
              <p className="text-base font-semibold text-neutral-200">
                {t.myList.statsEmptyTitle}
              </p>
              <p className="mx-auto mt-1 max-w-md text-xs text-neutral-400">
                {t.myList.statsEmptyHint}
              </p>
              <Link
                to="/browse"
                className="mt-5 inline-block rounded-lg bg-white px-5 py-2 text-sm font-bold text-black hover:bg-neutral-200"
              >
                {t.myList.exploreCatalog}
              </Link>
            </div>
          ) : (
            <>
              {/* 4 KPI Summary Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                <div className="rounded-xl border border-white/10 bg-[#11131A] p-4">
                  <div className="flex items-center justify-between text-xs text-neutral-400">
                    <span className="truncate">{t.myList.statsTotalTime}</span>
                    <Clock className="h-4 w-4 shrink-0 text-sky-400" />
                  </div>
                  <p className="mt-2 text-xl sm:text-2xl font-extrabold text-white truncate">
                    {formatWatchDuration(watchStats.totalSeconds, lang)}
                  </p>
                </div>

                <div className="rounded-xl border border-white/10 bg-[#11131A] p-4">
                  <div className="flex items-center justify-between text-xs text-neutral-400">
                    <span className="truncate">{t.myList.statsStreakLabel}</span>
                    <Flame className="h-4 w-4 shrink-0 text-amber-400" />
                  </div>
                  <p className="mt-2 text-xl sm:text-2xl font-extrabold text-white truncate">
                    {streak}{' '}
                    <span className="text-xs font-medium text-neutral-400">
                      {t.myList.statsStreakDays}
                    </span>
                  </p>
                </div>

                <div className="rounded-xl border border-white/10 bg-[#11131A] p-4">
                  <div className="flex items-center justify-between text-xs text-neutral-400">
                    <span className="truncate">{t.myList.statsWatchedTitles}</span>
                    <Film className="h-4 w-4 shrink-0 text-emerald-400" />
                  </div>
                  <p className="mt-2 text-xl sm:text-2xl font-extrabold text-white">
                    {watchedTitlesCount}
                  </p>
                </div>

                <div className="rounded-xl border border-white/10 bg-[#11131A] p-4">
                  <div className="flex items-center justify-between text-xs text-neutral-400">
                    <span className="truncate">{t.myList.statsWatchedEpisodes}</span>
                    <Tv className="h-4 w-4 shrink-0 text-violet-400" />
                  </div>
                  <p className="mt-2 text-xl sm:text-2xl font-extrabold text-white">
                    {totalWatchedEpisodes}
                  </p>
                </div>
              </div>

              {/* 7-Day Activity & Format Breakdown */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div className="rounded-xl border border-white/10 bg-[#11131A] p-4 sm:p-5 lg:col-span-2">
                  <div className="mb-4 flex items-center justify-between">
                    <h2 className="text-sm sm:text-base font-bold text-white">
                      {t.myList.statsDailyTitle}
                    </h2>
                    <span className="text-xs text-neutral-400">
                      {formatWatchDuration(
                        last7Days.reduce((sum, d) => sum + d.seconds, 0),
                        lang
                      )}
                    </span>
                  </div>

                  <div className="grid grid-cols-7 gap-2 sm:gap-3 items-end h-40 pt-4">
                    {last7Days.map((day) => {
                      const ratio = day.seconds > 0 ? day.seconds / maxDaySeconds : 0;
                      const barHeightPx =
                        day.seconds > 0 ? Math.max(8, Math.round(ratio * 100)) : 3;
                      return (
                        <div
                          key={day.dateKey}
                          className="flex flex-col items-center justify-end gap-1.5 h-full min-w-0"
                        >
                          <span className="text-[10px] text-neutral-400 truncate max-w-full">
                            {day.seconds > 0 ? formatWatchDuration(day.seconds, lang) : ''}
                          </span>
                          <div className="w-full flex items-end justify-center flex-1">
                            <div
                              className={`w-full max-w-[34px] rounded-t-md transition-all ${
                                day.seconds > 0
                                  ? day.isToday
                                    ? 'bg-gradient-to-t from-sky-500 to-emerald-400'
                                    : 'bg-gradient-to-t from-white/25 to-white/60'
                                  : 'bg-white/10'
                              }`}
                              style={{ height: `${barHeightPx}%` }}
                              title={`${day.shortDay} (${day.label}): ${formatWatchDuration(
                                day.seconds,
                                lang
                              )}`}
                            />
                          </div>
                          <div className="text-center leading-tight">
                            <p
                              className={`text-[11px] font-semibold ${
                                day.isToday ? 'text-emerald-300' : 'text-neutral-300'
                              }`}
                            >
                              {day.isToday ? t.myList.statsToday : day.shortDay}
                            </p>
                            <p className="text-[10px] text-neutral-500">{day.label}</p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="rounded-xl border border-white/10 bg-[#11131A] p-4 sm:p-5">
                  <h2 className="mb-4 text-sm sm:text-base font-bold text-white">
                    {t.myList.statsByFormat}
                  </h2>
                  <div className="space-y-3.5">
                    {formatBreakdown.map((item) => (
                      <div key={item.key} className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-neutral-200">{item.label}</span>
                          <span className="text-neutral-400">
                            {formatWatchDuration(item.seconds, lang)} ({item.pct}%)
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                          <div
                            className={`h-full rounded-full bg-gradient-to-r ${item.color}`}
                            style={{ width: `${item.pct}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Top Genres & Top Countries */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="rounded-xl border border-white/10 bg-[#11131A] p-4 sm:p-5">
                  <div className="mb-4 flex items-center gap-2">
                    <Tag className="h-4 w-4 text-emerald-400" />
                    <h2 className="text-sm sm:text-base font-bold text-white">
                      {t.myList.statsTopGenres}
                    </h2>
                  </div>

                  {topGenres.length === 0 ? (
                    <p className="text-xs text-neutral-400">{t.myList.statsNoGenreData}</p>
                  ) : (
                    <div className="space-y-3">
                      {topGenres.map((genre, idx) => {
                        const pct = Math.max(
                          6,
                          Math.round((genre.seconds / maxGenreSeconds) * 100)
                        );
                        return (
                          <Link
                            key={genre.slug}
                            to={`/browse?category=${genre.slug}`}
                            className="block group space-y-1"
                          >
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-semibold text-neutral-200 group-hover:text-white transition truncate">
                                #{idx + 1} {genre.name}
                              </span>
                              <span className="text-neutral-400 shrink-0 ml-2">
                                {formatWatchDuration(genre.seconds, lang)}
                              </span>
                            </div>
                            <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                              <div
                                className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-sky-400 transition-all group-hover:brightness-110"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="rounded-xl border border-white/10 bg-[#11131A] p-4 sm:p-5">
                  <div className="mb-4 flex items-center gap-2">
                    <Globe className="h-4 w-4 text-sky-400" />
                    <h2 className="text-sm sm:text-base font-bold text-white">
                      {t.myList.statsTopCountries}
                    </h2>
                  </div>

                  {topCountries.length === 0 ? (
                    <p className="text-xs text-neutral-400">{t.myList.statsNoCountryData}</p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {topCountries.map((country) => (
                        <Link
                          key={country.slug}
                          to={`/browse?country=${country.slug}`}
                          className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold text-neutral-200 transition hover:border-white/30 hover:bg-white/10 hover:text-white"
                        >
                          <span>{country.name}</span>
                          <span className="rounded bg-black/40 px-1.5 py-0.5 text-[11px] font-medium text-sky-300">
                            {formatWatchDuration(country.seconds, lang)}
                          </span>
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Most-Watched Titles */}
              {topMovies.length > 0 && (
                <div className="rounded-xl border border-white/10 bg-[#11131A] p-4 sm:p-5">
                  <h2 className="mb-4 text-sm sm:text-base font-bold text-white">
                    {t.myList.statsTopMovies}
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                    {topMovies.map((item, idx) => {
                      const imgSrc = resolveImageUrl(item.thumb_url);
                      return (
                        <Link
                          key={item.slug}
                          to={`/watch/${item.slug}`}
                          className="group relative aspect-video overflow-hidden rounded-lg bg-black/60 ring-1 ring-white/10 hover:ring-white/35"
                        >
                          {imgSrc && (
                            <img
                              src={imgSrc}
                              alt={item.name}
                              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.06]"
                            />
                          )}
                          <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/30 to-black/20" />
                          <span className="absolute top-2 left-2 rounded bg-black/75 px-1.5 py-0.5 text-[11px] font-bold text-amber-300 ring-1 ring-white/15">
                            #{idx + 1}
                          </span>
                          <span className="absolute top-2 right-2 rounded bg-emerald-500/20 px-2 py-0.5 text-[11px] font-semibold text-emerald-200 ring-1 ring-emerald-400/30">
                            {formatWatchDuration(item.seconds, lang)}
                          </span>
                          <div className="absolute inset-x-0 bottom-2 px-2.5">
                            <p className="truncate text-xs font-bold text-white">{item.name}</p>
                            {item.origin_name && (
                              <p className="truncate text-[10px] text-neutral-300">
                                {item.origin_name}
                              </p>
                            )}
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </main>
  );
}
