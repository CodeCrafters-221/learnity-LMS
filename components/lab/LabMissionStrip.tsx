'use client';

import { ChevronRight } from 'lucide-react';

export interface LabMissionStripProps {
  summary: string;
  onClick: () => void;
  ctaLabel?: string;
}

export function LabMissionStrip({
  summary,
  onClick,
  ctaLabel = 'Consigne',
}: LabMissionStripProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="shrink-0 h-8 px-3 bg-[#171614] border-b border-[#242320] hover:bg-[#1E1C19] flex items-center justify-between gap-3 text-left cursor-pointer transition-colors"
      title="Ouvrir la consigne complète"
    >
      <span className="min-w-0 flex items-center gap-2 text-[11px] text-[#B8B3AA]">
        <span className="w-1.5 h-1.5 rounded-full bg-[#FF5218] shrink-0" />
        <span className="truncate">{summary}</span>
      </span>
      <span className="shrink-0 text-[10px] font-semibold text-[#FF9B76] inline-flex items-center gap-0.5">
        {ctaLabel}
        <ChevronRight className="w-3 h-3" />
      </span>
    </button>
  );
}
