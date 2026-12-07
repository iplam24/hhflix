import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import type { MovieItem } from '../types/movie';
import { useMovieModal } from './ModalContext';

export interface AnchorRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export interface HoverPreviewState {
  movie: MovieItem;
  anchorRect: AnchorRect;
}

interface HoverPreviewContextValue {
  preview: HoverPreviewState | null;
  isExiting: boolean;
  hasActiveHoverPreview: boolean;
  schedulePreview: (movie: MovieItem, element: HTMLElement) => void;
  cancelScheduledPreview: () => void;
  keepPreviewOpen: () => void;
  closePreview: (immediate?: boolean) => void;
}

const HOVER_INTENT_MS = 420;
const LEAVE_GRACE_MS = 110;
const EXIT_ANIMATION_MS = 180;

const HoverPreviewContext = createContext<HoverPreviewContextValue | null>(null);

function supportsHoverPointer() {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(hover: hover) and (pointer: fine)').matches;
}

export function HoverPreviewProvider({ children }: { children: React.ReactNode }) {
  const [preview, setPreview] = useState<HoverPreviewState | null>(null);
  const [isExiting, setIsExiting] = useState(false);
  const { activeMovie } = useMovieModal();
  const location = useLocation();

  const openTimerRef = useRef<number | null>(null);
  const leaveTimerRef = useRef<number | null>(null);
  const exitTimerRef = useRef<number | null>(null);
  const previewRef = useRef<HoverPreviewState | null>(null);
  previewRef.current = preview;

  const clearTimers = useCallback(() => {
    if (openTimerRef.current !== null) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (leaveTimerRef.current !== null) {
      window.clearTimeout(leaveTimerRef.current);
      leaveTimerRef.current = null;
    }
    if (exitTimerRef.current !== null) {
      window.clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }
  }, []);

  const closePreview = useCallback(
    (immediate = false) => {
      clearTimers();
      if (!previewRef.current) {
        setIsExiting(false);
        return;
      }
      if (immediate) {
        setIsExiting(false);
        setPreview(null);
        return;
      }
      setIsExiting(true);
      exitTimerRef.current = window.setTimeout(() => {
        exitTimerRef.current = null;
        setPreview(null);
        setIsExiting(false);
      }, EXIT_ANIMATION_MS);
    },
    [clearTimers]
  );

  const schedulePreview = useCallback(
    (movie: MovieItem, element: HTMLElement) => {
      if (!supportsHoverPointer() || activeMovie) return;

      if (openTimerRef.current !== null) {
        window.clearTimeout(openTimerRef.current);
      }
      if (leaveTimerRef.current !== null) {
        window.clearTimeout(leaveTimerRef.current);
        leaveTimerRef.current = null;
      }
      if (exitTimerRef.current !== null) {
        window.clearTimeout(exitTimerRef.current);
        exitTimerRef.current = null;
      }

      openTimerRef.current = window.setTimeout(() => {
        openTimerRef.current = null;
        if (!element.isConnected) return;
        const rect = element.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;

        setIsExiting(false);
        setPreview({
          movie,
          anchorRect: {
            top: rect.top,
            left: rect.left,
            width: rect.width,
            height: rect.height,
          },
        });
      }, HOVER_INTENT_MS);
    },
    [activeMovie]
  );

  const cancelScheduledPreview = useCallback(() => {
    if (openTimerRef.current !== null) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (!previewRef.current) return;

    if (leaveTimerRef.current !== null) {
      window.clearTimeout(leaveTimerRef.current);
    }
    leaveTimerRef.current = window.setTimeout(() => {
      leaveTimerRef.current = null;
      closePreview(false);
    }, LEAVE_GRACE_MS);
  }, [closePreview]);

  const keepPreviewOpen = useCallback(() => {
    if (leaveTimerRef.current !== null) {
      window.clearTimeout(leaveTimerRef.current);
      leaveTimerRef.current = null;
    }
    if (exitTimerRef.current !== null) {
      window.clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }
    setIsExiting(false);
  }, []);

  // Close immediately on route changes
  useEffect(() => {
    closePreview(true);
  }, [location.pathname, location.search, closePreview]);

  // Close immediately when MovieDetailModal opens
  useEffect(() => {
    if (activeMovie) {
      closePreview(true);
    }
  }, [activeMovie, closePreview]);

  // Close cleanly on window scroll, resize, or Escape
  useEffect(() => {
    const handleScrollOrResize = () => {
      if (openTimerRef.current !== null) {
        window.clearTimeout(openTimerRef.current);
        openTimerRef.current = null;
      }
      if (previewRef.current) {
        closePreview(true);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && previewRef.current) {
        closePreview(true);
      }
    };

    window.addEventListener('scroll', handleScrollOrResize, { passive: true });
    window.addEventListener('resize', handleScrollOrResize, { passive: true });
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('scroll', handleScrollOrResize);
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('keydown', handleKeyDown);
      clearTimers();
    };
  }, [clearTimers, closePreview]);

  const hasActiveHoverPreview = Boolean(preview && !isExiting);

  return (
    <HoverPreviewContext.Provider
      value={{
        preview,
        isExiting,
        hasActiveHoverPreview,
        schedulePreview,
        cancelScheduledPreview,
        keepPreviewOpen,
        closePreview,
      }}
    >
      {children}
    </HoverPreviewContext.Provider>
  );
}

export function useHoverPreview() {
  const ctx = useContext(HoverPreviewContext);
  if (!ctx) {
    throw new Error('useHoverPreview must be used within HoverPreviewProvider');
  }
  return ctx;
}
