'use client';

import { Code2, Columns3, Maximize2 } from 'lucide-react';

export type LabLayoutPreset = 'focus' | 'guided' | 'result';

export const LAB_LAYOUT_STORAGE_KEY = 'learnity-studio-layout';

export function readStoredLabLayout(): LabLayoutPreset | null {
  try {
    const saved = window.localStorage.getItem(LAB_LAYOUT_STORAGE_KEY);
    if (saved === 'focus' || saved === 'guided' || saved === 'result') {
      return saved;
    }
  } catch {
    // Ignore storage errors
  }
  return null;
}

export function writeStoredLabLayout(preset: LabLayoutPreset): void {
  try {
    window.localStorage.setItem(LAB_LAYOUT_STORAGE_KEY, preset);
  } catch {
    // Ignore storage errors
  }
}

export interface LabLayoutSwitcherProps {
  value: LabLayoutPreset;
  onChange: (preset: LabLayoutPreset) => void;
}

export function LabLayoutSwitcher({ value, onChange }: LabLayoutSwitcherProps) {
  return (
    <div
      className="hidden lg:inline-flex items-center gap-0.5 p-0.5 h-8 rounded-lg bg-[#1F1E1B] border border-[#2F2D28]"
      role="group"
      aria-label="Mise en page de l’atelier"
    >
      <button
        type="button"
        onClick={() => onChange('focus')}
        className={`h-full px-2 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer ${
          value === 'focus'
            ? 'bg-[#2E2C27] text-white'
            : 'text-[#9C968B] hover:text-white'
        }`}
        title="Focus Code (éditeur plein écran)"
      >
        <Code2 className="w-3 h-3" />
        <span>Focus</span>
      </button>
      <button
        type="button"
        onClick={() => onChange('guided')}
        className={`h-full px-2 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer ${
          value === 'guided'
            ? 'bg-[#2E2C27] text-white'
            : 'text-[#9C968B] hover:text-white'
        }`}
        title="Mode Guidé (Consigne + Code + Aperçu)"
      >
        <Columns3 className="w-3 h-3" />
        <span>Guidé</span>
      </button>
      <button
        type="button"
        onClick={() => onChange('result')}
        className={`h-full px-2 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer ${
          value === 'result'
            ? 'bg-[#2E2C27] text-white'
            : 'text-[#9C968B] hover:text-white'
        }`}
        title="Mode Résultat (Aperçu plein écran)"
      >
        <Maximize2 className="w-3 h-3" />
        <span>Résultat</span>
      </button>
    </div>
  );
}
