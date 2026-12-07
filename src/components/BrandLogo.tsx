interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg';
}

export function BrandLogo({ size = 'md' }: BrandLogoProps) {
  const heightClass =
    size === 'sm' ? 'h-7 sm:h-8' : size === 'lg' ? 'h-10 sm:h-11' : 'h-8 sm:h-9';

  return (
    <span className="inline-flex items-center select-none">
      <img
        src="/logo-xphim.png"
        alt="X - Phim"
        decoding="async"
        className={`${heightClass} w-auto object-contain brightness-125 contrast-105 drop-shadow-[0_1px_10px_rgba(14,165,233,0.22)]`}
      />
    </span>
  );
}
