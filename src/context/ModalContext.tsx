import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import type { MovieItem } from '../types/movie';

interface ModalContextValue {
  activeMovie: MovieItem | null;
  openMovieModal: (movie: MovieItem) => void;
  openMovieModalBySlug: (slug: string, seed?: Partial<MovieItem>) => void;
  closeMovieModal: () => void;
}

const ModalContext = createContext<ModalContextValue | null>(null);

export function ModalProvider({ children }: { children: ReactNode }) {
  const [activeMovie, setActiveMovie] = useState<MovieItem | null>(null);
  const location = useLocation();

  useEffect(() => {
    setActiveMovie(null);
  }, [location.pathname]);

  const openMovieModal = useCallback((movie: MovieItem) => {
    setActiveMovie(movie);
  }, []);

  const openMovieModalBySlug = useCallback((slug: string, seed?: Partial<MovieItem>) => {
    setActiveMovie({
      _id: seed?._id ?? slug,
      slug,
      name: seed?.name ?? 'Đang tải...',
      origin_name: seed?.origin_name ?? '',
      type: 'hoathinh',
      poster_url: seed?.poster_url ?? '',
      thumb_url: seed?.thumb_url ?? '',
      year: seed?.year,
      quality: seed?.quality,
      lang: seed?.lang,
      episode_current: seed?.episode_current,
    });
  }, []);

  const closeMovieModal = useCallback(() => {
    setActiveMovie(null);
  }, []);

  return (
    <ModalContext.Provider
      value={{ activeMovie, openMovieModal, openMovieModalBySlug, closeMovieModal }}
    >
      {children}
    </ModalContext.Provider>
  );
}

export function useMovieModal() {
  const ctx = useContext(ModalContext);
  if (!ctx) {
    throw new Error('useMovieModal must be used inside ModalProvider');
  }
  return ctx;
}
