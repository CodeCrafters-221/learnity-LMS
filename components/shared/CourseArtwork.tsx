import Image from 'next/image';
import { isNextImageOptimizable } from '@/lib/core/image-url';

export function normalizeHexColor(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(trimmed)) return null;
  if (trimmed.length === 4) {
    return `#${trimmed[1]}${trimmed[1]}${trimmed[2]}${trimmed[2]}${trimmed[3]}${trimmed[3]}`.toUpperCase();
  }
  return trimmed.toUpperCase();
}

export function isDarkHexColor(hex: string): boolean {
  const clean = normalizeHexColor(hex);
  if (!clean) return false;
  const r = parseInt(clean.slice(1, 3), 16) / 255;
  const g = parseInt(clean.slice(3, 5), 16) / 255;
  const b = parseInt(clean.slice(5, 7), 16) / 255;
  const toLinear = (c: number) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  const luminance =
    0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
  return luminance < 0.18;
}

export function CourseArtwork({
  variant,
  iconText,
  bottomBadge,
  topLeftBadge,
  heightClass = 'h-36',
  coverColor,
  coverImageUrl,
  alt = '',
}: {
  variant: 'dark' | 'orange' | 'cream' | 'yellow' | 'peach';
  iconText: string;
  bottomBadge?: string;
  topLeftBadge?: string;
  heightClass?: string;
  coverColor?: string;
  coverImageUrl?: string;
  alt?: string;
}) {
  const styles = {
    dark: {
      bg: 'bg-[#141413]',
      icon: 'text-[#FF5218]',
    },
    orange: {
      bg: 'bg-[#FF5218]',
      icon: 'text-foreground',
    },
    cream: {
      bg: 'bg-muted',
      icon: 'text-foreground',
    },
    yellow: {
      bg: 'bg-[#FCE068]',
      icon: 'text-foreground',
    },
    peach: {
      bg: 'bg-[#FCE4DB]',
      icon: 'text-foreground',
    },
  }[variant];

  const trimmedImageUrl = coverImageUrl?.trim() || null;
  const customBg = !trimmedImageUrl ? normalizeHexColor(coverColor) : null;
  const customIsDark = customBg ? isDarkHexColor(customBg) : false;

  const containerBgClass = trimmedImageUrl
    ? 'bg-[#141413]'
    : customBg
      ? ''
      : styles.bg;

  const iconColorClass = customBg
    ? customIsDark
      ? 'text-white'
      : 'text-foreground'
    : styles.icon;

  const squareBorderClass = customBg
    ? customIsDark
      ? 'border-white'
      : 'border-[#141413]'
    : variant === 'dark'
      ? 'border-[#FF5218]'
      : 'border-[#141413]';

  return (
    <div
      className={`relative w-full ${heightClass} ${containerBgClass} rounded-t-2xl overflow-hidden flex items-center justify-end p-5 select-none`}
      style={customBg ? { backgroundColor: customBg } : undefined}
    >
      {trimmedImageUrl && (
        <>
          <Image
            src={trimmedImageUrl}
            alt={alt}
            fill
            sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
            unoptimized={!isNextImageOptimizable(trimmedImageUrl)}
            className="object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
          {(topLeftBadge || bottomBadge) && (
            <div
              className="absolute inset-0 bg-gradient-to-t from-black/30 via-transparent to-black/10 pointer-events-none"
              aria-hidden="true"
            />
          )}
        </>
      )}

      {topLeftBadge && (
        <span className="z-10 absolute top-3.5 left-3.5 px-2 py-0.5 rounded bg-[#141413] text-white text-[10px] font-bold uppercase tracking-wider shadow-xs">
          {topLeftBadge}
        </span>
      )}

      {/* Large iconic typographic emblem when no cover image is set */}
      {!trimmedImageUrl &&
        (iconText === '▢' ? (
          <div
            className={`w-11 h-11 rounded-xl border-[3.5px] ${squareBorderClass} mr-1`}
            aria-hidden="true"
          />
        ) : (
          <span
            className={`font-mono font-extrabold text-4xl sm:text-[42px] tracking-tighter leading-none ${iconColorClass}`}
            aria-hidden="true"
          >
            {iconText}
          </span>
        ))}

      {bottomBadge && (
        <span className="z-10 absolute bottom-3.5 left-3.5 px-2.5 py-1 rounded bg-[#141413] text-white text-[10px] font-bold uppercase tracking-wider shadow-xs">
          {bottomBadge}
        </span>
      )}
    </div>
  );
}
