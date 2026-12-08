import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Play, Trash2, X } from 'lucide-react';
import { MovieCard } from '../components/MovieCard';
import { useLanguage } from '../context/LanguageContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useMyList } from '../hooks/useMyList';
import { useWatchHistory } from '../hooks/useWatchHistory';
import { formatTime, resolveImageUrl } from '../utils/format';

export function MyListPage() {
  const [tab, setTab] = useState<'list' | 'history'>('list');
  const { myList, removeFromMyList } = useMyList();
  const { history, removeProgress, clearHistory } = useWatchHistory();
  const { t } = useLanguage();
  useDocumentTitle(t.myList.title);
  const navigate = useNavigate();

  return (
    <main className="mx-auto min-h-screen max-w-[1600px] px-4 pt-24 pb-12 sm:px-8 lg:px-12">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white">
            {t.myList.title}
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-neutral-400">{t.myList.subtitle}</p>
        </div>

        <div className="flex items-center gap-1.5 rounded-lg bg-[#11131A] p-1 border border-white/10">
          <button
            type="button"
            onClick={() => setTab('list')}
            className={`rounded-md px-4 py-1.5 text-xs sm:text-sm font-semibold transition cursor-pointer ${
              tab === 'list' ? 'bg-white text-black font-bold' : 'text-neutral-300 hover:text-white'
            }`}
          >
            {t.myList.tabList} ({myList.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('history')}
            className={`rounded-md px-4 py-1.5 text-xs sm:text-sm font-semibold transition cursor-pointer ${
              tab === 'history'
                ? 'bg-white text-black font-bold'
                : 'text-neutral-300 hover:text-white'
            }`}
          >
            {t.myList.tabHistory} ({history.length})
          </button>
        </div>
      </div>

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
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {myList.map((item) => (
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
                    episode_current: item.episode_current,
                    lang: item.lang,
                  }}
                />
                <button
                  type="button"
                  onClick={() => removeFromMyList(item.slug)}
                  title={t.myList.removeFromList}
                  className="absolute top-2 left-2 z-30 flex h-7 w-7 items-center justify-center rounded-full bg-black/80 text-neutral-300 opacity-0 transition-opacity hover:bg-white hover:text-black group-hover/saved:opacity-100 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )
      ) : history.length === 0 ? (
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

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {history.map((item) => {
              const imgSrc = resolveImageUrl(item.thumb_url || item.poster_url);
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
      )}
    </main>
  );
}
