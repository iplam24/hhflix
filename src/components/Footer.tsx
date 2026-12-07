import { Link } from 'react-router-dom';

export function Footer() {
  return (
    <footer className="mt-16 border-t border-white/10 bg-[#0d0d0d] py-10 text-neutral-400">
      <div className="mx-auto max-w-[1600px] px-4 sm:px-8 lg:px-12">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-baseline gap-2">
              <span className="font-display text-2xl tracking-wider text-[#E50914]">
                HHFLIX
              </span>
              <span className="text-xs font-semibold uppercase tracking-widest text-neutral-500">
                Cinema &amp; Animation
              </span>
            </div>
            <p className="mt-1.5 text-xs text-neutral-500">
              Xem Phim Bộ, Phim Lẻ, Hoạt Hình &amp; TV Shows chất lượng cao không quảng cáo.
            </p>
          </div>

          <div className="flex flex-wrap gap-5 text-xs font-medium text-neutral-400">
            <Link to="/" className="hover:text-white transition-colors">
              Trang chủ
            </Link>
            <Link to="/latest" className="hover:text-white transition-colors">
              Mới cập nhật
            </Link>
            <Link to="/browse?list=phim-bo" className="hover:text-white transition-colors">
              Phim Bộ
            </Link>
            <Link to="/browse?list=phim-le" className="hover:text-white transition-colors">
              Phim Lẻ
            </Link>
            <Link to="/browse?list=hoat-hinh" className="hover:text-white transition-colors">
              Hoạt Hình
            </Link>
            <Link to="/my-list" className="hover:text-white transition-colors">
              Danh sách của tôi
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
