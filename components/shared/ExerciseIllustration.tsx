'use client';

import React from 'react';

interface ExerciseIllustrationProps {
  technology?: string;
  compact?: boolean;
}

export function ExerciseIllustration({
  technology = 'HTML / CSS / JS',
  compact = false,
}: ExerciseIllustrationProps) {
  const techLower = technology.toLowerCase();
  const accentLabel = techLower.includes('tailwind')
    ? 'Tailwind'
    : techLower.includes('js') || techLower.includes('javascript')
      ? 'JS'
      : techLower.includes('css')
        ? 'CSS'
        : 'HTML';

  return (
    <div
      className={`relative rounded-xl border border-[#E8E5DE] bg-[#FAF8F5] overflow-hidden select-none ${
        compact ? 'p-3' : 'p-4'
      }`}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 320 150"
        className="w-full h-auto block"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        {/* Background dot grid */}
        <rect width="320" height="150" rx="10" fill="#FAF8F5" />
        <circle cx="24" cy="20" r="1.5" fill="#E0DCD3" />
        <circle cx="48" cy="20" r="1.5" fill="#E0DCD3" />
        <circle cx="72" cy="20" r="1.5" fill="#E0DCD3" />
        <circle cx="24" cy="44" r="1.5" fill="#E0DCD3" />
        <circle cx="48" cy="44" r="1.5" fill="#E0DCD3" />
        <circle cx="72" cy="44" r="1.5" fill="#E0DCD3" />

        {/* Left: Dark Code Editor Window */}
        <rect x="14" y="16" width="154" height="118" rx="10" fill="#141413" />
        <rect x="14" y="16" width="154" height="22" rx="10" fill="#1E1D1B" />
        <rect x="14" y="28" width="154" height="10" fill="#1E1D1B" />
        <circle cx="26" cy="27" r="3" fill="#FF5218" />
        <circle cx="36" cy="27" r="3" fill="#F59E0B" />
        <circle cx="46" cy="27" r="3" fill="#22C55E" />
        <rect x="114" y="22" width="44" height="10" rx="5" fill="#2A2926" />
        <text
          x="136"
          y="29.5"
          textAnchor="middle"
          fill="#FF8A65"
          fontSize="6.5"
          fontWeight="700"
          fontFamily="monospace"
        >
          {accentLabel}
        </text>

        {/* Code lines */}
        <rect x="24" y="48" width="42" height="5" rx="2.5" fill="#FF5218" />
        <rect x="72" y="48" width="64" height="5" rx="2.5" fill="#524F49" />
        <rect x="34" y="60" width="84" height="5" rx="2.5" fill="#E5E0D5" />
        <rect x="34" y="72" width="58" height="5" rx="2.5" fill="#38BDF8" />
        <rect x="96" y="72" width="48" height="5" rx="2.5" fill="#4ADE80" />
        <rect x="34" y="84" width="98" height="5" rx="2.5" fill="#A6A199" />
        <rect x="24" y="96" width="46" height="5" rx="2.5" fill="#FF5218" />

        {/* Console mini bar */}
        <rect x="24" y="110" width="134" height="14" rx="4" fill="#201F1D" />
        <circle cx="32" cy="117" r="2.5" fill="#4ADE80" />
        <rect x="40" y="115" width="76" height="4" rx="2" fill="#4ADE80" fillOpacity="0.6" />

        {/* Arrow connector */}
        <path
          d="M174 75 H188"
          stroke="#FF5218"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <path
          d="M184 70 L190 75 L184 80"
          stroke="#FF5218"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Right: Live Browser Preview Card */}
        <rect
          x="194"
          y="16"
          width="112"
          height="118"
          rx="10"
          fill="#FFFFFF"
          stroke="#E8E5DE"
          strokeWidth="1.5"
        />
        <rect x="194" y="16" width="112" height="20" rx="10" fill="#F1EFEA" />
        <rect x="194" y="28" width="112" height="8" fill="#F1EFEA" />
        <rect x="204" y="22" width="54" height="7" rx="3.5" fill="#FFFFFF" />
        <circle cx="292" cy="25.5" r="3" fill="#22C55E" />

        {/* Rendered UI inside preview */}
        <rect x="206" y="46" width="88" height="22" rx="6" fill="#FFEFE8" />
        <rect x="214" y="53" width="48" height="4" rx="2" fill="#FF5218" />
        <rect x="214" y="60" width="32" height="3" rx="1.5" fill="#D94312" fillOpacity="0.5" />

        <rect x="206" y="76" width="88" height="24" rx="6" fill="#FAF8F5" stroke="#E8E5DE" />
        <rect x="214" y="83" width="66" height="4" rx="2" fill="#141413" />
        <rect x="214" y="91" width="50" height="3" rx="1.5" fill="#8D8982" />

        <rect x="206" y="108" width="52" height="16" rx="6" fill="#141413" />
        <rect x="217" y="114.5" width="30" height="3" rx="1.5" fill="#FFFFFF" />
      </svg>
    </div>
  );
}
