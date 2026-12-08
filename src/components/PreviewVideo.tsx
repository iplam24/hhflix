import { useEffect, useRef, useState } from 'react';
import type HlsType from 'hls.js';

interface PreviewVideoProps {
  src?: string;
  active: boolean;
  muted: boolean;
  skipIntroSeconds?: number;
  className?: string;
  onReady?: () => void;
  onAutoplayMuted?: () => void;
}

/**
 * Lightweight, lazy-loaded HLS preview player for Hero Billboard and Hover Quick Preview.
 * Keeps `hls.js` out of the main bundle and silently falls back to backdrop on errors.
 */
export function PreviewVideo({
  src,
  active,
  muted,
  skipIntroSeconds,
  className = '',
  onReady,
  onAutoplayMuted,
}: PreviewVideoProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<HlsType | null>(null);
  const seekedRef = useRef(false);
  const readyFiredRef = useRef(false);
  const onReadyRef = useRef(onReady);
  const onAutoplayMutedRef = useRef(onAutoplayMuted);
  const [isPlaying, setIsPlaying] = useState(false);

  onReadyRef.current = onReady;
  onAutoplayMutedRef.current = onAutoplayMuted;

  const markReady = () => {
    setIsPlaying(true);
    if (!readyFiredRef.current) {
      readyFiredRef.current = true;
      onReadyRef.current?.();
    }
  };

  const tryPlay = (targetVideo: HTMLVideoElement) => {
    targetVideo.setAttribute('playsinline', '');
    targetVideo.setAttribute('webkit-playsinline', '');
    targetVideo.defaultMuted = true;
    if (muted) {
      targetVideo.muted = true;
      targetVideo.setAttribute('muted', '');
    }
    const playPromise = targetVideo.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        if (!targetVideo.muted) {
          targetVideo.muted = true;
          targetVideo.setAttribute('muted', '');
          onAutoplayMutedRef.current?.();
          targetVideo.play().catch(() => {});
        }
      });
    }
  };

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = muted;
  }, [muted]);

  useEffect(() => {
    const video = videoRef.current;
    seekedRef.current = false;
    readyFiredRef.current = false;
    setIsPlaying(false);

    const cleanup = () => {
      if (hlsRef.current) {
        try {
          hlsRef.current.destroy();
        } catch {
          // Ignore teardown errors
        }
        hlsRef.current = null;
      }
      if (video) {
        try {
          video.pause();
          video.removeAttribute('src');
          video.load();
        } catch {
          // Ignore media reset errors
        }
      }
    };

    if (!active || !src || !video) {
      cleanup();
      return;
    }

    let cancelled = false;

    const startPreview = async () => {
      try {
        const { default: Hls } = await import('hls.js');
        if (cancelled || !videoRef.current) return;

        const targetVideo = videoRef.current;
        targetVideo.setAttribute('playsinline', '');
        targetVideo.setAttribute('webkit-playsinline', '');
        targetVideo.muted = muted;
        targetVideo.defaultMuted = true;
        if (muted) {
          targetVideo.setAttribute('muted', '');
        }

        if (Hls.isSupported()) {
          const requestedStart = skipIntroSeconds ?? 90;
          let checkedDuration = false;
          let fatalRetries = 0;

          const hls = new Hls({
            enableWorker: true,
            startPosition: requestedStart,
            maxBufferLength: 12,
            maxMaxBufferLength: 20,
            backBufferLength: 4,
            startLevel: -1,
            capLevelToPlayerSize: false,
            abrEwmaDefaultEstimate: 5000000,
            lowLatencyMode: false,
          });
          hlsRef.current = hls;

          hls.on(Hls.Events.ERROR, (_event, data) => {
            if (data.fatal) {
              if (fatalRetries < 1) {
                fatalRetries += 1;
                if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
                  hls.startLoad();
                  return;
                }
                if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
                  hls.recoverMediaError();
                  return;
                }
              }
              try {
                hls.destroy();
              } catch {
                // Ignore
              }
              if (hlsRef.current === hls) {
                hlsRef.current = null;
              }
              setIsPlaying(false);
            }
          });

          hls.on(Hls.Events.LEVEL_LOADED, (_event, data) => {
            if (cancelled || checkedDuration) return;
            checkedDuration = true;
            const totalDur = data.details?.totalduration;
            if (
              typeof totalDur === 'number' &&
              Number.isFinite(totalDur) &&
              totalDur > 0 &&
              totalDur <= requestedStart + 15
            ) {
              const safeStart = totalDur > 30 ? Math.min(12, Math.floor(totalDur / 3)) : 0;
              hls.startLoad(safeStart);
              try {
                targetVideo.currentTime = safeStart;
              } catch {
                // Ignore seek error
              }
            }
          });

          hls.on(Hls.Events.MANIFEST_PARSED, () => {
            if (cancelled || !targetVideo.paused) return;
            tryPlay(targetVideo);
          });

          hls.on(Hls.Events.FRAG_BUFFERED, () => {
            if (cancelled || !targetVideo.paused) return;
            tryPlay(targetVideo);
          });

          hls.loadSource(src);
          hls.attachMedia(targetVideo);
        } else if (targetVideo.canPlayType('application/vnd.apple.mpegurl')) {
          targetVideo.src = src;
          tryPlay(targetVideo);
        }
      } catch {
        // Silent fallback to poster/backdrop
        setIsPlaying(false);
      }
    };

    startPreview();

    return () => {
      cancelled = true;
      cleanup();
    };
  }, [src, active, skipIntroSeconds]);

  const handleLoadedMetadata = () => {
    // Only seek via loadedmetadata for Safari native HLS fallback; hls.js uses startPosition
    if (hlsRef.current) return;
    const video = videoRef.current;
    if (!video || seekedRef.current) return;

    const dur = video.duration;
    if (Number.isFinite(dur) && dur > 0) {
      const target =
        skipIntroSeconds !== undefined
          ? Math.min(skipIntroSeconds, Math.max(0, dur - 5))
          : dur > 240
            ? 90
            : dur > 30
              ? 12
              : 0;
      if (target > 0) {
        try {
          video.currentTime = target;
        } catch {
          // Ignore seek errors on unseekable streams
        }
      }
      seekedRef.current = true;
    }
  };

  const handleCanPlay = () => {
    const video = videoRef.current;
    if (active && video && video.paused) {
      tryPlay(video);
    }
  };

  const handlePlaying = () => {
    markReady();
  };

  const handleTimeUpdate = () => {
    const video = videoRef.current;
    if (video && video.currentTime > 0 && video.readyState >= 2) {
      markReady();
    }
  };

  const handleError = () => {
    setIsPlaying(false);
  };

  return (
    <video
      ref={videoRef}
      autoPlay
      muted={muted}
      playsInline
      loop
      preload="auto"
      onLoadedMetadata={handleLoadedMetadata}
      onCanPlay={handleCanPlay}
      onPlaying={handlePlaying}
      onTimeUpdate={handleTimeUpdate}
      onError={handleError}
      className={`pointer-events-none h-full w-full object-cover transition-opacity duration-700 ${
        isPlaying ? 'opacity-100' : 'opacity-0'
      } ${className}`}
    />
  );
}
