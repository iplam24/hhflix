import { useEffect, useRef, useState } from 'react';
import type HlsType from 'hls.js';

interface PreviewVideoProps {
  src?: string;
  active: boolean;
  muted: boolean;
  skipIntroSeconds?: number;
  className?: string;
  onReady?: () => void;
}

/**
 * Lightweight, lazy-loaded HLS preview player for Hero Billboard and Netflix Hover Preview.
 * Keeps `hls.js` out of the main bundle and silently falls back to backdrop on errors.
 */
export function PreviewVideo({
  src,
  active,
  muted,
  skipIntroSeconds,
  className = '',
  onReady,
}: PreviewVideoProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<HlsType | null>(null);
  const seekedRef = useRef(false);
  const onReadyRef = useRef(onReady);
  const [isPlaying, setIsPlaying] = useState(false);

  onReadyRef.current = onReady;

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = muted;
  }, [muted]);

  useEffect(() => {
    const video = videoRef.current;
    seekedRef.current = false;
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
        targetVideo.muted = muted;

        if (Hls.isSupported()) {
          const hls = new Hls({
            enableWorker: true,
            maxBufferLength: 10,
            maxMaxBufferLength: 16,
            startLevel: -1,
            capLevelToPlayerSize: false,
            abrEwmaDefaultEstimate: 5000000,
          });
          hlsRef.current = hls;

          hls.on(Hls.Events.ERROR, (_event, data) => {
            if (data.fatal) {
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

          hls.on(Hls.Events.MANIFEST_PARSED, () => {
            if (cancelled) return;
            targetVideo.play().catch(() => {});
          });

          hls.loadSource(src);
          hls.attachMedia(targetVideo);
        } else if (targetVideo.canPlayType('application/vnd.apple.mpegurl')) {
          targetVideo.src = src;
          targetVideo.play().catch(() => {});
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
  }, [src, active]);

  const handleLoadedMetadata = () => {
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

  const handlePlaying = () => {
    setIsPlaying(true);
    onReadyRef.current?.();
  };

  const handleError = () => {
    setIsPlaying(false);
  };

  return (
    <video
      ref={videoRef}
      muted={muted}
      playsInline
      loop
      preload="none"
      onLoadedMetadata={handleLoadedMetadata}
      onPlaying={handlePlaying}
      onError={handleError}
      className={`pointer-events-none h-full w-full object-cover transition-opacity duration-700 ${
        isPlaying ? 'opacity-100' : 'opacity-0'
      } ${className}`}
    />
  );
}
