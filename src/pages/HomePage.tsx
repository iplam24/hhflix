import { useEffect, useState } from 'react';
import { ContinueWatchingRow } from '../components/ContinueWatchingRow';
import { ForYouRow } from '../components/ForYouRow';
import { HeroBillboard } from '../components/HeroBillboard';
import { MovieRow } from '../components/MovieRow';
import { useLanguage } from '../context/LanguageContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useInView } from '../hooks/useInView';
import { useWatchHistory } from '../hooks/useWatchHistory';
import { fetchMovieList, type MovieQueryParams } from '../services/kkphim';
import type { MovieItem } from '../types/movie';

interface RowState {
  items: MovieItem[];
  loading: boolean;
  error: string | null;
}

const initialRow: RowState = { items: [], loading: true, error: null };

function DeferredMovieRow({
  title,
  query,
  viewAllTo,
}: {
  title: string;
  query: MovieQueryParams;
  viewAllTo: string;
}) {
  const { ref, inView } = useInView<HTMLDivElement>('380px');
  const [state, setState] = useState<RowState>(initialRow);
  const queryKey = JSON.stringify(query);

  useEffect(() => {
    if (!inView) return;
    let cancelled = false;
    setState((prev) => ({ ...prev, loading: true, error: null }));

    fetchMovieList(query)
      .then((res) => {
        if (!cancelled) setState({ items: res.items, loading: false, error: null });
      })
      .catch((err) => {
        if (!cancelled) {
          setState({
            items: [],
            loading: false,
            error: err instanceof Error ? err.message : 'Error loading data',
          });
        }
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inView, queryKey]);

  return (
    <div ref={ref} className="min-h-[244px]">
      <MovieRow
        title={title}
        movies={state.items}
        loading={state.loading}
        error={state.error}
        viewAllTo={viewAllTo}
      />
    </div>
  );
}

export function HomePage() {
  const [latest, setLatest] = useState<RowState>(initialRow);
  const [series, setSeries] = useState<RowState>(initialRow);
  const [singleMovies, setSingleMovies] = useState<RowState>(initialRow);
  const [donghua, setDonghua] = useState<RowState>(initialRow);
  const { t } = useLanguage();
  const { checkUpdatesFromList } = useWatchHistory();
  useDocumentTitle(null);

  useEffect(() => {
    if (latest.items.length > 0) {
      checkUpdatesFromList(latest.items);
    }
  }, [latest.items, checkUpdatesFromList]);

  useEffect(() => {
    let cancelled = false;

    const loadRow = async (
      fetcher: () => Promise<MovieItem[]>,
      setter: React.Dispatch<React.SetStateAction<RowState>>
    ) => {
      try {
        const items = await fetcher();
        if (!cancelled) setter({ items, loading: false, error: null });
      } catch (err) {
        if (!cancelled) {
          setter({
            items: [],
            loading: false,
            error: err instanceof Error ? err.message : 'Error loading data',
          });
        }
      }
    };

    loadRow(() => fetchMovieList({ page: 1, limit: 16 }).then((r) => r.items), setLatest);
    loadRow(
      () => fetchMovieList({ list: 'phim-bo', page: 1, limit: 18 }).then((r) => r.items),
      setSeries
    );
    loadRow(
      () => fetchMovieList({ list: 'phim-le', page: 1, limit: 18 }).then((r) => r.items),
      setSingleMovies
    );
    loadRow(
      () =>
        fetchMovieList({
          list: 'hoat-hinh',
          country: 'trung-quoc',
          page: 1,
          limit: 18,
        }).then((r) => r.items),
      setDonghua
    );

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <main className="min-h-screen bg-[#090A0F]">
      <HeroBillboard movies={latest.items} loading={latest.loading} />

      <div className="relative z-20 -mt-6 sm:-mt-8 space-y-2 pb-6">
        <ContinueWatchingRow />
        <ForYouRow />

        <MovieRow
          title={t.rows.top10Latest}
          movies={latest.items.slice(0, 10)}
          loading={latest.loading}
          error={latest.error}
          viewAllTo="/latest"
          variant="top10"
        />

        <DeferredMovieRow
          title={t.rows.vsmov4k}
          query={{ list: '4k', page: 1, limit: 18 }}
          viewAllTo="/browse?list=4k"
        />

        <MovieRow
          title={t.rows.latestSeries}
          movies={series.items}
          loading={series.loading}
          error={series.error}
          viewAllTo="/browse?list=phim-bo"
        />

        <MovieRow
          title={t.rows.selectedMovies}
          movies={singleMovies.items}
          loading={singleMovies.loading}
          error={singleMovies.error}
          viewAllTo="/browse?list=phim-le"
        />

        <MovieRow
          title={t.rows.donghuaRow}
          movies={donghua.items}
          loading={donghua.loading}
          error={donghua.error}
          viewAllTo="/browse?list=hoat-hinh&country=trung-quoc"
        />

        <DeferredMovieRow
          title={t.rows.koreanHot}
          query={{ country: 'han-quoc', page: 1, limit: 18 }}
          viewAllTo="/browse?country=han-quoc"
        />

        <DeferredMovieRow
          title={t.rows.westernBlockbusters}
          query={{ country: 'au-my', page: 1, limit: 18 }}
          viewAllTo="/browse?country=au-my"
        />

        <DeferredMovieRow
          title={t.rows.animeJapan}
          query={{ list: 'hoat-hinh', country: 'nhat-ban', page: 1, limit: 18 }}
          viewAllTo="/browse?list=hoat-hinh&country=nhat-ban"
        />

        <DeferredMovieRow
          title={t.rows.dubbedMovies}
          query={{ list: 'phim-thuyet-minh', page: 1, limit: 18 }}
          viewAllTo="/browse?list=phim-thuyet-minh"
        />

        <DeferredMovieRow
          title={t.rows.actionDrama}
          query={{ category: 'hanh-dong', page: 1, limit: 18 }}
          viewAllTo="/browse?category=hanh-dong"
        />
      </div>
    </main>
  );
}
