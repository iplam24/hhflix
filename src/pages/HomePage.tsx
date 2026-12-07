import { useEffect, useState } from 'react';
import { ContinueWatchingRow } from '../components/ContinueWatchingRow';
import { HeroBillboard } from '../components/HeroBillboard';
import { MovieRow } from '../components/MovieRow';
import { fetchMovieList } from '../services/kkphim';
import type { MovieItem } from '../types/movie';

interface RowState {
  items: MovieItem[];
  loading: boolean;
  error: string | null;
}

const initialRow: RowState = { items: [], loading: true, error: null };

export function HomePage() {
  const [latest, setLatest] = useState<RowState>(initialRow);
  const [series, setSeries] = useState<RowState>(initialRow);
  const [singleMovies, setSingleMovies] = useState<RowState>(initialRow);
  const [donghua, setDonghua] = useState<RowState>(initialRow);
  const [korean, setKorean] = useState<RowState>(initialRow);
  const [usuk, setUsuk] = useState<RowState>(initialRow);
  const [anime, setAnime] = useState<RowState>(initialRow);
  const [dubbed, setDubbed] = useState<RowState>(initialRow);
  const [action, setAction] = useState<RowState>(initialRow);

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
            error: err instanceof Error ? err.message : 'Lỗi tải dữ liệu',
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
    loadRow(
      () => fetchMovieList({ country: 'han-quoc', page: 1, limit: 18 }).then((r) => r.items),
      setKorean
    );
    loadRow(
      () => fetchMovieList({ country: 'au-my', page: 1, limit: 18 }).then((r) => r.items),
      setUsuk
    );
    loadRow(
      () =>
        fetchMovieList({
          list: 'hoat-hinh',
          country: 'nhat-ban',
          page: 1,
          limit: 18,
        }).then((r) => r.items),
      setAnime
    );
    loadRow(
      () =>
        fetchMovieList({ list: 'phim-thuyet-minh', page: 1, limit: 18 }).then((r) => r.items),
      setDubbed
    );
    loadRow(
      () => fetchMovieList({ category: 'hanh-dong', page: 1, limit: 18 }).then((r) => r.items),
      setAction
    );

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <main className="min-h-screen bg-[#141414]">
      <HeroBillboard movies={latest.items} loading={latest.loading} />

      <div className="relative z-20 -mt-10 sm:-mt-16 space-y-2 pb-6">
        <ContinueWatchingRow />

        <MovieRow
          title="Top 10 Phim Mới Cập Nhật"
          movies={latest.items.slice(0, 10)}
          loading={latest.loading}
          error={latest.error}
          viewAllTo="/latest"
          variant="top10"
        />

        <MovieRow
          title="Phim Bộ Mới Nhất"
          movies={series.items}
          loading={series.loading}
          error={series.error}
          viewAllTo="/browse?list=phim-bo"
        />

        <MovieRow
          title="Phim Lẻ Tuyển Chọn"
          movies={singleMovies.items}
          loading={singleMovies.loading}
          error={singleMovies.error}
          viewAllTo="/browse?list=phim-le"
        />

        <MovieRow
          title="Hoạt Hình Trung Quốc (Donghua)"
          movies={donghua.items}
          loading={donghua.loading}
          error={donghua.error}
          viewAllTo="/browse?list=hoat-hinh&country=trung-quoc"
        />

        <MovieRow
          title="Phim Hàn Quốc Hot"
          movies={korean.items}
          loading={korean.loading}
          error={korean.error}
          viewAllTo="/browse?country=han-quoc"
        />

        <MovieRow
          title="Bom Tấn Âu Mỹ"
          movies={usuk.items}
          loading={usuk.loading}
          error={usuk.error}
          viewAllTo="/browse?country=au-my"
        />

        <MovieRow
          title="Anime Nhật Bản"
          movies={anime.items}
          loading={anime.loading}
          error={anime.error}
          viewAllTo="/browse?list=hoat-hinh&country=nhat-ban"
        />

        <MovieRow
          title="Phim Thuyết Minh"
          movies={dubbed.items}
          loading={dubbed.loading}
          error={dubbed.error}
          viewAllTo="/browse?list=phim-thuyet-minh"
        />

        <MovieRow
          title="Hành Động & Kịch Tính"
          movies={action.items}
          loading={action.loading}
          error={action.error}
          viewAllTo="/browse?category=hanh-dong"
        />
      </div>
    </main>
  );
}
