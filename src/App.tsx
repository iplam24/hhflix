import { Component, lazy, Suspense, useEffect, type ComponentType, type ReactNode } from 'react';
import { BrowserRouter, Link, Route, Routes, useLocation } from 'react-router-dom';
import { AuthModal } from './components/AuthModal';
import { BrandLoader } from './components/BrandLoader';
import { DevToolsGuard } from './components/DevToolsGuard';
import { Footer } from './components/Footer';
import { MobileBottomNav } from './components/MobileBottomNav';
import { MovieDetailModal } from './components/MovieDetailModal';
import { Navbar } from './components/Navbar';
import { QuickPreviewCard } from './components/QuickPreviewCard';
import { AuthProvider } from './context/AuthContext';
import { HoverPreviewProvider } from './context/HoverPreviewContext';
import { LanguageProvider } from './context/LanguageContext';
import { LibraryProvider } from './context/LibraryContext';
import { ModalProvider } from './context/ModalContext';
import { SecurityProvider } from './context/SecurityContext';
import { HomePage } from './pages/HomePage';

const CHUNK_RELOAD_KEY = 'xphim_chunk_reload';

function triggerThrottledReload(): boolean {
  try {
    const last = Number(sessionStorage.getItem(CHUNK_RELOAD_KEY) || '0');
    const now = Date.now();
    if (!last || now - last > 15000) {
      sessionStorage.setItem(CHUNK_RELOAD_KEY, String(now));
      window.location.reload();
      return true;
    }
  } catch {
    // Ignore storage errors
  }
  return false;
}

function lazyWithRetry<T extends ComponentType<unknown>>(
  importer: () => Promise<{ default: T }>
) {
  return lazy(async () => {
    try {
      return await importer();
    } catch {
      await new Promise((r) => window.setTimeout(r, 300));
      try {
        return await importer();
      } catch (err) {
        if (triggerThrottledReload()) {
          return new Promise<{ default: T }>(() => {});
        }
        throw err;
      }
    }
  });
}

const BrowsePage = lazyWithRetry(() =>
  import('./pages/BrowsePage').then((m) => ({ default: m.BrowsePage }))
);
const LatestPage = lazyWithRetry(() =>
  import('./pages/LatestPage').then((m) => ({ default: m.LatestPage }))
);
const MovieDetailPage = lazyWithRetry(() =>
  import('./pages/MovieDetailPage').then((m) => ({ default: m.MovieDetailPage }))
);
const WatchPage = lazyWithRetry(() =>
  import('./pages/WatchPage').then((m) => ({ default: m.WatchPage }))
);
const SearchPage = lazyWithRetry(() =>
  import('./pages/SearchPage').then((m) => ({ default: m.SearchPage }))
);
const MyListPage = lazyWithRetry(() =>
  import('./pages/MyListPage').then((m) => ({ default: m.MyListPage }))
);
const PolicyPage = lazyWithRetry(() =>
  import('./pages/PolicyPage').then((m) => ({ default: m.PolicyPage }))
);
const NotFoundPage = lazyWithRetry(() =>
  import('./pages/NotFoundPage').then((m) => ({ default: m.NotFoundPage }))
);

interface RouteErrorBoundaryProps {
  resetKey: string;
  children: ReactNode;
}

interface RouteErrorBoundaryState {
  hasError: boolean;
}

class RouteErrorBoundary extends Component<
  RouteErrorBoundaryProps,
  RouteErrorBoundaryState
> {
  state: RouteErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): RouteErrorBoundaryState {
    return { hasError: true };
  }

  componentDidUpdate(prevProps: RouteErrorBoundaryProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false });
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="mx-auto flex min-h-[75vh] max-w-md flex-col items-center justify-center px-4 text-center">
          <h1 className="text-lg font-bold text-white">Không thể tải trang này</h1>
          <p className="mt-1.5 text-xs sm:text-sm text-neutral-400">
            Kết nối mạng tạm gián đoạn hoặc phiên bản trang vừa được cập nhật.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-lg bg-white px-4 py-2 text-sm font-bold text-black hover:bg-neutral-200 cursor-pointer"
            >
              Tải lại trang
            </button>
            <Link
              to="/"
              onClick={() => this.setState({ hasError: false })}
              className="rounded-lg border border-white/20 bg-white/10 px-4 py-2 text-sm font-semibold text-white hover:bg-white/20"
            >
              Về trang chủ
            </Link>
          </div>
        </main>
      );
    }

    return this.props.children;
  }
}

function RouteFallback() {
  return <BrandLoader variant="section" className="min-h-[75vh]" />;
}

function AnimatedRoutes() {
  const location = useLocation();

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);

  return (
    <div className="flex-1">
      <RouteErrorBoundary resetKey={location.pathname}>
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
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </Suspense>
      </RouteErrorBoundary>
    </div>
  );
}

export default function App() {
  useEffect(() => {
    const onPreloadError = (e: Event) => {
      e.preventDefault();
      triggerThrottledReload();
    };
    window.addEventListener('vite:preloadError', onPreloadError);
    return () => window.removeEventListener('vite:preloadError', onPreloadError);
  }, []);

  return (
    <SecurityProvider>
      <LanguageProvider>
        <AuthProvider>
          <LibraryProvider>
            <BrowserRouter>
              <ModalProvider>
                <HoverPreviewProvider>
                  <div className="flex min-h-screen flex-col bg-[#090A0F] text-white select-none">
                    <Navbar />
                    <AnimatedRoutes />
                    <Footer />
                    <MobileBottomNav />
                    <MovieDetailModal />
                    <QuickPreviewCard />
                    <AuthModal />
                    <DevToolsGuard />
                  </div>
                </HoverPreviewProvider>
              </ModalProvider>
            </BrowserRouter>
          </LibraryProvider>
        </AuthProvider>
      </LanguageProvider>
    </SecurityProvider>
  );
}
