import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { useMyList } from '../hooks/useMyList';
import { BrandLogo } from './BrandLogo';
import { InstallAppButton } from './InstallAppButton';
import { NavbarSearch } from './NavbarSearch';

export function Navbar() {
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const progressBarRef = useRef<HTMLDivElement>(null);
  const location = useLocation();
  const { myList } = useMyList();

  useEffect(() => {
    let rafId = 0;
    const updateScrollState = () => {
      rafId = 0;
      const y = window.scrollY;
      setScrolled(y > 36);
      if (progressBarRef.current) {
        if (y <= 4) {
          progressBarRef.current.style.transform = 'scaleX(0)';
          return;
        }
        const doc = document.documentElement;
        const scrollable = Math.max(1, doc.scrollHeight - window.innerHeight);
        const ratio = Math.min(1, Math.max(0, y / scrollable));
        progressBarRef.current.style.transform = `scaleX(${ratio.toFixed(4)})`;
      }
    };
    const onScroll = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(updateScrollState);
      }
    };
    updateScrollState();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => onScroll())
        : null;
    ro?.observe(document.body);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      ro?.disconnect();
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname, location.search]);

  const browseList =
    location.pathname === '/browse'
      ? new URLSearchParams(location.search).get('list') || ''
      : '';

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `rounded-full px-3 py-1.5 text-sm font-medium transition-all duration-200 ${
      isActive
        ? 'bg-gradient-to-r from-emerald-500/20 to-cyan-500/20 text-emerald-300 font-semibold ring-1 ring-cyan-400/35 shadow-[0_0_14px_rgba(6,182,212,0.18)]'
        : 'text-neutral-300 hover:bg-white/5 hover:text-white'
    }`;

  const browseItemClass = (active: boolean) =>
    `rounded-full px-3 py-1.5 text-sm font-medium transition-all duration-200 ${
      active
        ? 'bg-gradient-to-r from-emerald-500/20 to-cyan-500/20 text-emerald-300 font-semibold ring-1 ring-cyan-400/35 shadow-[0_0_14px_rgba(6,182,212,0.18)]'
        : 'text-neutral-300 hover:bg-white/5 hover:text-white'
    }`;

  return (
    <header
      className={`fixed top-0 left-0 right-0 z-40 transition-all duration-300 ${
        scrolled
          ? 'bg-[#070B12]/88 backdrop-blur-xl border-b border-cyan-400/15 shadow-[0_8px_32px_rgba(0,0,0,0.65)]'
          : 'bg-gradient-to-b from-[#070B12]/90 via-[#070B12]/45 to-transparent'
      }`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-0 right-0 h-[2px] bg-white/5 overflow-hidden"
      >
        <div
          ref={progressBarRef}
          style={{ transform: 'scaleX(0)' }}
          className="h-full w-full origin-left bg-gradient-to-r from-emerald-400 via-cyan-400 to-blue-500 shadow-[0_0_10px_rgba(6,182,212,0.75)] will-change-transform"
        />
      </div>

      <div className="mx-auto flex h-16 max-w-[1600px] items-center justify-between px-4 sm:px-8 lg:px-12">
        <div className="flex items-center gap-5 lg:gap-7">
          <Link to="/" className="group transition-transform duration-200 hover:scale-[1.02]">
            <BrandLogo size="md" showSubtitle />
          </Link>

          <nav className="hidden lg:flex items-center gap-1.5">
            <NavLink to="/" end className={navLinkClass}>
              Trang chủ
            </NavLink>
            <NavLink to="/latest" className={navLinkClass}>
              Mới cập nhật
            </NavLink>
            <Link
              to="/browse?list=phim-bo"
              className={browseItemClass(browseList === 'phim-bo')}
            >
              Phim Bộ
            </Link>
            <Link
              to="/browse?list=phim-le"
              className={browseItemClass(browseList === 'phim-le')}
            >
              Phim Lẻ
            </Link>
            <Link
              to="/browse?list=hoat-hinh"
              className={browseItemClass(browseList === 'hoat-hinh')}
            >
              Hoạt Hình
            </Link>
            <Link
              to="/browse"
              className={browseItemClass(location.pathname === '/browse' && !browseList)}
            >
              Kho phim
            </Link>
            <NavLink to="/my-list" className={navLinkClass}>
              Danh sách
              {myList.length > 0 && (
                <span className="ml-1.5 rounded-full bg-cyan-500/20 px-1.5 py-0.5 text-[11px] font-bold text-cyan-200">
                  {myList.length}
                </span>
              )}
            </NavLink>
            <NavLink to="/policy" className={navLinkClass}>
              Chính sách
            </NavLink>
          </nav>
        </div>

        <div className="flex items-center gap-3">
          <div className="hidden sm:block">
            <InstallAppButton />
          </div>

          <NavbarSearch />

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label="Mở menu"
            className="flex h-9 w-9 items-center justify-center rounded-md text-neutral-200 hover:bg-white/10 lg:hidden cursor-pointer"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="border-t border-cyan-400/15 bg-[#070B12]/98 px-4 py-4 lg:hidden animate-fadeIn">
          <nav className="flex flex-col gap-3">
            <Link to="/" className="py-1.5 text-sm font-medium text-neutral-200 hover:text-emerald-300">
              Trang chủ
            </Link>
            <Link
              to="/latest"
              className="py-1.5 text-sm font-medium text-neutral-200 hover:text-emerald-300"
            >
              Mới cập nhật
            </Link>
            <Link
              to="/browse?list=phim-bo"
              className="py-1.5 text-sm font-medium text-neutral-200 hover:text-emerald-300"
            >
              Phim Bộ
            </Link>
            <Link
              to="/browse?list=phim-le"
              className="py-1.5 text-sm font-medium text-neutral-200 hover:text-emerald-300"
            >
              Phim Lẻ
            </Link>
            <Link
              to="/browse?list=hoat-hinh"
              className="py-1.5 text-sm font-medium text-neutral-200 hover:text-emerald-300"
            >
              Hoạt Hình
            </Link>
            <Link
              to="/browse"
              className="py-1.5 text-sm font-medium text-neutral-200 hover:text-emerald-300"
            >
              Kho phim
            </Link>
            <Link
              to="/my-list"
              className="py-1.5 text-sm font-medium text-neutral-200 hover:text-emerald-300"
            >
              Danh sách của tôi ({myList.length})
            </Link>
            <Link
              to="/policy"
              className="py-1.5 text-sm font-medium text-neutral-200 hover:text-emerald-300"
            >
              Chính sách &amp; Miễn trừ
            </Link>
            <div className="pt-1">
              <InstallAppButton mobile />
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}
