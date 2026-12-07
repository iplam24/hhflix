import { Link } from 'react-router-dom';
import { BrandLogo } from './BrandLogo';

export function Footer() {
  return (
    <footer className="mt-16 border-t border-cyan-400/15 bg-[#05080F] py-10 text-neutral-400">
      <div className="mx-auto max-w-[1600px] px-4 sm:px-8 lg:px-12">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <Link to="/" className="inline-flex">
              <BrandLogo size="sm" showSubtitle />
            </Link>
            <p className="mt-2 text-xs text-neutral-500">
              Xem Phim Bộ, Phim Lẻ, Hoạt Hình &amp; TV Shows chất lượng cao không quảng cáo.
            </p>
          </div>

          <div className="flex flex-wrap gap-5 text-xs font-medium text-neutral-400">
            <Link to="/" className="hover:text-emerald-300 transition-colors">
              Trang chủ
            </Link>
            <Link to="/latest" className="hover:text-emerald-300 transition-colors">
              Mới cập nhật
            </Link>
            <Link to="/browse?list=phim-bo" className="hover:text-emerald-300 transition-colors">
              Phim Bộ
            </Link>
            <Link to="/browse?list=phim-le" className="hover:text-emerald-300 transition-colors">
              Phim Lẻ
            </Link>
            <Link to="/browse?list=hoat-hinh" className="hover:text-emerald-300 transition-colors">
              Hoạt Hình
            </Link>
            <Link to="/my-list" className="hover:text-emerald-300 transition-colors">
              Danh sách của tôi
            </Link>
            <Link to="/policy" className="hover:text-emerald-300 transition-colors">
              Chính sách &amp; Miễn trừ
            </Link>
            <Link to="/policy#dmca" className="hover:text-emerald-300 transition-colors">
              DMCA
            </Link>
            <Link to="/policy#privacy" className="hover:text-emerald-300 transition-colors">
              Quyền riêng tư
            </Link>
            <Link to="/policy#terms" className="hover:text-emerald-300 transition-colors">
              Điều khoản
            </Link>
          </div>
        </div>

        <div className="mt-8 border-t border-cyan-400/10 pt-5 text-[11px] leading-relaxed text-neutral-500 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p>
            <strong className="text-neutral-300">Miễn trừ trách nhiệm:</strong> VXPHIM là dự án cá nhân phi thương mại, không lưu trữ hay sở hữu bất kỳ tệp video nào; toàn bộ dữ liệu hiển thị được tổng hợp từ API công khai của bên thứ ba.
          </p>
          <Link
            to="/policy"
            className="shrink-0 font-semibold text-cyan-400 underline underline-offset-4 hover:text-emerald-300 transition-colors"
          >
            Xem trang Chính sách &rarr;
          </Link>
        </div>
      </div>
    </footer>
  );
}
