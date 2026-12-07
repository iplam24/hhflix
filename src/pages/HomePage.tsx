import { useEffect, useState } from 'react';
import { ContinueWatchingRow } from '../components/ContinueWatchingRow';
import { HeroBillboard } from '../components/HeroBillboard';
import { MovieRow } from '../components/MovieRow';
import { fetchDonghuaList, fetchMergedCategories } from '../services/kkphim';
import type { MovieItem } from '../types/movie';

interface RowState {
  items: MovieItem[];
  loading: boolean;
  error: string | null;
}

const initialRow: RowState = { items: [], loading: true, error: null };

export function HomePage() {
  const [latest, setLatest] = useState<RowState>(initialRow);
  const [xianxia, setXianxia] = useState<RowState>(initialRow);
  const [adventure, setAdventure] = useState<RowState>(initialRow);
  const [action, setAction] = useState<RowState>(initialRow);
  const [dubbed, setDubbed] = useState<RowState>(initialRow);
  const [comedy, setComedy] = useState<RowState>(initialRow);
  const [wuxia, setWuxia] = useState<RowState>(initialRow);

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

    loadRow(
      () => fetchDonghuaList({ page: 1, limit: 15 }).then((r) => r.items),
      setLatest
    );
    loadRow(
      () =>
        fetchDonghuaList({ category: 'vien-tuong', page: 1, limit: 18 }).then(
          (r) => r.items
        ),
      setXianxia
    );
    loadRow(
      () =>
        fetchDonghuaList({ category: 'phieu-luu', page: 1, limit: 18 }).then(
          (r) => r.items
        ),
      setAdventure
    );
    loadRow(
      () =>
        fetchDonghuaList({ category: 'hanh-dong', page: 1, limit: 18 }).then(
          (r) => r.items
        ),
      setAction
    );
    loadRow(
      () =>
        fetchDonghuaList({ sort_lang: 'thuyet-minh', page: 1, limit: 18 }).then(
          (r) => r.items
        ),
      setDubbed
    );
    loadRow(
      () =>
        fetchDonghuaList({ category: 'hai-huoc', page: 1, limit: 18 }).then(
          (r) => r.items
        ),
      setComedy
    );
    loadRow(
      () => fetchMergedCategories(['co-trang', 'vo-thuat'], 14),
      setWuxia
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
          title="Top 10 Hoạt Hình Trung Quốc Mới Cập Nhật"
          movies={latest.items.slice(0, 10)}
          loading={latest.loading}
          error={latest.error}
          viewAllTo="/browse"
          variant="top10"
        />

        <MovieRow
          title="Tiên Hiệp & Viễn Tưởng"
          movies={xianxia.items}
          loading={xianxia.loading}
          error={xianxia.error}
          viewAllTo="/browse?category=vien-tuong"
        />

        <MovieRow
          title="Phiêu Lưu & Kỳ Ảo"
          movies={adventure.items}
          loading={adventure.loading}
          error={adventure.error}
          viewAllTo="/browse?category=phieu-luu"
        />

        <MovieRow
          title="Hành Động & Chiến Đấu"
          movies={action.items}
          loading={action.loading}
          error={action.error}
          viewAllTo="/browse?category=hanh-dong"
        />

        <MovieRow
          title="Bản Thuyết Minh"
          movies={dubbed.items}
          loading={dubbed.loading}
          error={dubbed.error}
          viewAllTo="/browse?lang=thuyet-minh"
        />

        <MovieRow
          title="Hài Hước & Giải Trí"
          movies={comedy.items}
          loading={comedy.loading}
          error={comedy.error}
          viewAllTo="/browse?category=hai-huoc"
        />

        <MovieRow
          title="Cổ Trang & Võ Thuật"
          movies={wuxia.items}
          loading={wuxia.loading}
          error={wuxia.error}
          viewAllTo="/browse?category=co-trang"
        />
      </div>
    </main>
  );
}
