import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Menu, Search, X } from 'lucide-react';
import { useMyList } from '../hooks/useMyList';
import { InstallAppButton } from './InstallAppButton';

export function Navbar() {
  const [scrolled, setScrolled] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [mobileOpen, setMobileOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const location = useLocation();
  const { myList } = useMyList();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 36);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (searchOpen) {
      inputRef.current?.focus();
    }
  }, [searchOpen]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;
    navigate(`/search?q=${encodeURIComponent(trimmed)}`);
  };

  const handleQueryChange = (val: string) => {
    setQuery(val);
    if (location.pathname === '/search') {
      navigate(val.trim() ? `/search?q=${encodeURIComponent(val.trim())}` : '/search', {
        replace: true,
      });
    }
  };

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
          </nav>
        </div>

        <div className="flex items-center gap-3">
          <div className="hidden sm:block">
            <InstallAppButton />
          </div>

          <form
            onSubmit={handleSearchSubmit}
            className={`flex items-center overflow-hidden rounded-sm transition-all duration-300 ${
              searchOpen
                ? 'w-48 sm:w-68 border border-white/60 bg-black/85 px-2.5 py-1.5'
                : 'w-9 border border-transparent bg-transparent'
            }`}
          >
            <button
              type="button"
              onClick={() => {
                if (searchOpen && !query.trim()) {
                  setSearchOpen(false);
                } else {
                  setSearchOpen(true);
                  inputRef.current?.focus();
                }
              }}
              aria-label="Tìm kiếm phim"
              className="flex h-7 w-7 shrink-0 items-center justify-center text-white hover:text-neutral-300 cursor-pointer"
            >
              <Search className="h-5 w-5" />
            </button>

            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => handleQueryChange(e.target.value)}
              onBlur={() => {
                if (!query.trim()) setSearchOpen(false);
              }}
              placeholder="Tìm phim bộ, phim lẻ, hoạt hình..."
              className={`ml-1.5 w-full bg-transparent text-sm text-white placeholder-neutral-400 outline-none ${
                searchOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'
              }`}
            />

            {searchOpen && query && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  inputRef.current?.focus();
                }}
                aria-label="Xóa từ khóa"
                className="ml-1 text-neutral-400 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </form>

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
            <div className="pt-1">
              <InstallAppButton mobile />
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}
