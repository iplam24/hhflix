import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';
import { DevToolsGuard } from './components/DevToolsGuard';
import { Footer } from './components/Footer';
import { MovieDetailModal } from './components/MovieDetailModal';
import { Navbar } from './components/Navbar';
import { QuickPreviewCard } from './components/QuickPreviewCard';
import { HoverPreviewProvider } from './context/HoverPreviewContext';
import { LanguageProvider } from './context/LanguageContext';
import { LibraryProvider } from './context/LibraryContext';
import { ModalProvider } from './context/ModalContext';
import { SecurityProvider } from './context/SecurityContext';
import { HomePage } from './pages/HomePage';

const BrowsePage = lazy(() =>
  import('./pages/BrowsePage').then((m) => ({ default: m.BrowsePage }))
);
const LatestPage = lazy(() =>
  import('./pages/LatestPage').then((m) => ({ default: m.LatestPage }))
);
const MovieDetailPage = lazy(() =>
  import('./pages/MovieDetailPage').then((m) => ({ default: m.MovieDetailPage }))
);
const WatchPage = lazy(() =>
  import('./pages/WatchPage').then((m) => ({ default: m.WatchPage }))
);
const SearchPage = lazy(() =>
  import('./pages/SearchPage').then((m) => ({ default: m.SearchPage }))
);
const MyListPage = lazy(() =>
  import('./pages/MyListPage').then((m) => ({ default: m.MyListPage }))
);
const PolicyPage = lazy(() =>
  import('./pages/PolicyPage').then((m) => ({ default: m.PolicyPage }))
);

function RouteFallback() {
  return (
    <div className="flex min-h-[75vh] items-center justify-center">
      <div className="h-9 w-9 animate-spin rounded-full border-3 border-white/15 border-t-white" />
    </div>
  );
}

function AnimatedRoutes() {
  const location = useLocation();

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);

  return (
    <div key={location.pathname} className="flex-1 animate-fadeIn">
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/latest" element={<LatestPage />} />
          <Route path="/browse" element={<BrowsePage />} />
          <Route path="/movie/:slug" element={<MovieDetailPage />} />
          <Route path="/watch/:slug" element={<WatchPage />} />
          <Route path="/watch/:slug/:epSlug" element={<WatchPage />} />
          <Route path="/search" element={<SearchPage />} />
          <Route path="/my-list" element={<MyListPage />} />
          <Route path="/policy" element={<PolicyPage />} />
          <Route path="/chinh-sach" element={<PolicyPage />} />
          <Route path="/disclaimer" element={<PolicyPage />} />
        </Routes>
      </Suspense>
    </div>
  );
}

export default function App() {
  return (
    <SecurityProvider>
      <LanguageProvider>
        <LibraryProvider>
          <BrowserRouter>
            <ModalProvider>
              <HoverPreviewProvider>
                <div className="flex min-h-screen flex-col bg-[#090A0F] text-white select-none">
                  <Navbar />
                  <AnimatedRoutes />
                  <Footer />
                  <MovieDetailModal />
                  <QuickPreviewCard />
                  <DevToolsGuard />
                </div>
              </HoverPreviewProvider>
            </ModalProvider>
          </BrowserRouter>
        </LibraryProvider>
      </LanguageProvider>
    </SecurityProvider>
  );
}
