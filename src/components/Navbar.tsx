import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { useMyList } from '../hooks/useMyList';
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
    `relative py-1 text-sm font-medium transition-colors after:absolute after:bottom-0 after:left-0 after:h-[2px] after:w-full after:rounded-full after:bg-[#E50914] after:transition-transform after:duration-200 ${
      isActive
        ? 'text-white font-semibold after:scale-x-100'
        : 'text-neutral-300 hover:text-white after:scale-x-0 hover:after:scale-x-100'
    }`;

  const browseItemClass = (active: boolean) =>
    `relative py-1 text-sm font-medium transition-colors after:absolute after:bottom-0 after:left-0 after:h-[2px] after:w-full after:rounded-full after:bg-[#E50914] after:transition-transform after:duration-200 ${
      active
        ? 'text-white font-semibold after:scale-x-100'
        : 'text-neutral-300 hover:text-white after:scale-x-0 hover:after:scale-x-100'
    }`;

  return (
    <header
      className={`fixed top-0 left-0 right-0 z-40 transition-all duration-300 ${
        scrolled
          ? 'bg-[#141414]/95 backdrop-blur-md shadow-[0_8px_30px_rgba(0,0,0,0.65)]'
          : 'bg-gradient-to-b from-black/85 via-black/45 to-transparent'
      }`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-0 right-0 h-[2px] bg-white/5 overflow-hidden"
      >
        <div
          ref={progressBarRef}
          style={{ transform: 'scaleX(0)' }}
          className="h-full w-full origin-left bg-[#E50914] shadow-[0_0_8px_rgba(229,9,20,0.75)] will-change-transform"
        />
      </div>
      <div className="mx-auto flex h-16 max-w-[1600px] items-center justify-between px-4 sm:px-8 lg:px-12">
        <div className="flex items-center gap-6 lg:gap-8">
          <Link to="/" className="flex items-baseline gap-2 group">
            <span className="font-display text-3xl sm:text-[34px] tracking-wider text-[#E50914] transition-transform group-hover:scale-[1.03]">
              HHFLIX
            </span>
            <span className="hidden sm:inline-block rounded border border-white/20 bg-white/10 px-1.5 py-0.5 text-[10px] font-bold tracking-widest text-neutral-200">
              CINEMA
            </span>
          </Link>

          <nav className="hidden lg:flex items-center gap-5">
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
                <span className="ml-1.5 rounded-full bg-white/15 px-1.5 py-0.5 text-[11px] text-neutral-200">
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
        <div className="border-t border-white/10 bg-[#141414]/98 px-4 py-4 lg:hidden animate-fadeIn">
          <nav className="flex flex-col gap-3">
            <Link to="/" className="py-1.5 text-sm font-medium text-neutral-200 hover:text-white">
              Trang chủ
            </Link>
            <Link
              to="/latest"
              className="py-1.5 text-sm font-medium text-neutral-200 hover:text-white"
            >
              Mới cập nhật
            </Link>
            <Link
              to="/browse?list=phim-bo"
              className="py-1.5 text-sm font-medium text-neutral-200 hover:text-white"
            >
              Phim Bộ
            </Link>
            <Link
              to="/browse?list=phim-le"
              className="py-1.5 text-sm font-medium text-neutral-200 hover:text-white"
            >
              Phim Lẻ
            </Link>
            <Link
              to="/browse?list=hoat-hinh"
              className="py-1.5 text-sm font-medium text-neutral-200 hover:text-white"
            >
              Hoạt Hình
            </Link>
            <Link
              to="/browse"
              className="py-1.5 text-sm font-medium text-neutral-200 hover:text-white"
            >
              Kho phim
            </Link>
            <Link
              to="/my-list"
              className="py-1.5 text-sm font-medium text-neutral-200 hover:text-white"
            >
              Danh sách của tôi ({myList.length})
            </Link>
            <Link
              to="/policy"
              className="py-1.5 text-sm font-medium text-neutral-200 hover:text-white"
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
