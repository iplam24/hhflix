import { useId } from 'react';

interface BrandLoaderProps {
  variant?: 'page-overlay' | 'container' | 'section';
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

/**
 * Translucent X - Phim watermark loader matching the centered floating logo + gradient arc style.
 */
export function BrandLoader({
  variant = 'section',
  size = 'md',
  className = '',
}: BrandLoaderProps) {
  const gradId = useId();

  const logoHeight =
    size === 'sm' ? 'h-8 sm:h-10' : size === 'lg' ? 'h-14 sm:h-16' : 'h-11 sm:h-14';
  const spinnerSize =
    size === 'sm'
      ? 'h-7 w-7 sm:h-8 sm:w-8'
      : size === 'lg'
        ? 'h-10 w-10 sm:h-11 sm:w-11'
        : 'h-9 w-9 sm:h-10 sm:w-10';

  const wrapperClass =
    variant === 'page-overlay'
      ? 'fixed inset-x-0 top-16 bottom-0 z-30 flex items-center justify-center bg-[#090A0F]/60 backdrop-blur-[1.5px] animate-fadeIn'
      : variant === 'container'
        ? 'pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-[#090A0F]/55 backdrop-blur-[1.5px] animate-fadeIn'
        : 'flex min-h-[65vh] w-full items-center justify-center animate-fadeIn';

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading"
      className={`${wrapperClass}${className ? ` ${className}` : ''}`}
    >
      <div className="pointer-events-none flex flex-col items-center justify-center gap-3.5 select-none">
        <img
          src="/logo-xphim.png"
          alt="X - Phim"
          decoding="async"
          className={`${logoHeight} w-auto object-contain opacity-90 brightness-125 contrast-105 drop-shadow-[0_6px_24px_rgba(0,0,0,0.85)] animate-brandPulse`}
        />
        <svg viewBox="0 0 44 44" className={`${spinnerSize} animate-brandSpin`} aria-hidden="true">
          <defs>
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#0EA5E9" />
              <stop offset="55%" stopColor="#22C55E" />
              <stop offset="100%" stopColor="#65D01E" />
            </linearGradient>
          </defs>
          <circle
            cx="22"
            cy="22"
            r="18"
            fill="none"
            stroke="rgba(255, 255, 255, 0.1)"
            strokeWidth="2.5"
          />
          <circle
            cx="22"
            cy="22"
            r="18"
            fill="none"
            stroke={`url(#${gradId})`}
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeDasharray="34 80"
          />
        </svg>
      </div>
    </div>
  );
}
