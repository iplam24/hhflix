import { useId } from 'react';

interface VMarkProps {
  className?: string;
}

export function VMark({ className = 'h-8 w-8' }: VMarkProps) {
  const uid = useId().replace(/:/g, '');
  const gradMain = `vGradMain_${uid}`;
  const gradFacet = `vGradFacet_${uid}`;
  const gradRim = `vGradRim_${uid}`;

  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradMain} x1="8" y1="10" x2="56" y2="54" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#10B981" />
          <stop offset="52%" stopColor="#06B6D4" />
          <stop offset="100%" stopColor="#3B82F6" />
        </linearGradient>
        <linearGradient id={gradFacet} x1="28" y1="14" x2="54" y2="52" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38BDF8" />
          <stop offset="100%" stopColor="#1D4ED8" />
        </linearGradient>
        <linearGradient id={gradRim} x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#34D399" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#3B82F6" stopOpacity="0.35" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="16" fill="#0B1320" />
      <rect
        x="2.75"
        y="2.75"
        width="58.5"
        height="58.5"
        rx="15.25"
        stroke={`url(#${gradRim})`}
        strokeWidth="1.5"
      />
      {/* Left primary prism arm of V */}
      <path d="M14 16H24.5L32.8 39.5L27.2 49L14 16Z" fill={`url(#${gradMain})`} />
      {/* Right overlapping prism arm of V */}
      <path d="M39.5 16H50L35.2 49H27.2L39.5 16Z" fill={`url(#${gradFacet})`} />
      {/* Crisp diagonal highlight */}
      <path d="M27.2 49L35.2 49L38.2 42.3L30.8 40.5L27.2 49Z" fill="#67E8F9" fillOpacity="0.45" />
    </svg>
  );
}

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showSubtitle?: boolean;
}

export function BrandLogo({ size = 'md', showSubtitle = false }: BrandLogoProps) {
  const markSize = size === 'sm' ? 'h-7 w-7' : size === 'lg' ? 'h-10 w-10' : 'h-8 w-8 sm:h-9 sm:w-9';
  const textSize =
    size === 'sm'
      ? 'text-xl'
      : size === 'lg'
        ? 'text-3xl sm:text-4xl'
        : 'text-2xl sm:text-[28px]';

  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <VMark className={`${markSize} shrink-0 drop-shadow-[0_0_14px_rgba(6,182,212,0.35)]`} />
      <span className="inline-flex items-baseline gap-2">
        <span className={`font-display tracking-wider leading-none ${textSize}`}>
          <span className="bg-gradient-to-r from-emerald-400 via-cyan-400 to-blue-500 bg-clip-text text-transparent">
            VX
          </span>
          <span className="text-white">PHIM</span>
        </span>
        {showSubtitle && (
          <span className="hidden sm:inline-flex items-center rounded-full border border-cyan-400/25 bg-cyan-500/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.2em] text-cyan-300">
            STREAMING
          </span>
        )}
      </span>
    </span>
  );
}
