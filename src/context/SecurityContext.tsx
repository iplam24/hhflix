import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';

interface SecurityContextValue {
  isBlocked: boolean;
  notice: string | null;
  recheck: () => void;
}

const SecurityContext = createContext<SecurityContextValue>({
  isBlocked: false,
  notice: null,
  recheck: () => {},
});

const GUARD_DISABLED = import.meta.env.VITE_DISABLE_GUARD === 'true';
const DOCK_DELTA_THRESHOLD = 220;
const DEBUGGER_THRESHOLD_MS = 120;

// Pre-built once so we never recompile new Function() in a timer
let debuggerTrapFn: (() => void) | null = null;
try {
  // eslint-disable-next-line no-new-func
  debuggerTrapFn = new Function('debugger') as () => void;
} catch {
  debuggerTrapFn = null;
}

function checkDebuggerTrap(): boolean {
  if (!debuggerTrapFn) return false;
  if (typeof navigator !== 'undefined' && navigator.webdriver) return false;
  try {
    const start = performance.now();
    debuggerTrapFn();
    return performance.now() - start > DEBUGGER_THRESHOLD_MS;
  } catch {
    return false;
  }
}

function isTouchOrMobileDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches) ||
    (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0 && window.innerWidth <= 1024)
  );
}

function isVideoCurrentlyPlaying(): boolean {
  const videos = document.querySelectorAll('video');
  for (let i = 0; i < videos.length; i += 1) {
    if (!videos[i].paused && !videos[i].ended) return true;
  }
  return false;
}

export function SecurityProvider({ children }: { children: ReactNode }) {
  const [isBlocked, setIsBlocked] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const baselineRef = useRef<{
    outerW: number;
    outerH: number;
    diffW: number;
    diffH: number;
  } | null>(null);

  const showTempNotice = useCallback((msg: string) => {
    setNotice(msg);
  }, []);

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 2600);
    return () => window.clearTimeout(t);
  }, [notice]);

  const checkSuddenDock = useCallback((): boolean => {
    if (isTouchOrMobileDevice()) {
      return false;
    }
    if (typeof window === 'undefined' || window.outerWidth <= 0 || window.outerHeight <= 0) {
      return false;
    }
    const diffW = window.outerWidth - window.innerWidth;
    const diffH = window.outerHeight - window.innerHeight;
    const base = baselineRef.current;

    if (!base) {
      baselineRef.current = {
        outerW: window.outerWidth,
        outerH: window.outerHeight,
        diffW,
        diffH,
      };
      return false;
    }

    const sameWindow =
      Math.abs(window.outerWidth - base.outerW) < 40 &&
      Math.abs(window.outerHeight - base.outerH) < 40;

    if (
      sameWindow &&
      (diffW - base.diffW > DOCK_DELTA_THRESHOLD || diffH - base.diffH > DOCK_DELTA_THRESHOLD)
    ) {
      return true;
    }

    if (!sameWindow) {
      baselineRef.current = {
        outerW: window.outerWidth,
        outerH: window.outerHeight,
        diffW,
        diffH,
      };
    }

    return false;
  }, []);

  const runDetection = useCallback(
    (allowTrap = false) => {
      if (GUARD_DISABLED) {
        setIsBlocked(false);
        return false;
      }

      const detected = checkSuddenDock() || (allowTrap && checkDebuggerTrap());
      if (detected) {
        setIsBlocked(true);
        try {
          console.clear();
        } catch {
          // Ignore
        }
        document.querySelectorAll('video, audio').forEach((el) => {
          try {
            (el as HTMLMediaElement).pause();
          } catch {
            // Ignore
          }
        });
      } else {
        setIsBlocked(false);
      }
      return detected;
    },
    [checkSuddenDock]
  );

  useEffect(() => {
    if (GUARD_DISABLED) return;

    const onKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      const ctrlOrMeta = e.ctrlKey || e.metaKey;

      const isF12 = e.key === 'F12' || e.keyCode === 123;
      const isDevShortcut =
        (ctrlOrMeta && e.shiftKey && (key === 'i' || key === 'j' || key === 'c')) ||
        (e.metaKey && e.altKey && (key === 'i' || key === 'j' || key === 'c' || key === 'u')) ||
        (ctrlOrMeta && (key === 'u' || key === 's'));

      if (isF12 || isDevShortcut) {
        e.preventDefault();
        e.stopPropagation();
        showTempNotice('Tính năng kiểm tra mã nguồn và DevTools đã bị vô hiệu hóa.');
      }
    };

    const onContextMenu = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      showTempNotice('Chuột phải đã bị vô hiệu hóa trên trang này.');
    };

    const onDragStart = (e: DragEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.tagName === 'IMG') {
        e.preventDefault();
      }
    };

    const onResizeOrVisible = () => {
      if (document.visibilityState === 'visible') {
        runDetection(true);
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('contextmenu', onContextMenu, true);
    window.addEventListener('dragstart', onDragStart, true);
    window.addEventListener('resize', onResizeOrVisible);
    document.addEventListener('visibilitychange', onResizeOrVisible);

    // Initialize baseline without running main-thread traps during initial mount
    runDetection(false);

    // Only run lightweight trap every 6s when video is NOT actively playing
    const interval = window.setInterval(() => {
      if (!isVideoCurrentlyPlaying() && document.visibilityState === 'visible') {
        runDetection(true);
      }
    }, 6000);

    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('contextmenu', onContextMenu, true);
      window.removeEventListener('dragstart', onDragStart, true);
      window.removeEventListener('resize', onResizeOrVisible);
      document.removeEventListener('visibilitychange', onResizeOrVisible);
      window.clearInterval(interval);
    };
  }, [runDetection, showTempNotice]);

  return (
    <SecurityContext.Provider
      value={{ isBlocked, notice, recheck: () => runDetection(true) }}
    >
      {children}
    </SecurityContext.Provider>
  );
}

export function useSecurity() {
  return useContext(SecurityContext);
}
