'use client';

import Link from 'next/link';
import { ArrowLeft, BookOpen, Check } from 'lucide-react';
import { BrandLogo } from '@/components/shared/BrandLogo';
import { getShortFiliere, getShortUniversity } from './auth-constants';

interface AuthEditorialPanelProps {
  mode: 'register' | 'login';
  previewInitials: string;
  previewName: string;
  previewEmail: string;
  goal: string;
  isStudent: boolean;
  university: string;
  filiere: string;
  level: 'L1' | 'L2' | 'L3';
  semester: 'S1' | 'S2' | 'S3' | 'S4' | 'S5';
}

export function AuthEditorialPanel({
  mode,
  previewInitials,
  previewName,
  previewEmail,
  goal,
  isStudent,
  university,
  filiere,
  level,
  semester,
}: AuthEditorialPanelProps) {
  return (
    <aside className="hidden lg:flex lg:col-span-5 bg-[#141413] text-white p-10 xl:p-12 flex-col justify-between relative overflow-hidden">
      <div
        className="absolute -right-20 -top-20 w-56 h-56 rounded-full bg-[#FF5218]/20 pointer-events-none"
        aria-hidden="true"
      />
      <div
        className="absolute left-0 bottom-0 w-full h-1.5 bg-[#FF5218] pointer-events-none"
        aria-hidden="true"
      />

      <div className="relative z-10 flex items-center justify-between gap-4">
        <BrandLogo theme="dark" />
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#A6A199] hover:text-white transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5218] rounded-md px-1.5 py-1"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Accueil</span>
        </Link>
      </div>

      <div className="relative z-10 space-y-8 my-auto py-8">
        <div className="space-y-3">
          <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-[#FF7A4D]">
            {mode === 'register' ? 'Inscription gratuite · Sans carte' : 'Espace apprenant & UNCHK'}
          </p>
          <h2 className="text-3xl xl:text-[34px] font-extrabold leading-[1.12] tracking-tight text-balance">
            {mode === 'register' ? (
              <>
                Le déclic qui lance ta carrière <span className="text-[#FCE068]">tech</span>
                <span className="text-[#FF5218]">.</span>
              </>
            ) : (
              <>
                Reprends ton parcours là où tu l&apos;as laissé
                <span className="text-[#FF5218]">.</span>
              </>
            )}
          </h2>
        </div>

        <div className="rounded-2xl bg-[#1D1C1A] border border-[#2E2C29] p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-xl bg-[#FF5218] text-white font-extrabold text-sm flex items-center justify-center shrink-0 tabular-nums">
                {mode === 'register' ? previewInitials : 'LN'}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-white truncate">
                  {mode === 'register' ? previewName : 'Ton espace Learnity'}
                </p>
                <p className="text-xs text-[#A6A199] truncate">
                  {mode === 'register' ? previewEmail : 'Progression synchronisée'}
                </p>
              </div>
            </div>
            <span className="font-mono text-[11px] font-semibold text-[#FCE068] whitespace-nowrap shrink-0 tabular-nums">
              {mode === 'register' ? 'JOUR 1' : 'ACTIF'}
            </span>
          </div>

          <div className="border-t border-[#2E2C29] pt-3.5 grid grid-cols-2 gap-3 text-xs">
            <div className="space-y-1">
              <span className="block text-[11px] text-[#A6A199]">Objectif</span>
              <span className="block font-semibold text-white truncate">
                {mode === 'register' ? goal : 'Cours & Quiz'}
              </span>
            </div>
            <div className="space-y-1">
              <span className="block text-[11px] text-[#A6A199]">Parcours</span>
              <span className="block font-mono font-semibold text-[#E8E5DE] truncate tabular-nums">
                {mode === 'register'
                  ? isStudent
                    ? `${getShortUniversity(university)} · ${getShortFiliere(filiere)} · ${level} ${semester}`
                    : 'Apprenant indépendant'
                  : 'Web · Mobile · UNCHK'}
              </span>
            </div>
          </div>
        </div>

        <ul className="space-y-3 text-sm text-[#D8D4CC]">
          <li className="flex items-start gap-3">
            <Check className="w-4 h-4 text-[#FF5218] shrink-0 mt-0.5" />
            <span>3 leçons gratuites débloquées immédiatement dans chaque formation</span>
          </li>
          <li className="flex items-start gap-3">
            <Check className="w-4 h-4 text-[#FF5218] shrink-0 mt-0.5" />
            <span>Extraits de code prêts à copier, exercices pratiques et quiz corrigés</span>
          </li>
          <li className="flex items-start gap-3">
            <BookOpen className="w-4 h-4 text-[#FCE068] shrink-0 mt-0.5" />
            <span>Fiches UE, annales et lives dédiés au renforcement UNCHK</span>
          </li>
        </ul>
      </div>

      <div className="relative z-10 border-t border-[#2E2C29] pt-5 flex items-center justify-between gap-4 text-xs text-[#A6A199]">
        <span className="font-mono tracking-wide">HTML · JS · React · Flutter · IA</span>
        <span className="whitespace-nowrap shrink-0">Wave &amp; Orange Money</span>
      </div>
    </aside>
  );
}
