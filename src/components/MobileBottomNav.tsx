import { Link, useLocation } from 'react-router-dom';
import { Bookmark, Compass, Flame, Home, Search } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useMyList } from '../hooks/useMyList';

export function MobileBottomNav() {
  const { pathname } = useLocation();
  const { t } = useLanguage();
  const { myList, newEpisodeCount } = useMyList();

  const tabs = [
    { to: '/', label: t.nav.bottomHome, icon: Home, active: pathname === '/' },
    { to: '/latest', label: t.nav.bottomLatest, icon: Flame, active: pathname === '/latest' },
    { to: '/browse', label: t.nav.bottomBrowse, icon: Compass, active: pathname === '/browse' },
    { to: '/search', label: t.nav.bottomSearch, icon: Search, active: pathname === '/search' },
    {
      to: '/my-list',
      label: t.nav.bottomLibrary,
      icon: Bookmark,
      active: pathname === '/my-list',
      badge: myList.length,
    },
  ];

  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed inset-x-0 bottom-0 z-[35] border-t border-white/10 bg-[#090A0F]/95 backdrop-blur-xl md:hidden pb-[env(safe-area-inset-bottom)]"
    >
      <div className="grid h-16 grid-cols-5">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          return (
            <Link
              key={tab.to}
              to={tab.to}
              aria-current={tab.active ? 'page' : undefined}
              className={`relative flex flex-col items-center justify-center gap-1 px-1 text-[10px] font-semibold transition-colors ${
                tab.active ? 'text-white' : 'text-neutral-400 hover:text-neutral-200'
              }`}
            >
              {tab.active && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 h-0.5 w-8 rounded-full bg-white"
                />
              )}
              <span className="relative">
                <Icon className="h-5 w-5" />
                {tab.to === '/my-list' && newEpisodeCount > 0 ? (
                  <span className="absolute -top-1.5 -right-2.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-emerald-500 px-1 text-[9px] font-extrabold text-black">
                    +{newEpisodeCount > 9 ? '9+' : newEpisodeCount}
                  </span>
                ) : tab.badge && tab.badge > 0 ? (
                  <span className="absolute -top-1.5 -right-2.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-white px-1 text-[9px] font-bold text-black">
                    {tab.badge > 99 ? '99+' : tab.badge}
                  </span>
                ) : null}
              </span>
              <span className="truncate max-w-full">{tab.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
