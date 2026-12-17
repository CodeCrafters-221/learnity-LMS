export function CourseArtwork({
  variant,
  iconText,
  bottomBadge,
  topLeftBadge,
  heightClass = 'h-36',
}: {
  variant: 'dark' | 'orange' | 'cream' | 'yellow' | 'peach';
  iconText: string;
  bottomBadge?: string;
  topLeftBadge?: string;
  heightClass?: string;
}) {
  const styles = {
    dark: {
      bg: 'bg-[#141413]',
      icon: 'text-[#FF5218]',
    },
    orange: {
      bg: 'bg-[#FF5218]',
      icon: 'text-[#141413]',
    },
    cream: {
      bg: 'bg-[#EFECE6]',
      icon: 'text-[#141413]',
    },
    yellow: {
      bg: 'bg-[#FCE068]',
      icon: 'text-[#141413]',
    },
    peach: {
      bg: 'bg-[#FCE4DB]',
      icon: 'text-[#141413]',
    },
  }[variant];

  return (
    <div
      className={`relative w-full ${heightClass} ${styles.bg} rounded-t-2xl overflow-hidden flex items-center justify-end p-5 select-none`}
    >
      {topLeftBadge && (
        <span className="absolute top-3.5 left-3.5 px-2 py-0.5 rounded bg-[#141413] text-white text-[10px] font-bold uppercase tracking-wider">
          {topLeftBadge}
        </span>
      )}

      {/* Large iconic typographic emblem matching PDF pages 1, 2, 4, 8 */}
      {iconText === '▢' ? (
        <div
          className={`w-11 h-11 rounded-xl border-[3.5px] ${
            variant === 'dark' ? 'border-[#FF5218]' : 'border-[#141413]'
          } mr-1`}
          aria-hidden="true"
        />
      ) : (
        <span
          className={`font-mono font-extrabold text-4xl sm:text-[42px] tracking-tighter leading-none ${styles.icon}`}
          aria-hidden="true"
        >
          {iconText}
        </span>
      )}

      {bottomBadge && (
        <span className="absolute bottom-3.5 left-3.5 px-2.5 py-1 rounded bg-[#141413] text-white text-[10px] font-bold uppercase tracking-wider">
          {bottomBadge}
        </span>
      )}
    </div>
  );
}
