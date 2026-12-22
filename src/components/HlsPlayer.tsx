import { useCallback, useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  AlertTriangle,
  ExternalLink,
  FastForward,
  Lightbulb,
  LightbulbOff,
  Lock,
  Maximize,
  Minimize,
  Moon,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  RotateCw,
  Settings,
  Share2,
  Sun,
  Unlock,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useSecurity } from '../context/SecurityContext';
import { formatTime } from '../utils/format';
import { BrandLoader } from './BrandLoader';

interface HlsPlayerProps {
  m3u8Url?: string;
  embedUrl?: string;
  serverLabel?: string;
  title: string;
  poster?: string;
  initialTime?: number;
  hasNextEpisode?: boolean;
  nextEpisodeName?: string;
  nextEpisodeM3u8Url?: string;
  nextEpisodeEmbedUrl?: string;
  lightsOut?: boolean;
  onToggleLightsOut?: () => void;
  onShareTimestamp?: (seconds: number) => void;
  onProgress?: (currentTime: number, duration: number) => void;
  onWatchTick?: (deltaSeconds: number) => void;
  onNextEpisode?: () => void;
}

interface QualityLevel {
  index: number;
  label: string;
}

type PictureMode = 'hd_plus' | 'cinema' | 'original';

const PICTURE_MODE_KEY = 'xphim_picture_mode';
const PICTURE_MODES: {
  id: PictureMode;
  shortLabel: string;
  filter: string;
}[] = [
  {
    id: 'original',
    shortLabel: 'Native',
    filter: 'none',
  },
  {
    id: 'hd_plus',
    shortLabel: 'HD+',
    filter: 'url(#xphim-sharpen) contrast(1.06) saturate(1.08)',
  },
  {
    id: 'cinema',
    shortLabel: 'Cinema',
    filter: 'url(#xphim-sharpen) contrast(1.1) saturate(1.15) brightness(0.98)',
  },
];

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 2];
type SleepMode = 'off' | '15' | '30' | '60' | 'end_of_episode';

export function HlsPlayer({
  m3u8Url,
  embedUrl,
  serverLabel,
  title,
  poster,
  initialTime = 0,
  hasNextEpisode = false,
  nextEpisodeName,
  nextEpisodeM3u8Url,
  nextEpisodeEmbedUrl,
  lightsOut = false,
  onToggleLightsOut,
  onShareTimestamp,
  onProgress,
  onWatchTick,
  onNextEpisode,
}: HlsPlayerProps) {
  const { isBlocked } = useSecurity();
  const { t } = useLanguage();
  const tRef = useRef(t);
  tRef.current = t;
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const fallbackTimerRef = useRef<number | null>(null);
  const retryTimerRef = useRef<number | null>(null);
  const lastProgressEmitRef = useRef(0);
  const initialSeekRef = useRef(initialTime);
  const hasAppliedInitialSeekRef = useRef(false);
  const onProgressRef = useRef(onProgress);
  onProgressRef.current = onProgress;
  const onWatchTickRef = useRef(onWatchTick);
  onWatchTickRef.current = onWatchTick;
  const longPressTimerRef = useRef<number | null>(null);
  const singleTapTimerRef = useRef<number | null>(null);
  const touchStartRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const isSpeedBoostingRef = useRef(false);
  const rateBeforeBoostRef = useRef(1);
  const lastTapRef = useRef<{ time: number; zone: 'left' | 'right' | 'center'; count: number } | null>(
    null
  );
  const suppressClickUntilRef = useRef(0);
  const orientationLockedRef = useRef(false);
  const preloadedNextRef = useRef('');
  const preloadAbortRef = useRef<AbortController | null>(null);
  const preconnectLinkRef = useRef<HTMLLinkElement | null>(null);
  const lockHintTimerRef = useRef<number | null>(null);
  const swipeGestureRef = useRef<{
    axis: 'none' | 'vertical' | 'horizontal';
    side: 'left' | 'right';
    startX: number;
    startY: number;
    startValue: number;
    allowed: boolean;
  } | null>(null);

  const lockLandscapeOrientation = useCallback(async () => {
    const isMobileLike =
      (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches) ||
      window.innerWidth <= 1024;
    if (!isMobileLike) return;
    const orientation = window.screen?.orientation as
      | (ScreenOrientation & { lock?: (mode: 'landscape') => Promise<void> })
      | undefined;
    if (!orientation || typeof orientation.lock !== 'function') return;
    try {
      await orientation.lock('landscape');
      orientationLockedRef.current = true;
    } catch {
      // Ignore browsers/OS that disallow programmatic orientation lock
    }
  }, []);

  const unlockOrientation = useCallback(() => {
    if (!orientationLockedRef.current) return;
    orientationLockedRef.current = false;
    try {
      window.screen?.orientation?.unlock?.();
    } catch {
      // Ignore unlock errors
    }
  }, []);

  const [mode, setMode] = useState<'hls' | 'embed'>(m3u8Url ? 'hls' : 'embed');
  const [playing, setPlaying] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [levels, setLevels] = useState<QualityLevel[]>([]);
  const [currentLevel, setCurrentLevel] = useState(-1);
  const [detectedRes, setDetectedRes] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [pictureMode, setPictureMode] = useState<PictureMode>(() => {
    try {
      const saved = window.localStorage.getItem(PICTURE_MODE_KEY);
      if (saved === 'hd_plus' || saved === 'cinema' || saved === 'original') {
        return saved;
      }
    } catch {
      // Ignore storage errors
    }
    return 'original';
  });
  const [controlsVisible, setControlsVisible] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [autoSwitching, setAutoSwitching] = useState(false);
  const [nextCountdown, setNextCountdown] = useState<number | null>(null);
  const [hudFeedback, setHudFeedback] = useState<{
    key: number;
    kind: 'play' | 'pause' | 'back' | 'forward';
    label?: string;
  } | null>(null);
  const [speedBoostActive, setSpeedBoostActive] = useState(false);
  const [touchSeekOverlay, setTouchSeekOverlay] = useState<{
    key: number;
    side: 'left' | 'right';
    label: string;
  } | null>(null);
  const [sleepMode, setSleepMode] = useState<SleepMode>('off');
  const [sleepRemainingSec, setSleepRemainingSec] = useState<number | null>(null);
  const [sleepNotice, setSleepNotice] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [isLocked, setIsLocked] = useState(false);
  const [lockHintVisible, setLockHintVisible] = useState(false);
  const [isPip, setIsPip] = useState(false);
  const [brightness, setBrightness] = useState(1);
  const [swipeHud, setSwipeHud] = useState<{ kind: 'brightness' | 'volume'; value: number } | null>(
    null
  );

  // Reset mode when source changes
  useEffect(() => {
    if (fallbackTimerRef.current) {
      window.clearTimeout(fallbackTimerRef.current);
      fallbackTimerRef.current = null;
    }
    setMode(m3u8Url ? 'hls' : 'embed');
    setErrorMsg(null);
    setAutoSwitching(false);
    setNextCountdown(null);
    setCurrentTime(0);
    setDuration(0);
    setLevels([]);
    setCurrentLevel(-1);
    setDetectedRes(null);
    setIsLocked(false);
    setLockHintVisible(false);
    setSwipeHud(null);
    initialSeekRef.current = initialTime;
    hasAppliedInitialSeekRef.current = false;
    preloadedNextRef.current = '';
    if (preloadAbortRef.current) {
      preloadAbortRef.current.abort();
      preloadAbortRef.current = null;
    }
    if (preconnectLinkRef.current) {
      preconnectLinkRef.current.remove();
      preconnectLinkRef.current = null;
    }
  }, [m3u8Url, embedUrl]);

  useEffect(() => {
    return () => {
      if (preloadAbortRef.current) {
        preloadAbortRef.current.abort();
        preloadAbortRef.current = null;
      }
      if (preconnectLinkRef.current) {
        preconnectLinkRef.current.remove();
        preconnectLinkRef.current = null;
      }
    };
  }, []);

  // Attach HLS.js or native HLS
  useEffect(() => {
    if (isBlocked || mode !== 'hls' || !m3u8Url) return;
    const video = videoRef.current;
    if (!video) return;

    let destroyed = false;
    setBuffering(true);
    setErrorMsg(null);
    setAutoSwitching(false);

    const triggerErrorFallback = (msg: string) => {
      setErrorMsg(msg);
      setBuffering(false);
      if (embedUrl) {
        setAutoSwitching(true);
        if (fallbackTimerRef.current) window.clearTimeout(fallbackTimerRef.current);
        fallbackTimerRef.current = window.setTimeout(() => {
          if (!destroyed) {
            setAutoSwitching(false);
            setErrorMsg(null);
            setMode('embed');
          }
        }, 2500);
      }
    };

    const isIos =
      typeof navigator !== 'undefined' &&
      (/iPad|iPhone|iPod/.test(navigator.userAgent) ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
    const preferNativeHls = isIos && Boolean(video.canPlayType('application/vnd.apple.mpegurl'));

    let cleanupNativeListeners: (() => void) | null = null;

    if (!preferNativeHls && Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        backBufferLength: 60,
        maxBufferLength: 30,
        maxMaxBufferLength: 60,
        maxBufferHole: 0.5,
        nudgeOffset: 0.2,
        nudgeMaxRetry: 10,
        fragLoadingTimeOut: 25000,
        fragLoadingMaxRetry: 6,
        fragLoadingRetryDelay: 1000,
        manifestLoadingTimeOut: 20000,
        manifestLoadingMaxRetry: 4,
        manifestLoadingRetryDelay: 1000,
        levelLoadingTimeOut: 20000,
        levelLoadingMaxRetry: 4,
        levelLoadingRetryDelay: 1000,
        abrEwmaDefaultEstimate: 5000000,
        capLevelToPlayerSize: false,
        startLevel: -1,
      });
      hlsRef.current = hls;
      hls.loadSource(m3u8Url);
      hls.attachMedia(video);

      let fatalNetworkRetries = 0;
      let fatalMediaRetries = 0;
      const networkBackoffs = [700, 1500, 2500];

      hls.on(Hls.Events.FRAG_LOADED, () => {
        if (destroyed) return;
        fatalNetworkRetries = 0;
        fatalMediaRetries = 0;
        setBuffering(false);
      });

      hls.on(Hls.Events.MANIFEST_PARSED, (_evt, data) => {
        if (destroyed) return;
        setBuffering(false);
        if (data.levels.length > 1) {
          let bestIdx = 0;
          let bestScore = -1;
          data.levels.forEach((lvl, idx) => {
            const score = (lvl.height || 0) * 10000000 + (lvl.bitrate || 0);
            if (score > bestScore) {
              bestScore = score;
              bestIdx = idx;
            }
          });
          hls.startLevel = bestIdx;
        }
        const mapped: QualityLevel[] = data.levels
          .map((lvl, idx) => {
            const h = lvl.height || 0;
            let label = `${tRef.current.player.levelPrefix} ${idx + 1}`;
            if (h >= 2000) label = '4K (2160p)';
            else if (h >= 1400) label = '2K (1440p)';
            else if (h >= 1000) label = '1080p';
            else if (h >= 680) label = '720p';
            else if (h > 0) label = `${h}p`;
            return { index: idx, label, height: h };
          })
          .sort((a, b) => b.height - a.height)
          .map(({ index, label }) => ({ index, label }));
        setLevels(mapped);
        video.play().catch(() => {
          // Autoplay may be blocked by browser policy until user clicks
        });
      });

      hls.on(Hls.Events.ERROR, (_evt, data) => {
        if (destroyed || !data.fatal) return;

        console.warn('[HlsPlayer] Fatal HLS error:', {
          type: data.type,
          details: data.details,
          code: data.response?.code,
        });

        if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
          if (fatalNetworkRetries < networkBackoffs.length) {
            const delayMs = networkBackoffs[fatalNetworkRetries];
            fatalNetworkRetries += 1;
            setBuffering(true);
            if (retryTimerRef.current) window.clearTimeout(retryTimerRef.current);
            retryTimerRef.current = window.setTimeout(() => {
              if (!destroyed && hlsRef.current) {
                hlsRef.current.startLoad();
              }
            }, delayMs);
            return;
          }
          triggerErrorFallback(
            embedUrl
              ? tRef.current.player.hlsInterruptedFallback
              : tRef.current.player.hlsInterruptedOther
          );
        } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
          fatalMediaRetries += 1;
          if (fatalMediaRetries === 1) {
            hls.recoverMediaError();
          } else if (fatalMediaRetries === 2) {
            hls.swapAudioCodec();
            hls.recoverMediaError();
          } else {
            triggerErrorFallback(
              embedUrl ? tRef.current.player.hlsErrorFallback : tRef.current.player.hlsError
            );
          }
        } else {
          triggerErrorFallback(
            embedUrl ? tRef.current.player.hlsErrorFallback : tRef.current.player.hlsError
          );
        }
      });
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      let nativeRetries = 0;
      const onMeta = () => {
        if (destroyed) return;
        setBuffering(false);
        video.play().catch(() => {});
      };
      const onNativeError = () => {
        if (destroyed) return;
        if (nativeRetries === 0) {
          nativeRetries += 1;
          setBuffering(true);
          if (retryTimerRef.current) window.clearTimeout(retryTimerRef.current);
          retryTimerRef.current = window.setTimeout(() => {
            if (!destroyed) {
              video.src = m3u8Url;
              video.load();
            }
          }, 800);
          return;
        }
        triggerErrorFallback(
          embedUrl ? tRef.current.player.hlsInterruptedFallback : tRef.current.player.hlsError
        );
      };

      video.addEventListener('loadedmetadata', onMeta);
      video.addEventListener('error', onNativeError);
      video.src = m3u8Url;
      cleanupNativeListeners = () => {
        video.removeEventListener('loadedmetadata', onMeta);
        video.removeEventListener('error', onNativeError);
      };
    } else {
      triggerErrorFallback(tRef.current.player.browserUnsupported);
    }

    return () => {
      destroyed = true;
      if (fallbackTimerRef.current) {
        window.clearTimeout(fallbackTimerRef.current);
        fallbackTimerRef.current = null;
      }
      if (retryTimerRef.current) {
        window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
      cleanupNativeListeners?.();
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
      video.removeAttribute('src');
      video.load();
    };
  }, [isBlocked, mode, m3u8Url, embedUrl, reloadNonce]);

  const scheduleHideControls = useCallback(() => {
    setControlsVisible(true);
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => {
      if (videoRef.current && !videoRef.current.paused && !settingsOpen) {
        setControlsVisible(false);
      }
    }, 2800);
  }, [settingsOpen]);

  useEffect(() => {
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
    };
    const video = videoRef.current as
      | (HTMLVideoElement & { webkitDisplayingFullscreen?: boolean })
      | null;

    const onFsChange = () => {
      const fsEl = document.fullscreenElement || doc.webkitFullscreenElement || null;
      const active = Boolean(fsEl);
      setIsFullscreen(active);
      if (active && fsEl === containerRef.current) {
        void lockLandscapeOrientation();
      } else if (!active) {
        unlockOrientation();
      }
    };

    const onWebkitBegin = () => {
      setIsFullscreen(true);
    };

    const onWebkitEnd = () => {
      setIsFullscreen(false);
      unlockOrientation();
    };

    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    video?.addEventListener('webkitbeginfullscreen', onWebkitBegin);
    video?.addEventListener('webkitendfullscreen', onWebkitEnd);

    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
      video?.removeEventListener('webkitbeginfullscreen', onWebkitBegin);
      video?.removeEventListener('webkitendfullscreen', onWebkitEnd);
      unlockOrientation();
    };
  }, [lockLandscapeOrientation, unlockOrientation, mode, m3u8Url]);

  const triggerHud = useCallback(
    (kind: 'play' | 'pause' | 'back' | 'forward', label?: string) => {
      setHudFeedback({ key: Date.now() + Math.random(), kind, label });
    },
    []
  );

  useEffect(() => {
    if (!hudFeedback) return;
    const timer = window.setTimeout(() => setHudFeedback(null), 620);
    return () => window.clearTimeout(timer);
  }, [hudFeedback]);

  useEffect(() => {
    if (!touchSeekOverlay) return;
    const timer = window.setTimeout(() => setTouchSeekOverlay(null), 700);
    return () => window.clearTimeout(timer);
  }, [touchSeekOverlay]);

  const flashLockHint = useCallback(() => {
    setLockHintVisible(true);
    if (lockHintTimerRef.current) window.clearTimeout(lockHintTimerRef.current);
    lockHintTimerRef.current = window.setTimeout(() => {
      setLockHintVisible(false);
    }, 2600);
  }, []);

  useEffect(() => {
    if (!swipeHud) return;
    const timer = window.setTimeout(() => setSwipeHud(null), 800);
    return () => window.clearTimeout(timer);
  }, [swipeHud]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const onEnter = () => setIsPip(true);
    const onLeave = () => setIsPip(false);
    video.addEventListener('enterpictureinpicture', onEnter);
    video.addEventListener('leavepictureinpicture', onLeave);
    return () => {
      video.removeEventListener('enterpictureinpicture', onEnter);
      video.removeEventListener('leavepictureinpicture', onLeave);
    };
  }, [mode, m3u8Url]);

  useEffect(() => {
    return () => {
      if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current);
      if (singleTapTimerRef.current) window.clearTimeout(singleTapTimerRef.current);
      if (lockHintTimerRef.current) window.clearTimeout(lockHintTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (sleepMode !== '15' && sleepMode !== '30' && sleepMode !== '60') return;
    const id = window.setInterval(() => {
      setSleepRemainingSec((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          if (videoRef.current && !videoRef.current.paused) {
            videoRef.current.pause();
          }
          setSleepMode('off');
          setSleepNotice(true);
          setControlsVisible(true);
          return null;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [sleepMode]);

  useEffect(() => {
    if (isBlocked) return;

    if (mode === 'hls') {
      if (!playing || buffering) return;
      const id = window.setInterval(() => {
        if (document.visibilityState === 'visible') {
          onWatchTickRef.current?.(5);
        }
      }, 5000);
      return () => window.clearInterval(id);
    }

    if (mode === 'embed' && embedUrl) {
      const id = window.setInterval(() => {
        if (document.visibilityState === 'visible') {
          onWatchTickRef.current?.(10);
        }
      }, 10000);
      return () => window.clearInterval(id);
    }
  }, [mode, playing, buffering, isBlocked, embedUrl]);

  const selectSleepMode = (next: SleepMode) => {
    setSleepMode(next);
    setSleepNotice(false);
    if (next === '15') setSleepRemainingSec(15 * 60);
    else if (next === '30') setSleepRemainingSec(30 * 60);
    else if (next === '60') setSleepRemainingSec(60 * 60);
    else setSleepRemainingSec(null);
  };

  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      video.play().catch(() => {});
      triggerHud('play');
    } else {
      video.pause();
      triggerHud('pause');
    }
    scheduleHideControls();
  }, [scheduleHideControls, triggerHud]);

  const seekBy = useCallback(
    (delta: number, customLabel?: string, showCenterHud = true) => {
      const video = videoRef.current;
      if (!video || !Number.isFinite(video.duration)) return;
      const nextTime = Math.min(video.duration, Math.max(0, video.currentTime + delta));
      video.currentTime = nextTime;
      setCurrentTime(nextTime);
      if (showCenterHud) {
        const fallbackLabel = delta < 0 ? `${delta}s` : `+${delta}s`;
        triggerHud(delta < 0 ? 'back' : 'forward', customLabel || fallbackLabel);
      }
      scheduleHideControls();
    },
    [scheduleHideControls, triggerHud]
  );

  const toggleMute = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
    setMuted(video.muted);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    const el = containerRef.current as
      | (HTMLDivElement & { webkitRequestFullscreen?: () => Promise<void> | void })
      | null;
    const video = videoRef.current as
      | (HTMLVideoElement & {
          webkitEnterFullscreen?: () => void;
          webkitExitFullscreen?: () => void;
          webkitDisplayingFullscreen?: boolean;
        })
      | null;
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };

    const fsEl = document.fullscreenElement || doc.webkitFullscreenElement || null;
    const videoFs = Boolean(video?.webkitDisplayingFullscreen);

    if (!fsEl && !videoFs) {
      if (!el) return;
      try {
        if (typeof el.requestFullscreen === 'function') {
          await el.requestFullscreen();
          await lockLandscapeOrientation();
          return;
        }
      } catch {
        // Fall through to webkit fullscreen fallbacks
      }
      try {
        if (typeof el.webkitRequestFullscreen === 'function') {
          await el.webkitRequestFullscreen();
          await lockLandscapeOrientation();
          return;
        }
      } catch {
        // Fall through to iOS video native fullscreen
      }
      if (video && typeof video.webkitEnterFullscreen === 'function') {
        try {
          video.webkitEnterFullscreen();
        } catch {
          // Ignore fullscreen rejection
        }
      }
    } else {
      unlockOrientation();
      try {
        if (document.fullscreenElement && typeof document.exitFullscreen === 'function') {
          await document.exitFullscreen();
          return;
        }
      } catch {
        // Fall through
      }
      try {
        if (doc.webkitFullscreenElement && typeof doc.webkitExitFullscreen === 'function') {
          await doc.webkitExitFullscreen();
          return;
        }
      } catch {
        // Fall through
      }
      if (video && videoFs && typeof video.webkitExitFullscreen === 'function') {
        try {
          video.webkitExitFullscreen();
        } catch {
          // Ignore exit rejection
        }
      }
    }
  }, [lockLandscapeOrientation, unlockOrientation]);

  // Keyboard shortcuts when in HLS mode
  useEffect(() => {
    if (mode !== 'hls') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (isLocked || e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }
      const key = e.key.toLowerCase();
      if (key === ' ' || key === 'k') {
        e.preventDefault();
        togglePlay();
      } else if (key === 'arrowleft' || key === 'j') {
        e.preventDefault();
        seekBy(-10);
      } else if (key === 'arrowright' || key === 'l') {
        e.preventDefault();
        seekBy(10);
      } else if (key === 'm') {
        e.preventDefault();
        toggleMute();
      } else if (key === 'f') {
        e.preventDefault();
        toggleFullscreen();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode, isLocked, togglePlay, seekBy, toggleMute, toggleFullscreen]);

  // Next episode countdown timer
  useEffect(() => {
    if (nextCountdown === null) return;
    if (nextCountdown <= 0) {
      setNextCountdown(null);
      onNextEpisode?.();
      return;
    }
    const timer = window.setTimeout(() => {
      setNextCountdown((prev) => (prev !== null ? prev - 1 : null));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [nextCountdown, onNextEpisode]);

  const handleQualityChange = (idx: number) => {
    setCurrentLevel(idx);
    if (hlsRef.current) {
      hlsRef.current.currentLevel = idx;
    }
    setSettingsOpen(false);
  };

  const handleSpeedChange = (rate: number) => {
    setPlaybackRate(rate);
    if (videoRef.current) {
      videoRef.current.playbackRate = rate;
    }
    setSettingsOpen(false);
  };

  const canPip =
    typeof document !== 'undefined' &&
    (Boolean(document.pictureInPictureEnabled) ||
      Boolean(
        (
          videoRef.current as
            | (HTMLVideoElement & { webkitSupportsPresentationMode?: (m: string) => boolean })
            | null
        )?.webkitSupportsPresentationMode?.('picture-in-picture')
      ));

  const handlePip = async () => {
    const video = videoRef.current as
      | (HTMLVideoElement & {
          webkitSupportsPresentationMode?: (m: string) => boolean;
          webkitPresentationMode?: string;
          webkitSetPresentationMode?: (m: 'inline' | 'picture-in-picture' | 'fullscreen') => void;
        })
      | null;
    if (!video) return;
    try {
      if (document.pictureInPictureEnabled) {
        if (document.pictureInPictureElement) {
          await document.exitPictureInPicture();
        } else {
          await video.requestPictureInPicture();
        }
        return;
      }
      if (
        typeof video.webkitSupportsPresentationMode === 'function' &&
        video.webkitSupportsPresentationMode('picture-in-picture') &&
        typeof video.webkitSetPresentationMode === 'function'
      ) {
        video.webkitSetPresentationMode(
          video.webkitPresentationMode === 'picture-in-picture' ? 'inline' : 'picture-in-picture'
        );
      }
    } catch {
      // Ignore PiP failure
    }
  };

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const bufferedPct = duration > 0 ? Math.min(100, (bufferedEnd / duration) * 100) : 0;

  const activeQualityLabel =
    currentLevel === -1
      ? detectedRes
        ? `Auto • ${detectedRes}`
        : 'Auto'
      : levels[currentLevel]?.label || detectedRes || 'HD';

  const activePictureConfig =
    PICTURE_MODES.find((m) => m.id === pictureMode) ?? PICTURE_MODES[0];

  const handlePictureModeChange = (next: PictureMode) => {
    setPictureMode(next);
    try {
      window.localStorage.setItem(PICTURE_MODE_KEY, next);
    } catch {
      // Ignore storage errors
    }
  };

  const cyclePictureMode = () => {
    const order: PictureMode[] = ['original', 'hd_plus', 'cinema'];
    const next = order[(order.indexOf(pictureMode) + 1) % order.length];
    handlePictureModeChange(next);
  };

  const activePictureLabel =
    pictureMode === 'hd_plus'
      ? t.player.modeHdPlus
      : pictureMode === 'cinema'
        ? t.player.modeCinema
        : t.player.modeOriginal;

  if (isBlocked) {
    return (
      <div className="flex aspect-video w-full items-center justify-center rounded-lg bg-[#090A0F] ring-1 ring-white/10">
        <p className="text-sm text-neutral-400">{t.player.devtoolsBlocked}</p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <svg width="0" height="0" className="absolute pointer-events-none" aria-hidden="true">
        <defs>
          <filter id="xphim-sharpen">
            <feConvolveMatrix
              order="3"
              preserveAlpha="true"
              kernelMatrix="0 -0.25 0 -0.25 2 -0.25 0 -0.25 0"
            />
          </filter>
        </defs>
      </svg>
      <div
        ref={containerRef}
        onMouseMove={scheduleHideControls}
        onMouseLeave={() => {
          if (playing && !settingsOpen) setControlsVisible(false);
        }}
        className="relative aspect-video w-full overflow-hidden rounded-lg bg-black ring-1 ring-white/10 shadow-[0_20px_60px_rgba(0,0,0,0.85)] touch-manipulation select-none"
      >
        {mode === 'embed' ? (
          embedUrl ? (
            <iframe
              src={embedUrl}
              title={title}
              allowFullScreen
              allow="autoplay; fullscreen; picture-in-picture; encrypted-media"
              className="h-full w-full border-0"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-sm text-neutral-400">
              {t.player.noEmbed}
            </div>
          )
        ) : (
          <>
            <video
              ref={videoRef}
              poster={poster}
              playsInline
              onClick={(e) => {
                if (Date.now() < suppressClickUntilRef.current) {
                  e.preventDefault();
                  return;
                }
                togglePlay();
              }}
              onDoubleClick={(e) => {
                if (Date.now() < suppressClickUntilRef.current) {
                  e.preventDefault();
                  return;
                }
                toggleFullscreen();
              }}
              onPointerDown={(e) => {
                if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
                if (isLocked) return;
                suppressClickUntilRef.current = Date.now() + 650;
                const rect = e.currentTarget.getBoundingClientRect();
                const ratio = (e.clientX - rect.left) / Math.max(1, rect.width);
                const side: 'left' | 'right' = ratio < 0.5 ? 'left' : 'right';
                const allowed = isFullscreen || ratio < 0.28 || ratio > 0.72;
                swipeGestureRef.current = {
                  axis: 'none',
                  side,
                  startX: e.clientX,
                  startY: e.clientY,
                  startValue: side === 'left' ? brightness : muted ? 0 : volume,
                  allowed,
                };
                touchStartRef.current = { x: e.clientX, y: e.clientY, time: Date.now() };
                if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current);
                longPressTimerRef.current = window.setTimeout(() => {
                  const v = videoRef.current;
                  if (v && !v.paused) {
                    isSpeedBoostingRef.current = true;
                    rateBeforeBoostRef.current = playbackRate;
                    v.playbackRate = 2;
                    setSpeedBoostActive(true);
                  }
                }, 380);
              }}
              onPointerMove={(e) => {
                if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
                const g = swipeGestureRef.current;
                if (g && g.allowed) {
                  const dx = e.clientX - g.startX;
                  const dy = e.clientY - g.startY;
                  if (g.axis === 'none' && Math.hypot(dx, dy) > 14) {
                    if (Math.abs(dy) > Math.abs(dx) * 1.2) {
                      g.axis = 'vertical';
                      if (longPressTimerRef.current) {
                        window.clearTimeout(longPressTimerRef.current);
                        longPressTimerRef.current = null;
                      }
                      touchStartRef.current = null;
                      try {
                        e.currentTarget.setPointerCapture(e.pointerId);
                      } catch {
                        // Ignore capture errors
                      }
                    } else {
                      g.axis = 'horizontal';
                    }
                  }
                  if (g.axis === 'vertical') {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const delta = (g.startY - e.clientY) / Math.max(130, rect.height * 0.72);
                    if (g.side === 'left') {
                      const nextB = Math.min(1, Math.max(0.3, g.startValue + delta));
                      setBrightness(nextB);
                      setSwipeHud({ kind: 'brightness', value: Math.round(nextB * 100) });
                    } else {
                      const nextV = Math.min(1, Math.max(0, g.startValue + delta));
                      if (videoRef.current) {
                        videoRef.current.volume = nextV;
                        videoRef.current.muted = nextV === 0;
                      }
                      setVolume(nextV);
                      setMuted(nextV === 0);
                      setSwipeHud({ kind: 'volume', value: Math.round(nextV * 100) });
                    }
                    return;
                  }
                }
                if (!touchStartRef.current) return;
                const dist = Math.hypot(
                  e.clientX - touchStartRef.current.x,
                  e.clientY - touchStartRef.current.y
                );
                if (dist > 24 && longPressTimerRef.current && !isSpeedBoostingRef.current) {
                  window.clearTimeout(longPressTimerRef.current);
                  longPressTimerRef.current = null;
                }
              }}
              onPointerUp={(e) => {
                if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
                if (swipeGestureRef.current?.axis === 'vertical') {
                  swipeGestureRef.current = null;
                  touchStartRef.current = null;
                  suppressClickUntilRef.current = Date.now() + 650;
                  try {
                    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                      e.currentTarget.releasePointerCapture(e.pointerId);
                    }
                  } catch {
                    // Ignore release errors
                  }
                  return;
                }
                swipeGestureRef.current = null;
                if (longPressTimerRef.current) {
                  window.clearTimeout(longPressTimerRef.current);
                  longPressTimerRef.current = null;
                }
                suppressClickUntilRef.current = Date.now() + 650;

                if (isSpeedBoostingRef.current) {
                  isSpeedBoostingRef.current = false;
                  if (videoRef.current) {
                    videoRef.current.playbackRate = rateBeforeBoostRef.current;
                  }
                  setSpeedBoostActive(false);
                  touchStartRef.current = null;
                  return;
                }

                const start = touchStartRef.current;
                touchStartRef.current = null;
                if (!start) return;
                const dist = Math.hypot(e.clientX - start.x, e.clientY - start.y);
                if (dist >= 24) return;

                const rect = e.currentTarget.getBoundingClientRect();
                const ratio = (e.clientX - rect.left) / Math.max(1, rect.width);
                const zone: 'left' | 'right' | 'center' =
                  ratio < 0.4 ? 'left' : ratio > 0.6 ? 'right' : 'center';
                const now = Date.now();
                const prevTap = lastTapRef.current;
                const tapWindow = prevTap && prevTap.count > 0 ? 650 : 400;

                if (
                  prevTap &&
                  now - prevTap.time < tapWindow &&
                  zone !== 'center' &&
                  prevTap.zone === zone
                ) {
                  if (singleTapTimerRef.current) {
                    window.clearTimeout(singleTapTimerRef.current);
                    singleTapTimerRef.current = null;
                  }
                  const nextCount = prevTap.count + 1;
                  lastTapRef.current = { time: now, zone, count: nextCount };
                  const delta = zone === 'left' ? -10 : 10;
                  const totalSec = nextCount * 10;
                  const label = zone === 'left' ? `-${totalSec}s` : `+${totalSec}s`;
                  seekBy(delta, label, false);
                  setTouchSeekOverlay({ key: now, side: zone, label });
                } else {
                  lastTapRef.current = { time: now, zone, count: 0 };
                  if (singleTapTimerRef.current) window.clearTimeout(singleTapTimerRef.current);
                  singleTapTimerRef.current = window.setTimeout(() => {
                    singleTapTimerRef.current = null;
                    const v = videoRef.current;
                    if (!v) return;
                    if (v.paused) {
                      v.play().catch(() => {});
                      triggerHud('play');
                      scheduleHideControls();
                    } else if (controlsVisible) {
                      setControlsVisible(false);
                    } else {
                      scheduleHideControls();
                    }
                  }, 280);
                }
              }}
              onPointerCancel={(e) => {
                if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
                suppressClickUntilRef.current = Date.now() + 650;
                swipeGestureRef.current = null;
                try {
                  if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  }
                } catch {
                  // Ignore release errors
                }
                if (longPressTimerRef.current) {
                  window.clearTimeout(longPressTimerRef.current);
                  longPressTimerRef.current = null;
                }
                if (isSpeedBoostingRef.current) {
                  isSpeedBoostingRef.current = false;
                  if (videoRef.current) {
                    videoRef.current.playbackRate = rateBeforeBoostRef.current;
                  }
                  setSpeedBoostActive(false);
                }
                touchStartRef.current = null;
              }}
              onLoadedMetadata={() => {
                const v = videoRef.current;
                if (!v) return;
                const h = v.videoHeight || 0;
                if (h >= 2000) setDetectedRes('4K');
                else if (h >= 1000) setDetectedRes('1080p');
                else if (h >= 680) setDetectedRes('720p');
                else if (h >= 450) setDetectedRes('480p');
                else if (h > 0) setDetectedRes(`${h}p`);
                if (Number.isFinite(v.duration)) setDuration(v.duration);
                if (
                  !hasAppliedInitialSeekRef.current &&
                  initialSeekRef.current > 0 &&
                  Number.isFinite(v.duration) &&
                  initialSeekRef.current < Math.max(1, v.duration - 2)
                ) {
                  hasAppliedInitialSeekRef.current = true;
                  v.currentTime = initialSeekRef.current;
                }
              }}
              onLoadedData={() => setBuffering(false)}
              onPlaying={() => {
                setBuffering(false);
                setPlaying(true);
              }}
              onPlay={() => {
                setPlaying(true);
                setNextCountdown(null);
                scheduleHideControls();
              }}
              onPause={() => {
                setPlaying(false);
                setControlsVisible(true);
                if (videoRef.current) {
                  onProgressRef.current?.(
                    videoRef.current.currentTime,
                    videoRef.current.duration || 0
                  );
                }
              }}
              onWaiting={() => setBuffering(true)}
              onCanPlay={() => setBuffering(false)}
              onTimeUpdate={() => {
                const v = videoRef.current;
                if (!v) return;
                setCurrentTime(v.currentTime);
                if (Number.isFinite(v.duration)) setDuration(v.duration);
                if (v.buffered.length > 0) {
                  setBufferedEnd(v.buffered.end(v.buffered.length - 1));
                }
                const now = Date.now();
                if (now - lastProgressEmitRef.current > 4500 && v.duration > 0) {
                  lastProgressEmitRef.current = now;
                  onProgressRef.current?.(v.currentTime, v.duration);
                }

                const nextKey = nextEpisodeM3u8Url || nextEpisodeEmbedUrl;
                if (
                  nextKey &&
                  preloadedNextRef.current !== nextKey &&
                  Number.isFinite(v.duration) &&
                  v.duration > 60 &&
                  (v.duration - v.currentTime <= 45 || v.currentTime / v.duration >= 0.85)
                ) {
                  preloadedNextRef.current = nextKey;
                  if (nextEpisodeM3u8Url) {
                    if (preloadAbortRef.current) preloadAbortRef.current.abort();
                    const controller = new AbortController();
                    preloadAbortRef.current = controller;
                    (async () => {
                      try {
                        const masterRes = await fetch(nextEpisodeM3u8Url, {
                          signal: controller.signal,
                        });
                        if (!masterRes.ok) return;
                        const masterTxt = await masterRes.text();
                        const lines = masterTxt
                          .split('\n')
                          .map((l) => l.trim())
                          .filter((l) => l && !l.startsWith('#'));
                        const firstEntry = lines[0];
                        if (!firstEntry) return;
                        const masterBase = new URL(nextEpisodeM3u8Url, window.location.origin);
                        const firstUrl = new URL(firstEntry, masterBase).toString();
                        const secondRes = await fetch(firstUrl, { signal: controller.signal });
                        if (!secondRes.ok) return;
                        if (firstUrl.includes('.m3u8')) {
                          const variantTxt = await secondRes.text();
                          const segs = variantTxt
                            .split('\n')
                            .map((l) => l.trim())
                            .filter((l) => l && !l.startsWith('#'));
                          if (segs[0]) {
                            const segUrl = new URL(segs[0], firstUrl).toString();
                            await fetch(segUrl, { signal: controller.signal });
                          }
                        }
                      } catch {
                        // Silently ignore preload errors or aborts
                      }
                    })();
                  } else if (nextEpisodeEmbedUrl) {
                    try {
                      const origin = new URL(nextEpisodeEmbedUrl, window.location.origin).origin;
                      if (
                        origin !== window.location.origin &&
                        !document.querySelector(`link[rel="preconnect"][href="${origin}"]`)
                      ) {
                        const link = document.createElement('link');
                        link.rel = 'preconnect';
                        link.href = origin;
                        document.head.appendChild(link);
                        preconnectLinkRef.current = link;
                      }
                    } catch {
                      // Ignore invalid embed URL
                    }
                  }
                }
              }}
              onEnded={() => {
                setPlaying(false);
                setControlsVisible(true);
                if (sleepMode === 'end_of_episode') {
                  setSleepMode('off');
                  setSleepRemainingSec(null);
                  setSleepNotice(true);
                  return;
                }
                if (hasNextEpisode && onNextEpisode) {
                  setNextCountdown(5);
                }
              }}
              style={{ filter: activePictureConfig.filter }}
              className={`h-full w-full cursor-pointer bg-black object-contain ${
                isFullscreen || isLocked ? 'touch-none' : 'touch-manipulation'
              }`}
            />

            {/* Brightness Dim Overlay (left vertical swipe) */}
            {brightness < 0.99 && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-10 bg-black"
                style={{ opacity: Number((1 - brightness).toFixed(2)) }}
              />
            )}

            {/* Vertical Swipe Brightness / Volume HUD */}
            {swipeHud && (
              <div className="pointer-events-none absolute top-1/2 left-1/2 z-25 -translate-x-1/2 -translate-y-1/2 rounded-xl border border-white/15 bg-black/80 px-4 py-3 text-white shadow-2xl backdrop-blur-md">
                <div className="flex items-center justify-center gap-2 text-xs font-bold">
                  {swipeHud.kind === 'brightness' ? (
                    <Sun className="h-4 w-4 text-amber-400" />
                  ) : swipeHud.value === 0 ? (
                    <VolumeX className="h-4 w-4 text-neutral-400" />
                  ) : (
                    <Volume2 className="h-4 w-4 text-sky-400" />
                  )}
                  <span>
                    {swipeHud.kind === 'brightness'
                      ? t.player.brightnessLabel
                      : t.player.volumeLabel}{' '}
                    {swipeHud.value}%
                  </span>
                </div>
                <div className="mt-2 h-1.5 w-24 overflow-hidden rounded-full bg-white/20">
                  <div
                    className={`h-full rounded-full ${
                      swipeHud.kind === 'brightness' ? 'bg-amber-400' : 'bg-sky-400'
                    }`}
                    style={{ width: `${swipeHud.value}%` }}
                  />
                </div>
              </div>
            )}

            {/* Touch Screen Lock Shield & Unlock Button */}
            {isLocked && (
              <div onClick={flashLockHint} className="absolute inset-0 z-30 touch-none">
                {lockHintVisible && (
                  <div className="absolute top-3 left-3 sm:top-5 sm:left-5 flex flex-wrap items-center gap-2 animate-fadeIn">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setIsLocked(false);
                        setLockHintVisible(false);
                        if (lockHintTimerRef.current) {
                          window.clearTimeout(lockHintTimerRef.current);
                          lockHintTimerRef.current = null;
                        }
                        scheduleHideControls();
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-black/85 px-3.5 py-1.5 text-xs font-bold text-white shadow-xl backdrop-blur-md hover:bg-white hover:text-black cursor-pointer"
                    >
                      <Unlock className="h-3.5 w-3.5" />
                      <span>{t.player.unlockControls}</span>
                    </button>
                    <span className="hidden sm:inline-block rounded-full bg-black/75 px-3 py-1 text-[11px] font-medium text-neutral-200 backdrop-blur-md">
                      {t.player.lockedHint}
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Buffering Spinner */}
            {buffering && !errorMsg && (
              <BrandLoader
                variant="container"
                size="sm"
                className="bg-black/35 backdrop-blur-[1px]"
              />
            )}

            {/* 2x Touch Long-Press Speed Boost Badge */}
            {speedBoostActive && (
              <div className="pointer-events-none absolute top-4 left-1/2 z-30 -translate-x-1/2 flex items-center gap-1.5 rounded-full border border-white/20 bg-black/80 px-3.5 py-1 text-xs font-bold text-white shadow-xl backdrop-blur-md animate-fadeIn">
                <FastForward className="h-3.5 w-3.5 text-sky-400 fill-current" />
                <span>{t.player.speedBoostBadge}</span>
              </div>
            )}

            {/* Touch Double-Tap Left/Right Seek Ripple */}
            {touchSeekOverlay && (
              <div
                key={touchSeekOverlay.key}
                className={`pointer-events-none absolute inset-y-0 z-20 flex w-[40%] items-center justify-center bg-white/15 backdrop-blur-[1px] animate-fadeIn ${
                  touchSeekOverlay.side === 'left'
                    ? 'left-0 rounded-r-[48%]'
                    : 'right-0 rounded-l-[48%]'
                }`}
              >
                <div className="flex flex-col items-center gap-1 text-white drop-shadow">
                  {touchSeekOverlay.side === 'left' ? (
                    <RotateCcw className="h-7 w-7" />
                  ) : (
                    <RotateCw className="h-7 w-7" />
                  )}
                  <span className="text-sm font-extrabold">{touchSeekOverlay.label}</span>
                </div>
              </div>
            )}

            {/* Sleep Timer Paused Notice */}
            {sleepNotice && (
              <div className="absolute top-3 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-full border border-white/15 bg-[#12151E]/95 px-3.5 py-1.5 text-xs font-medium text-neutral-100 shadow-xl backdrop-blur-md">
                <Moon className="h-3.5 w-3.5 text-sky-400 shrink-0" />
                <span>{t.player.sleepTriggered}</span>
                <button
                  type="button"
                  onClick={() => setSleepNotice(false)}
                  aria-label={t.modal.close}
                  className="ml-1 text-neutral-400 hover:text-white cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}


            {/* Animated center action feedback HUD */}
            {hudFeedback && (
              <div
                key={hudFeedback.key}
                className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center"
              >
                <div className="flex h-16 min-w-16 px-3 flex-col items-center justify-center rounded-full bg-black/70 text-white ring-1 ring-white/20 animate-rippleHud">
                  {hudFeedback.kind === 'play' && <Play className="h-7 w-7 fill-current ml-0.5" />}
                  {hudFeedback.kind === 'pause' && <Pause className="h-7 w-7 fill-current" />}
                  {hudFeedback.kind === 'back' && <RotateCcw className="h-6 w-6" />}
                  {hudFeedback.kind === 'forward' && <RotateCw className="h-6 w-6" />}
                  {hudFeedback.label && (
                    <span className="mt-0.5 text-[10px] font-bold leading-none">
                      {hudFeedback.label}
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* Center big play overlay when paused */}
            {!playing && !buffering && !errorMsg && nextCountdown === null && !isLocked && (
              <button
                type="button"
                onClick={togglePlay}
                aria-label={t.hero.playNow}
                className="absolute inset-0 m-auto flex h-16 w-16 items-center justify-center rounded-full bg-white text-black shadow-2xl transition-colors duration-200 hover:bg-neutral-200 cursor-pointer"
              >
                <Play className="h-8 w-8 fill-current ml-1" />
              </button>
            )}

            {/* Error Fallback Banner */}
            {errorMsg && (
              <div className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-3 bg-black/85 p-6 text-center">
                <AlertTriangle className="h-10 w-10 text-amber-400" />
                <p className="max-w-md text-sm text-neutral-200">{errorMsg}</p>
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (fallbackTimerRef.current) window.clearTimeout(fallbackTimerRef.current);
                      if (retryTimerRef.current) window.clearTimeout(retryTimerRef.current);
                      setAutoSwitching(false);
                      setErrorMsg(null);
                      setReloadNonce((n) => n + 1);
                    }}
                    className="inline-flex items-center gap-2 rounded-lg border border-white/25 bg-white/10 px-4 py-2 text-sm font-semibold text-white hover:bg-white/20 cursor-pointer"
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span>{t.player.retryHls}</span>
                  </button>

                  {embedUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        if (fallbackTimerRef.current) window.clearTimeout(fallbackTimerRef.current);
                        if (retryTimerRef.current) window.clearTimeout(retryTimerRef.current);
                        setAutoSwitching(false);
                        setErrorMsg(null);
                        setMode('embed');
                      }}
                      className="inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2 text-sm font-bold text-black hover:bg-neutral-200 cursor-pointer"
                    >
                      <ExternalLink className="h-4 w-4" />
                      <span>{autoSwitching ? t.player.switchNow : t.player.switchToEmbed}</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Next episode countdown overlay */}
            {nextCountdown !== null && hasNextEpisode && (
              <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
                <div className="w-full max-w-sm rounded-xl border border-white/15 bg-[#12151E] p-5 text-center shadow-2xl">
                  <p className="text-xs font-semibold uppercase tracking-wider text-neutral-400">
                    {t.player.nextEpInPrefix} {nextCountdown}s
                  </p>
                  <p className="mt-1 text-lg font-bold text-white">{nextEpisodeName}</p>
                  <div className="mt-4 flex items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setNextCountdown(null);
                        onNextEpisode?.();
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-sm font-bold text-black hover:bg-neutral-200 cursor-pointer"
                    >
                      <Play className="h-4 w-4 fill-current" />
                      <span>{t.player.playNow}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setNextCountdown(null)}
                      className="rounded-lg bg-white/15 px-4 py-2 text-sm font-semibold text-white hover:bg-white/25 cursor-pointer"
                    >
                      {t.player.cancel}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Player Control Bar */}
            <div
              className={`absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/95 via-black/70 to-transparent px-2.5 sm:px-5 pt-8 sm:pt-10 pb-2 sm:pb-3 transition-opacity duration-300 ${
                controlsVisible && !isLocked ? 'opacity-100' : 'opacity-0 pointer-events-none'
              }`}
            >
              {/* Seek timeline */}
              <div className="group/bar relative mb-1.5 sm:mb-3 flex h-4 items-center">
                <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-white/25 transition-all group-hover/bar:h-2">
                  <div
                    className="absolute inset-y-0 left-0 bg-white/35"
                    style={{ width: `${bufferedPct}%` }}
                  />
                  <div
                    className="absolute inset-y-0 left-0 bg-gradient-to-r from-emerald-400 to-sky-400"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
                <div
                  className="pointer-events-none absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white opacity-0 shadow ring-2 ring-sky-400/80 transition-opacity group-hover/bar:opacity-100"
                  style={{ left: `${progressPct}%` }}
                />
                <input
                  type="range"
                  min={0}
                  max={duration || 100}
                  step={0.5}
                  value={currentTime}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    setCurrentTime(next);
                    if (videoRef.current) videoRef.current.currentTime = next;
                  }}
                  aria-label={t.player.seekAria}
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                />
              </div>

              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0 flex items-center gap-1.5 sm:gap-3">
                  <button
                    type="button"
                    onClick={togglePlay}
                    title={playing ? t.player.pauseTitle : t.player.playTitle}
                    className="shrink-0 text-white hover:text-neutral-300 transition cursor-pointer"
                  >
                    {playing ? (
                      <Pause className="h-5 w-5 sm:h-6 sm:w-6 fill-current" />
                    ) : (
                      <Play className="h-5 w-5 sm:h-6 sm:w-6 fill-current" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => seekBy(-10)}
                    title={t.player.back10Title}
                    className="hidden sm:inline-flex shrink-0 text-neutral-200 hover:text-white transition cursor-pointer"
                  >
                    <RotateCcw className="h-5 w-5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => seekBy(10)}
                    title={t.player.forward10Title}
                    className="hidden sm:inline-flex shrink-0 text-neutral-200 hover:text-white transition cursor-pointer"
                  >
                    <RotateCw className="h-5 w-5" />
                  </button>


                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={toggleMute}
                      title={t.player.muteTitle}
                      className="shrink-0 text-neutral-200 hover:text-white transition cursor-pointer"
                    >
                      {muted || volume === 0 ? (
                        <VolumeX className="h-4 w-4 sm:h-5 sm:w-5" />
                      ) : (
                        <Volume2 className="h-4 w-4 sm:h-5 sm:w-5" />
                      )}
                    </button>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={muted ? 0 : volume}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setVolume(val);
                        setMuted(val === 0);
                        if (videoRef.current) {
                          videoRef.current.volume = val;
                          videoRef.current.muted = val === 0;
                        }
                      }}
                      aria-label={t.player.volumeAria}
                      className="hidden sm:block w-16 md:w-20 accent-white cursor-pointer"
                    />
                  </div>

                  <span className="whitespace-nowrap text-[11px] sm:text-xs font-medium tabular-nums text-neutral-300">
                    {formatTime(currentTime)} / {formatTime(duration)}
                  </span>
                </div>

                <div className="flex shrink-0 items-center gap-1 sm:gap-2">
                  <span className="hidden xl:inline-block max-w-[220px] truncate text-xs font-medium text-neutral-300">
                    {title}
                  </span>

                  <button
                    type="button"
                    onClick={cyclePictureMode}
                    title={`${t.player.pictureModePrefix} ${activePictureLabel} ${t.player.clickToSwitch}`}
                    className={`hidden sm:inline-flex rounded-md px-2 py-0.5 text-[11px] font-bold tracking-wide transition cursor-pointer ${
                      pictureMode === 'original'
                        ? 'bg-white/10 text-neutral-300 hover:bg-white/20'
                        : 'bg-white text-black hover:bg-neutral-200'
                    }`}
                  >
                    {pictureMode === 'original' ? t.player.modeOriginal : activePictureConfig.shortLabel}
                  </button>

                  {onShareTimestamp && (
                    <button
                      type="button"
                      onClick={() =>
                        onShareTimestamp(Math.floor(videoRef.current?.currentTime || currentTime))
                      }
                      title={t.player.shareTimestampTitle}
                      aria-label={t.player.shareTimestamp}
                      className="hidden sm:inline-flex items-center justify-center rounded p-1 text-neutral-200 hover:bg-white/15 hover:text-white cursor-pointer"
                    >
                      <Share2 className="h-4 w-4" />
                    </button>
                  )}

                  {onToggleLightsOut && (
                    <button
                      type="button"
                      onClick={onToggleLightsOut}
                      title={lightsOut ? t.player.lightsOn : t.player.lightsOut}
                      aria-label={lightsOut ? t.player.lightsOn : t.player.lightsOut}
                      className={`${
                        lightsOut ? 'inline-flex' : 'hidden sm:inline-flex'
                      } shrink-0 items-center justify-center rounded p-1 transition cursor-pointer ${
                        lightsOut
                          ? 'bg-amber-400/20 text-amber-300 hover:bg-amber-400/30'
                          : 'text-neutral-200 hover:bg-white/15 hover:text-white'
                      }`}
                    >
                      {lightsOut ? (
                        <LightbulbOff className="h-4 w-4" />
                      ) : (
                        <Lightbulb className="h-4 w-4" />
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setSettingsOpen((v) => !v)}
                    title={t.player.sleepTimer}
                    aria-label={t.player.sleepTimer}
                    className={`${
                      sleepMode !== 'off' ? 'inline-flex' : 'hidden sm:inline-flex'
                    } shrink-0 items-center gap-1 rounded px-1.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                      sleepMode !== 'off'
                        ? 'bg-sky-400/20 text-sky-300 hover:bg-sky-400/30'
                        : 'text-neutral-300 hover:bg-white/15 hover:text-white'
                    }`}
                  >
                    <Moon className="h-3.5 w-3.5" />
                    {sleepMode !== 'off' && (
                      <span>
                        {sleepMode === 'end_of_episode'
                          ? 'EP'
                          : sleepRemainingSec !== null
                            ? formatTime(sleepRemainingSec)
                            : ''}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsLocked(true);
                      setSettingsOpen(false);
                      setControlsVisible(false);
                      flashLockHint();
                    }}
                    title={t.player.lockControls}
                    aria-label={t.player.lockControls}
                    className="inline-flex shrink-0 items-center justify-center rounded p-1 text-neutral-200 hover:bg-white/15 hover:text-white cursor-pointer"
                  >
                    <Lock className="h-4 w-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setSettingsOpen((v) => !v)}
                    title={t.player.settingsTitle}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded p-1 sm:px-2 sm:py-1 text-xs font-semibold text-neutral-200 hover:bg-white/15 cursor-pointer"
                  >
                    <Settings className="h-4 w-4" />
                    <span className="hidden sm:inline">
                      {detectedRes || activeQualityLabel}
                      {playbackRate !== 1 ? ` • ${playbackRate}x` : ''}
                    </span>
                  </button>

                  {canPip && (
                    <button
                      type="button"
                      onClick={handlePip}
                      title={t.player.pipTitle}
                      aria-label={t.player.pipTitle}
                      className={`inline-flex shrink-0 items-center justify-center rounded p-1 transition cursor-pointer ${
                        isPip
                          ? 'bg-sky-400/20 text-sky-300 hover:bg-sky-400/30'
                          : 'text-neutral-200 hover:bg-white/15 hover:text-white'
                      }`}
                    >
                      <PictureInPicture2 className="h-4 w-4 sm:h-5 sm:w-5" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={toggleFullscreen}
                    title={t.player.fullscreenTitle}
                    className="inline-flex shrink-0 p-1 text-neutral-200 hover:text-white cursor-pointer"
                  >
                    {isFullscreen ? (
                      <Minimize className="h-5 w-5" />
                    ) : (
                      <Maximize className="h-5 w-5" />
                    )}
                  </button>
                </div>
              </div>
            </div>

            {settingsOpen && !isLocked && (
              <div className="absolute right-2 sm:right-4 bottom-12 sm:bottom-14 z-40 max-h-[calc(100%-3.5rem)] w-60 sm:w-64 overflow-y-auto overscroll-contain rounded-xl border border-white/15 bg-[#12151E]/96 p-3 sm:p-3.5 shadow-2xl backdrop-blur-xl">
                      <div className="mb-3">
                        <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                          {t.player.resolution}
                        </p>
                        {levels.length > 1 ? (
                          <div className="flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleQualityChange(-1)}
                              className={`rounded px-2 py-1 text-xs font-semibold cursor-pointer ${
                                currentLevel === -1
                                  ? 'bg-white text-black font-bold'
                                  : 'bg-white/10 text-neutral-300 hover:bg-white/20'
                              }`}
                            >
                              {t.player.auto}
                            </button>
                            {levels.map((lvl) => (
                              <button
                                key={lvl.index}
                                type="button"
                                onClick={() => handleQualityChange(lvl.index)}
                                className={`rounded px-2 py-1 text-xs font-semibold cursor-pointer ${
                                  currentLevel === lvl.index
                                    ? 'bg-white text-black font-bold'
                                    : 'bg-white/10 text-neutral-300 hover:bg-white/20'
                                }`}
                              >
                                {lvl.label}
                              </button>
                            ))}
                          </div>
                        ) : (
                          <div className="space-y-1">
                            <span className="inline-block rounded bg-white px-2.5 py-1 text-xs font-bold text-black">
                              {detectedRes
                                ? `${detectedRes} ${t.player.fixedSourceSuffix}`
                                : t.player.fixedSourceFallback}
                            </span>
                            <p className="text-[11px] text-neutral-400">{t.player.fixedSourceNote}</p>
                          </div>
                        )}
                      </div>

                      <div className="mb-3">
                        <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                          {t.player.pictureQuality}
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {PICTURE_MODES.map((pm) => {
                            const label =
                              pm.id === 'hd_plus'
                                ? t.player.modeHdPlus
                                : pm.id === 'cinema'
                                  ? t.player.modeCinema
                                  : t.player.modeOriginal;
                            return (
                              <button
                                key={pm.id}
                                type="button"
                                onClick={() => handlePictureModeChange(pm.id)}
                                className={`rounded px-2 py-1 text-xs font-semibold cursor-pointer ${
                                  pictureMode === pm.id
                                    ? 'bg-white text-black font-bold'
                                    : 'bg-white/10 text-neutral-300 hover:bg-white/20'
                                }`}
                              >
                                {label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="mb-3">
                        <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                          {t.player.playbackSpeed}
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {SPEED_OPTIONS.map((rate) => (
                            <button
                              key={rate}
                              type="button"
                              onClick={() => handleSpeedChange(rate)}
                              className={`rounded px-2 py-1 text-xs font-semibold cursor-pointer ${
                                playbackRate === rate
                                  ? 'bg-white text-black font-bold'
                                  : 'bg-white/10 text-neutral-300 hover:bg-white/20'
                              }`}
                            >
                              {rate}x
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                          {t.player.sleepTimer}
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {(
                            [
                              { id: 'off', label: t.player.sleepOff },
                              { id: '15', label: t.player.sleep15 },
                              { id: '30', label: t.player.sleep30 },
                              { id: '60', label: t.player.sleep60 },
                              { id: 'end_of_episode', label: t.player.sleepEndOfEp },
                            ] as const
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => {
                                selectSleepMode(opt.id);
                                setSettingsOpen(false);
                              }}
                              className={`rounded px-2 py-1 text-xs font-semibold cursor-pointer ${
                                sleepMode === opt.id
                                  ? 'bg-white text-black font-bold'
                                  : 'bg-white/10 text-neutral-300 hover:bg-white/20'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
          </>
        )}
      </div>

      {/* Mode switcher bar under player */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-400">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 min-w-0">
          {(() => {
            const isVip4kEmbed = /\b4k\b|vip pro/i.test(serverLabel || '');
            const cleanLabel = (serverLabel || '')
              .replace(/\(embed\)/gi, '')
              .replace(/\(không\s*qc\s*•?\s*hls\)/gi, '')
              .replace(/\(hls\)/gi, '')
              .replace(/hhpanda/gi, 'VIP')
              .replace(/\s+/g, ' ')
              .trim();
            return (
              <>
                <span className="truncate">
                  {t.player.playerLabel}{' '}
                  <strong className="text-neutral-200">
                    {mode === 'hls'
                      ? `${t.player.hlsLive}${detectedRes ? ` (${detectedRes})` : ''}`
                      : isVip4kEmbed
                        ? cleanLabel || t.player.vsmovPlayerLabel
                        : t.player.embedBackup}
                  </strong>
                </span>
                {mode === 'embed' && (
                  <span className="text-[11px] text-neutral-500">
                    {isVip4kEmbed ? t.player.vsmovEmbedNote : t.player.embedNote}
                  </span>
                )}
              </>
            );
          })()}
        </div>

        {m3u8Url && embedUrl && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMode('hls')}
              className={`rounded-lg px-3 py-1 font-semibold transition cursor-pointer ${
                mode === 'hls'
                  ? 'bg-white text-black font-bold'
                  : 'bg-white/10 text-neutral-300 hover:bg-white/20'
              }`}
            >
              {t.player.hlsBtn}
            </button>
            <button
              type="button"
              onClick={() => setMode('embed')}
              className={`rounded-lg px-3 py-1 font-semibold transition cursor-pointer ${
                mode === 'embed'
                  ? 'bg-white text-black font-bold'
                  : 'bg-white/10 text-neutral-300 hover:bg-white/20'
              }`}
            >
              {t.player.embedBtn}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
