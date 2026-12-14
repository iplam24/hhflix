import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { ChevronDown, Globe, LogIn, LogOut, Menu, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useMyList } from '../hooks/useMyList';
import { BrandLogo } from './BrandLogo';
import { InstallAppButton } from './InstallAppButton';
import { NavbarSearch } from './NavbarSearch';

export function Navbar() {
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const userMenuRef = useRef<HTMLDivElement>(null);
  const location = useLocation();
  const { user, loading: authLoading, openAuthModal, logout } = useAuth();
  const { myList, newEpisodeCount } = useMyList();
  const { lang, toggleLang, t } = useLanguage();

  useEffect(() => {
    let rafId = 0;
    const updateScrollState = () => {
      rafId = 0;
      setScrolled(window.scrollY > 36);
    };
    const onScroll = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(updateScrollState);
      }
    };
    updateScrollState();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  useEffect(() => {
    setMobileOpen(false);
    setUserMenuOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (!userMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [userMenuOpen]);

  const browseList =
    location.pathname === '/browse'
      ? new URLSearchParams(location.search).get('list') || ''
      : '';

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `px-2.5 py-1.5 text-sm transition-colors duration-200 ${
      isActive ? 'font-semibold text-white' : 'font-medium text-neutral-400 hover:text-white'
    }`;

  const browseItemClass = (active: boolean) =>
    `px-2.5 py-1.5 text-sm transition-colors duration-200 ${
      active ? 'font-semibold text-white' : 'font-medium text-neutral-400 hover:text-white'
    }`;

  return (
    <header
      className={`fixed top-0 left-0 right-0 z-40 border-b pt-[env(safe-area-inset-top)] transition-colors duration-300 ${
        scrolled
          ? 'border-white/[0.08] bg-[#090A0F]/92 backdrop-blur-xl'
          : 'border-transparent bg-gradient-to-b from-[#090A0F]/90 via-[#090A0F]/45 to-transparent'
      }`}
    >
      <div className="mx-auto flex h-16 max-w-[1600px] items-center justify-between px-4 sm:px-8 lg:px-12">
        <div className="flex items-center gap-6 lg:gap-8">
          <Link to="/" className="transition-opacity duration-200 hover:opacity-90">
            <BrandLogo size="md" />
          </Link>

          <nav className="hidden lg:flex items-center gap-1">
            <NavLink to="/" end className={navLinkClass}>
              {t.nav.home}
            </NavLink>
            <NavLink to="/latest" className={navLinkClass}>
              {t.nav.latest}
            </NavLink>
            <Link
              to="/browse?list=phim-bo"
              className={browseItemClass(browseList === 'phim-bo')}
            >
              {t.nav.series}
            </Link>
            <Link
              to="/browse?list=phim-le"
              className={browseItemClass(browseList === 'phim-le')}
            >
              {t.nav.movies}
            </Link>
            <Link
              to="/browse?list=hoat-hinh"
              className={browseItemClass(browseList === 'hoat-hinh')}
            >
              {t.nav.animation}
            </Link>
            <Link
              to="/browse"
              className={browseItemClass(location.pathname === '/browse' && !browseList)}
            >
              {t.nav.catalog}
            </Link>
            <NavLink to="/my-list" className={navLinkClass}>
              {t.nav.myList}
              {myList.length > 0 && (
                <span className="ml-1.5 rounded bg-white/10 px-1.5 py-0.5 text-[11px] font-medium text-neutral-300">
                  {myList.length}
                </span>
              )}
              {newEpisodeCount > 0 && (
                <span className="ml-1 rounded bg-emerald-500 px-1.5 py-0.5 text-[10px] font-extrabold text-black">
                  +{newEpisodeCount}
                </span>
              )}
            </NavLink>
            <NavLink to="/policy" className={navLinkClass}>
              {t.nav.policy}
            </NavLink>
          </nav>
        </div>

        <div className="flex items-center gap-2.5 sm:gap-3">
          <div className="hidden sm:block">
            <InstallAppButton />
          </div>

          <button
            type="button"
            onClick={toggleLang}
            aria-label={lang === 'vi' ? 'Switch to English' : 'Chuyển sang Tiếng Việt'}
            title={lang === 'vi' ? 'Switch to English' : 'Chuyển sang Tiếng Việt'}
            className="hidden sm:inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-xs font-semibold text-neutral-300 transition-colors hover:border-white/25 hover:text-white cursor-pointer"
          >
            <Globe className="h-3.5 w-3.5 text-neutral-400" />
            <span>{lang.toUpperCase()}</span>
          </button>

          <NavbarSearch />

          {!authLoading &&
            (user ? (
              <div ref={userMenuRef} className="relative hidden sm:block">
                <button
                  type="button"
                  onClick={() => setUserMenuOpen((v) => !v)}
                  className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-white/[0.06] px-2.5 py-1.5 text-xs font-semibold text-white transition hover:border-white/30 hover:bg-white/10 cursor-pointer"
                >
                  <span
                    className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-extrabold text-black"
                    style={{ backgroundColor: user.avatarColor }}
                  >
                    {user.displayName.charAt(0).toUpperCase()}
                  </span>
                  <span className="max-w-[110px] truncate">{user.displayName}</span>
                  <ChevronDown className="h-3.5 w-3.5 text-neutral-400" />
                </button>

                {userMenuOpen && (
                  <div className="absolute right-0 mt-2 w-52 rounded-xl border border-white/15 bg-[#11131A] p-2 shadow-2xl animate-fadeIn">
                    <div className="border-b border-white/10 px-2.5 py-2">
                      <p className="truncate text-xs font-bold text-white">{user.displayName}</p>
                      <p className="truncate text-[11px] text-neutral-400">@{user.username}</p>
                    </div>
                    <Link
                      to="/my-list?tab=stats"
                      onClick={() => setUserMenuOpen(false)}
                      className="mt-1 block rounded-lg px-2.5 py-2 text-xs font-medium text-neutral-200 hover:bg-white/10 hover:text-white"
                    >
                      {t.myList.tabStats}
                    </Link>
                    <button
                      type="button"
                      onClick={() => {
                        setUserMenuOpen(false);
                        void logout();
                      }}
                      className="mt-0.5 flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-red-300 hover:bg-red-500/15 cursor-pointer"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      <span>{t.auth.logoutBtn}</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => openAuthModal('login')}
                className="hidden sm:inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-bold text-black transition hover:bg-neutral-200 cursor-pointer"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>{t.auth.loginBtn}</span>
              </button>
            ))}

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label={t.nav.openMenu}
            className="flex h-9 w-9 items-center justify-center rounded-md text-neutral-200 hover:bg-white/10 lg:hidden cursor-pointer"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="border-t border-white/10 bg-[#090A0F]/98 px-4 py-4 lg:hidden animate-fadeIn">
          <nav className="flex flex-col gap-3">
            <Link to="/" className="py-1.5 text-sm font-medium text-neutral-200 hover:text-white">
              {t.nav.home}
            </Link>
            <Link
              to="/latest"
              className="py-1.5 text-sm font-medium text-neutral-200 hover:text-white"
            >
              {t.nav.latest}
            </Link>
            <Link
              to="/browse?list=phim-bo"
              className="py-1.5 text-sm font-medium text-neutral-200 hover:text-white"
            >
              {t.nav.series}
            </Link>
            <Link
              to="/browse?list=phim-le"
              className="py-1.5 text-sm font-medium text-neutral-200 hover:text-white"
            >
              {t.nav.movies}
            </Link>
            <Link
              to="/browse?list=hoat-hinh"
              className="py-1.5 text-sm font-medium text-neutral-200 hover:text-white"
            >
              {t.nav.animation}
            </Link>
            <Link
              to="/browse"
              className="py-1.5 text-sm font-medium text-neutral-200 hover:text-white"
            >
              {t.nav.catalog}
            </Link>
            <Link
              to="/my-list"
              className="inline-flex items-center gap-2 py-1.5 text-sm font-medium text-neutral-200 hover:text-white"
            >
              <span>
                {t.nav.myListFull} ({myList.length})
              </span>
              {newEpisodeCount > 0 && (
                <span className="rounded bg-emerald-500 px-1.5 py-0.5 text-[10px] font-extrabold text-black">
                  +{newEpisodeCount}
                </span>
              )}
            </Link>
            <Link
              to="/policy"
              className="py-1.5 text-sm font-medium text-neutral-200 hover:text-white"
            >
              {t.nav.policyFull}
            </Link>
            <div className="flex items-center gap-3 pt-1">
              <button
                type="button"
                onClick={toggleLang}
                className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-neutral-200 hover:bg-white/10 cursor-pointer"
              >
                <Globe className="h-3.5 w-3.5" />
                <span>{lang === 'vi' ? 'Tiếng Việt (VI)' : 'English (EN)'}</span>
              </button>
              <InstallAppButton mobile />
            </div>

            {!authLoading && (
              <div className="border-t border-white/10 pt-3">
                {user ? (
                  <div className="flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-extrabold text-black"
                        style={{ backgroundColor: user.avatarColor }}
                      >
                        {user.displayName.charAt(0).toUpperCase()}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-white">{user.displayName}</p>
                        <p className="truncate text-[11px] text-neutral-400">@{user.username}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setMobileOpen(false);
                        void logout();
                      }}
                      className="inline-flex shrink-0 items-center gap-1 rounded-md border border-red-400/30 bg-red-500/15 px-2.5 py-1 text-xs font-semibold text-red-200 cursor-pointer"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      <span>{t.auth.logoutBtn}</span>
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setMobileOpen(false);
                        openAuthModal('login');
                      }}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-white py-2 text-xs font-bold text-black cursor-pointer"
                    >
                      <LogIn className="h-3.5 w-3.5" />
                      <span>{t.auth.loginBtn}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMobileOpen(false);
                        openAuthModal('register');
                      }}
                      className="inline-flex items-center justify-center rounded-lg border border-white/20 bg-white/5 py-2 text-xs font-semibold text-white cursor-pointer"
                    >
                      <span>{t.auth.registerBtn}</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </nav>
        </div>
      )}
    </header>
  );
}
