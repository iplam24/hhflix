import { useCallback, useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  AlertTriangle,
  ExternalLink,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  RotateCw,
  Settings,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useSecurity } from '../context/SecurityContext';
import { formatTime } from '../utils/format';

interface HlsPlayerProps {
  m3u8Url?: string;
  embedUrl?: string;
  title: string;
  poster?: string;
  initialTime?: number;
  hasNextEpisode?: boolean;
  nextEpisodeName?: string;
  onProgress?: (currentTime: number, duration: number) => void;
  onNextEpisode?: () => void;
}

interface QualityLevel {
  index: number;
  label: string;
}

type PictureMode = 'hd_plus' | 'cinema' | 'original';

const PICTURE_MODE_KEY = 'vxphim_picture_mode';
const PICTURE_MODES: {
  id: PictureMode;
  label: string;
  shortLabel: string;
  filter: string;
}[] = [
  {
    id: 'hd_plus',
    label: 'Siêu nét HD+',
    shortLabel: 'HD+',
    filter: 'url(#vxphim-sharpen) contrast(1.06) saturate(1.08)',
  },
  {
    id: 'cinema',
    label: 'Điện ảnh',
    shortLabel: 'Cinema',
    filter: 'url(#vxphim-sharpen) contrast(1.1) saturate(1.15) brightness(0.98)',
  },
  {
    id: 'original',
    label: 'Gốc',
    shortLabel: 'Gốc',
    filter: 'none',
  },
];

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 2];

export function HlsPlayer({
  m3u8Url,
  embedUrl,
  title,
  poster,
  initialTime = 0,
  hasNextEpisode = false,
  nextEpisodeName,
  onProgress,
  onNextEpisode,
}: HlsPlayerProps) {
  const { isBlocked } = useSecurity();
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const fallbackTimerRef = useRef<number | null>(null);
  const lastProgressEmitRef = useRef(0);
  const initialSeekRef = useRef(initialTime);
  const hasAppliedInitialSeekRef = useRef(false);
  const onProgressRef = useRef(onProgress);
  onProgressRef.current = onProgress;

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
    return 'hd_plus';
  });
  const [controlsVisible, setControlsVisible] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [autoSwitching, setAutoSwitching] = useState(false);
  const [nextCountdown, setNextCountdown] = useState<number | null>(null);
  const [hudFeedback, setHudFeedback] = useState<{
    key: number;
    kind: 'play' | 'pause' | 'back' | 'forward';
  } | null>(null);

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
    initialSeekRef.current = initialTime;
    hasAppliedInitialSeekRef.current = false;
  }, [m3u8Url, embedUrl]);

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
        }, 1200);
      }
    };

    if (Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        backBufferLength: 90,
        maxBufferLength: 30,
        fragLoadingTimeOut: 20000,
        manifestLoadingTimeOut: 15000,
        abrEwmaDefaultEstimate: 6000000,
        abrBandWidthFactor: 0.95,
        abrBandWidthUpFactor: 0.85,
        capLevelToPlayerSize: false,
        startLevel: -1,
      });
      hlsRef.current = hls;
      hls.loadSource(m3u8Url);
      hls.attachMedia(video);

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
        const mapped: QualityLevel[] = data.levels.map((lvl, idx) => ({
          index: idx,
          label: lvl.height ? `${lvl.height}p` : `Mức ${idx + 1}`,
        }));
        setLevels(mapped);
        video.play().catch(() => {
          // Autoplay may be blocked by browser policy until user clicks
        });
      });

      let networkErrCount = 0;

      hls.on(Hls.Events.ERROR, (_evt, data) => {
        if (destroyed) return;
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR && !data.fatal) {
          networkErrCount += 1;
          if (networkErrCount >= 3 && embedUrl) {
            hls.stopLoad();
            triggerErrorFallback(
              'Luồng HLS nguồn này tạm gián đoạn — đang tự chuyển sang Embed Player...'
            );
            return;
          }
        }
        if (data.fatal) {
          if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
            triggerErrorFallback(
              embedUrl
                ? 'Luồng HLS nguồn này tạm gián đoạn — đang tự chuyển sang Embed Player...'
                : 'Không thể tải luồng HLS. Vui lòng thử server khác.'
            );
          } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
            hls.recoverMediaError();
          } else {
            triggerErrorFallback(
              embedUrl
                ? 'Trình phát HLS gặp sự cố — đang tự chuyển sang Embed Player...'
                : 'Trình phát HLS gặp sự cố.'
            );
          }
        }
      });
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = m3u8Url;
      const onMeta = () => {
        setBuffering(false);
        video.play().catch(() => {});
      };
      video.addEventListener('loadedmetadata', onMeta, { once: true });
    } else {
      triggerErrorFallback('Trình duyệt không hỗ trợ HLS.');
    }

    return () => {
      destroyed = true;
      if (fallbackTimerRef.current) {
        window.clearTimeout(fallbackTimerRef.current);
        fallbackTimerRef.current = null;
      }
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
      video.removeAttribute('src');
      video.load();
    };
  }, [isBlocked, mode, m3u8Url, embedUrl]);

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
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const triggerHud = useCallback((kind: 'play' | 'pause' | 'back' | 'forward') => {
    setHudFeedback({ key: Date.now() + Math.random(), kind });
  }, []);

  useEffect(() => {
    if (!hudFeedback) return;
    const t = window.setTimeout(() => setHudFeedback(null), 620);
    return () => window.clearTimeout(t);
  }, [hudFeedback]);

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
    (delta: number) => {
      const video = videoRef.current;
      if (!video || !Number.isFinite(video.duration)) return;
      video.currentTime = Math.min(video.duration, Math.max(0, video.currentTime + delta));
      triggerHud(delta < 0 ? 'back' : 'forward');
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

  const toggleFullscreen = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      el.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  }, []);

  // Keyboard shortcuts when in HLS mode
  useEffect(() => {
    if (mode !== 'hls') return;
    const onKeyDown = (e: KeyboardEvent) => {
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
  }, [mode, togglePlay, seekBy, toggleMute, toggleFullscreen]);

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

  const handlePip = async () => {
    const video = videoRef.current;
    if (!video || !document.pictureInPictureEnabled) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else {
        await video.requestPictureInPicture();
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
    const order: PictureMode[] = ['hd_plus', 'cinema', 'original'];
    const next = order[(order.indexOf(pictureMode) + 1) % order.length];
    handlePictureModeChange(next);
  };

  if (isBlocked) {
    return (
      <div className="flex aspect-video w-full items-center justify-center rounded-lg bg-black ring-1 ring-white/10">
        <p className="text-sm text-neutral-400">Trình phát tạm khóa khi DevTools đang mở.</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <svg width="0" height="0" className="absolute pointer-events-none" aria-hidden="true">
        <defs>
          <filter id="vxphim-sharpen">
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
        className="relative aspect-video w-full overflow-hidden rounded-lg bg-black ring-1 ring-white/10 shadow-[0_20px_60px_rgba(0,0,0,0.85)]"
      >
        {mode === 'embed' ? (
          embedUrl ? (
            <iframe
              src={embedUrl}
              title={title}
              allowFullScreen
              allow="autoplay; fullscreen; picture-in-picture"
              className="h-full w-full border-0"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-sm text-neutral-400">
              Không có đường dẫn Embed cho tập này.
            </div>
          )
        ) : (
          <>
            <video
              ref={videoRef}
              poster={poster}
              playsInline
              onClick={togglePlay}
              onDoubleClick={toggleFullscreen}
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
                  initialSeekRef.current > 5 &&
                  Number.isFinite(v.duration) &&
                  initialSeekRef.current < v.duration - 10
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
              }}
              onEnded={() => {
                setPlaying(false);
                setControlsVisible(true);
                if (hasNextEpisode && onNextEpisode) {
                  setNextCountdown(5);
                }
              }}
              style={{ filter: activePictureConfig.filter }}
              className="h-full w-full cursor-pointer bg-black object-contain"
            />

            {/* Buffering Spinner */}
            {buffering && !errorMsg && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/25">
                <div className="h-12 w-12 animate-spin rounded-full border-4 border-cyan-500/20 border-t-emerald-400" />
              </div>
            )}

            {/* Animated center action feedback HUD */}
            {hudFeedback && (
              <div
                key={hudFeedback.key}
                className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center"
              >
                <div className="flex h-16 w-16 items-center justify-center rounded-full bg-black/70 text-white ring-1 ring-white/20 animate-rippleHud">
                  {hudFeedback.kind === 'play' && <Play className="h-7 w-7 fill-current ml-0.5" />}
                  {hudFeedback.kind === 'pause' && <Pause className="h-7 w-7 fill-current" />}
                  {hudFeedback.kind === 'back' && <RotateCcw className="h-7 w-7" />}
                  {hudFeedback.kind === 'forward' && <RotateCw className="h-7 w-7" />}
                </div>
              </div>
            )}

            {/* Center big play overlay when paused */}
            {!playing && !buffering && !errorMsg && nextCountdown === null && (
              <button
                type="button"
                onClick={togglePlay}
                aria-label="Phát video"
                className="btn-sheen absolute inset-0 m-auto flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-r from-emerald-400 to-cyan-400 text-slate-950 shadow-[0_0_28px_rgba(6,182,212,0.45)] transition-transform duration-200 hover:scale-110 cursor-pointer"
              >
                <Play className="h-8 w-8 fill-current ml-1" />
              </button>
            )}

            {/* Error Fallback Banner */}
            {errorMsg && (
              <div className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-3 bg-black/85 p-6 text-center">
                <AlertTriangle className="h-10 w-10 text-amber-400" />
                <p className="max-w-md text-sm text-neutral-200">{errorMsg}</p>
                {embedUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      if (fallbackTimerRef.current) window.clearTimeout(fallbackTimerRef.current);
                      setAutoSwitching(false);
                      setErrorMsg(null);
                      setMode('embed');
                    }}
                    className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-emerald-400 to-cyan-400 px-4 py-2 text-sm font-extrabold text-slate-950 cursor-pointer"
                  >
                    <ExternalLink className="h-4 w-4" />
                    <span>{autoSwitching ? 'Chuyển ngay' : 'Chuyển sang Embed Player'}</span>
                  </button>
                )}
              </div>
            )}

            {/* Next episode countdown overlay */}
            {nextCountdown !== null && hasNextEpisode && (
              <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
                <div className="w-full max-w-sm rounded-xl border border-white/15 bg-[#181818] p-5 text-center shadow-2xl">
                  <p className="text-xs font-semibold uppercase tracking-wider text-neutral-400">
                    Tập tiếp theo sau {nextCountdown}s
                  </p>
                  <p className="mt-1 text-lg font-bold text-white">{nextEpisodeName}</p>
                  <div className="mt-4 flex items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setNextCountdown(null);
                        onNextEpisode?.();
                      }}
                      className="inline-flex items-center gap-1.5 rounded-md bg-white px-4 py-2 text-sm font-bold text-black hover:bg-neutral-200 cursor-pointer"
                    >
                      <Play className="h-4 w-4 fill-current" />
                      <span>Phát ngay</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setNextCountdown(null)}
                      className="rounded-md bg-white/15 px-4 py-2 text-sm font-semibold text-white hover:bg-white/25 cursor-pointer"
                    >
                      Hủy
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* VXPHIM Control Bar */}
            <div
              className={`absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/95 via-black/70 to-transparent px-3 sm:px-5 pt-10 pb-3 transition-opacity duration-300 ${
                controlsVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
              }`}
            >
              {/* Seek timeline with glowing cyan thumb */}
              <div className="group/bar relative mb-3 flex h-4 items-center">
                <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-white/25 transition-all group-hover/bar:h-2">
                  <div
                    className="absolute inset-y-0 left-0 bg-white/35"
                    style={{ width: `${bufferedPct}%` }}
                  />
                  <div
                    className="absolute inset-y-0 left-0 bg-gradient-to-r from-emerald-400 via-cyan-400 to-blue-500"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
                <div
                  className="pointer-events-none absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-cyan-400 opacity-0 shadow-[0_0_12px_rgba(34,211,238,0.9)] ring-2 ring-white transition-opacity group-hover/bar:opacity-100"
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
                  aria-label="Tua video"
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                />
              </div>

              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 sm:gap-3.5">
                  <button
                    type="button"
                    onClick={togglePlay}
                    title={playing ? 'Tạm dừng (Space)' : 'Phát (Space)'}
                    className="text-white hover:text-cyan-400 transition cursor-pointer"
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
                    title="Lùi 10 giây (J)"
                    className="text-neutral-200 hover:text-white transition cursor-pointer"
                  >
                    <RotateCcw className="h-5 w-5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => seekBy(10)}
                    title="Tiến 10 giây (L)"
                    className="text-neutral-200 hover:text-white transition cursor-pointer"
                  >
                    <RotateCw className="h-5 w-5" />
                  </button>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={toggleMute}
                      title="Tắt/Bật tiếng (M)"
                      className="text-neutral-200 hover:text-white transition cursor-pointer"
                    >
                      {muted || volume === 0 ? (
                        <VolumeX className="h-5 w-5" />
                      ) : (
                        <Volume2 className="h-5 w-5" />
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
                      aria-label="Âm lượng"
                      className="hidden sm:block w-16 md:w-20 accent-cyan-400 cursor-pointer"
                    />
                  </div>

                  <span className="text-xs font-medium tabular-nums text-neutral-300">
                    {formatTime(currentTime)} / {formatTime(duration)}
                  </span>
                </div>

                <div className="relative flex items-center gap-2 sm:gap-3">
                  <span className="hidden lg:inline-block max-w-[260px] truncate text-xs font-medium text-neutral-300">
                    {title}
                  </span>

                  <button
                    type="button"
                    onClick={cyclePictureMode}
                    title={`Chế độ hình ảnh: ${activePictureConfig.label} (bấm để đổi)`}
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold tracking-wide transition cursor-pointer ${
                      pictureMode === 'original'
                        ? 'bg-white/10 text-neutral-300 hover:bg-white/20'
                        : 'bg-gradient-to-r from-emerald-400 to-cyan-400 text-slate-950 shadow-sm'
                    }`}
                  >
                    {activePictureConfig.shortLabel}
                  </button>

                  <button
                    type="button"
                    onClick={() => setSettingsOpen((v) => !v)}
                    title="Cài đặt chất lượng & tốc độ"
                    className="inline-flex items-center gap-1.5 rounded px-2 py-1 text-xs font-semibold text-neutral-200 hover:bg-white/15 cursor-pointer"
                  >
                    <Settings className="h-4 w-4" />
                    <span className="hidden sm:inline">
                      {detectedRes || activeQualityLabel}
                      {playbackRate !== 1 ? ` • ${playbackRate}x` : ''}
                    </span>
                  </button>

                  {document.pictureInPictureEnabled && (
                    <button
                      type="button"
                      onClick={handlePip}
                      title="Hình trong hình (PiP)"
                      className="hidden sm:inline-flex text-neutral-200 hover:text-white cursor-pointer"
                    >
                      <PictureInPicture2 className="h-5 w-5" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={toggleFullscreen}
                    title="Toàn màn hình (F)"
                    className="text-neutral-200 hover:text-white cursor-pointer"
                  >
                    {isFullscreen ? (
                      <Minimize className="h-5 w-5" />
                    ) : (
                      <Maximize className="h-5 w-5" />
                    )}
                  </button>

                  {settingsOpen && (
                    <div className="absolute right-0 bottom-10 z-40 w-56 rounded-xl border border-cyan-400/20 bg-[#0B1320]/96 p-3 shadow-2xl backdrop-blur-xl">
                      <div className="mb-3">
                        <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                          Độ phân giải
                        </p>
                        {levels.length > 1 ? (
                          <div className="flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleQualityChange(-1)}
                              className={`rounded px-2 py-1 text-xs font-semibold cursor-pointer ${
                                currentLevel === -1
                                  ? 'bg-gradient-to-r from-emerald-400 to-cyan-400 text-slate-950 font-bold'
                                  : 'bg-white/10 text-neutral-300 hover:bg-white/20'
                              }`}
                            >
                              Auto
                            </button>
                            {levels.map((lvl) => (
                              <button
                                key={lvl.index}
                                type="button"
                                onClick={() => handleQualityChange(lvl.index)}
                                className={`rounded px-2 py-1 text-xs font-semibold cursor-pointer ${
                                  currentLevel === lvl.index
                                    ? 'bg-gradient-to-r from-emerald-400 to-cyan-400 text-slate-950 font-bold'
                                    : 'bg-white/10 text-neutral-300 hover:bg-white/20'
                                }`}
                              >
                                {lvl.label}
                              </button>
                            ))}
                          </div>
                        ) : (
                          <div className="space-y-1">
                            <span className="inline-block rounded bg-gradient-to-r from-emerald-400 to-cyan-400 px-2.5 py-1 text-xs font-bold text-slate-950">
                              {detectedRes ? `${detectedRes} (Nguồn cố định)` : 'FHD (Nguồn cố định)'}
                            </span>
                            <p className="text-[11px] text-neutral-400">
                              Nguồn hiện tại phát 1 mức chất lượng gốc.
                            </p>
                          </div>
                        )}
                      </div>

                      <div className="mb-3">
                        <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                          Chất lượng hình ảnh
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {PICTURE_MODES.map((pm) => (
                            <button
                              key={pm.id}
                              type="button"
                              onClick={() => handlePictureModeChange(pm.id)}
                              className={`rounded px-2 py-1 text-xs font-semibold cursor-pointer ${
                                pictureMode === pm.id
                                  ? 'bg-gradient-to-r from-emerald-400 to-cyan-400 text-slate-950 font-bold'
                                  : 'bg-white/10 text-neutral-300 hover:bg-white/20'
                              }`}
                            >
                              {pm.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                          Tốc độ phát
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {SPEED_OPTIONS.map((rate) => (
                            <button
                              key={rate}
                              type="button"
                              onClick={() => handleSpeedChange(rate)}
                              className={`rounded px-2 py-1 text-xs font-semibold cursor-pointer ${
                                playbackRate === rate
                                  ? 'bg-white text-black'
                                  : 'bg-white/10 text-neutral-300 hover:bg-white/20'
                              }`}
                            >
                              {rate}x
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Mode switcher bar under player */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-400">
        <div className="space-y-1">
          <span>
            Trình phát:{' '}
            <strong className="text-neutral-200">
              {mode === 'hls'
                ? `HLS Trực tiếp${detectedRes ? ` (${detectedRes})` : ''}`
                : 'Embed Player (VIP Dự phòng)'}
            </strong>
          </span>
          {mode === 'embed' && (
            <p className="text-[11px] text-neutral-400">
              Trình phát nhúng dự phòng (Không QC). Bạn có thể chuyển lại HLS Player bất kỳ lúc nào.
            </p>
          )}
        </div>

        {m3u8Url && embedUrl && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMode('hls')}
              className={`rounded-full px-3 py-1 font-semibold transition cursor-pointer ${
                mode === 'hls'
                  ? 'bg-gradient-to-r from-emerald-400 to-cyan-400 text-slate-950 font-bold'
                  : 'bg-white/10 text-neutral-300 hover:bg-white/20'
              }`}
            >
              HLS Player
            </button>
            <button
              type="button"
              onClick={() => setMode('embed')}
              className={`rounded-full px-3 py-1 font-semibold transition cursor-pointer ${
                mode === 'embed'
                  ? 'bg-gradient-to-r from-emerald-400 to-cyan-400 text-slate-950 font-bold'
                  : 'bg-white/10 text-neutral-300 hover:bg-white/20'
              }`}
            >
              Embed Player
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
