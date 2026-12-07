import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { DevToolsGuard } from './components/DevToolsGuard';
import { Footer } from './components/Footer';
import { MovieDetailModal } from './components/MovieDetailModal';
import { Navbar } from './components/Navbar';
import { ModalProvider } from './context/ModalContext';
import { SecurityProvider } from './context/SecurityContext';
import { BrowsePage } from './pages/BrowsePage';
import { HomePage } from './pages/HomePage';
import { LatestPage } from './pages/LatestPage';
import { MovieDetailPage } from './pages/MovieDetailPage';
import { MyListPage } from './pages/MyListPage';
import { SearchPage } from './pages/SearchPage';
import { WatchPage } from './pages/WatchPage';

export default function App() {
  return (
    <SecurityProvider>
      <BrowserRouter>
        <ModalProvider>
          <div className="flex min-h-screen flex-col bg-[#141414] text-white select-none">
            <Navbar />
            <div className="flex-1">
              <Routes>
                <Route path="/" element={<HomePage />} />
                <Route path="/latest" element={<LatestPage />} />
                <Route path="/browse" element={<BrowsePage />} />
                <Route path="/movie/:slug" element={<MovieDetailPage />} />
                <Route path="/watch/:slug" element={<WatchPage />} />
                <Route path="/watch/:slug/:epSlug" element={<WatchPage />} />
                <Route path="/search" element={<SearchPage />} />
                <Route path="/my-list" element={<MyListPage />} />
              </Routes>
            </div>
            <Footer />
            <MovieDetailModal />
            <DevToolsGuard />
          </div>
        </ModalProvider>
      </BrowserRouter>
    </SecurityProvider>
  );
}
