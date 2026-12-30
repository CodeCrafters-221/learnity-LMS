'use client';

import Link from 'next/link';
import { AlertCircle } from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { GOAL_OPTIONS, SEMESTERS_BY_LEVEL, UNIVERSITIES } from './auth-constants';

interface AuthRegisterProfileStepProps {
  previewInitials: string;
  name: string;
  email: string;
  goal: string;
  isStudent: boolean;
  university: string;
  filiere: string;
  availableFilieres: string[];
  level: 'L1' | 'L2' | 'L3';
  semester: 'S1' | 'S2' | 'S3' | 'S4' | 'S5';
  acceptTerms: boolean;
  termsError?: string;
  onEditStep1: () => void;
  onGoalChange: (value: string) => void;
  onIsStudentChange: (value: boolean) => void;
  onUniversityChange: (value: string) => void;
  onFiliereChange: (value: string) => void;
  onLevelChange: (value: 'L1' | 'L2' | 'L3') => void;
  onSemesterChange: (value: 'S1' | 'S2' | 'S3' | 'S4' | 'S5') => void;
  onAcceptTermsChange: (checked: boolean) => void;
}

export function AuthRegisterProfileStep({
  previewInitials,
  name,
  email,
  goal,
  isStudent,
  university,
  filiere,
  availableFilieres,
  level,
  semester,
  acceptTerms,
  termsError,
  onEditStep1,
  onGoalChange,
  onIsStudentChange,
  onUniversityChange,
  onFiliereChange,
  onLevelChange,
  onSemesterChange,
  onAcceptTermsChange,
}: AuthRegisterProfileStepProps) {
  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3 rounded-xl bg-white border border-border px-3.5 py-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-7 h-7 rounded-lg bg-[#141413] text-white text-[11px] font-bold flex items-center justify-center shrink-0 tabular-nums">
            {previewInitials}
          </span>
          <div className="min-w-0">
            <p className="text-xs font-bold text-foreground truncate">{name.trim()}</p>
            <p className="text-[11px] text-muted-foreground truncate">{email.trim()}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onEditStep1}
          className="text-xs font-semibold text-[#D94312] hover:underline whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5218] rounded px-1"
        >
          Modifier
        </button>
      </div>

      <div className="space-y-2">
        <span id="goal-label" className="block text-xs font-semibold text-foreground">
          Mon objectif principal
        </span>
        <div
          role="radiogroup"
          aria-labelledby="goal-label"
          className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
        >
          {GOAL_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const selected = goal === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => {
                  onGoalChange(opt.value);
                  if (opt.value === 'Réussir mes examens UNCHK') {
                    onIsStudentChange(true);
                  }
                }}
                className={`flex items-start gap-2.5 p-3 rounded-xl border text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5218] ${
                  selected
                    ? 'bg-[#FFEFE8] border-[#FF5218] text-foreground'
                    : 'bg-white border-border text-foreground hover:border-[#D8D4CC]'
                }`}
              >
                <span
                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                    selected ? 'bg-[#FF5218] text-white' : 'bg-muted text-[#5C5953]'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-bold leading-snug">{opt.shortLabel}</span>
                  <span className="block text-[11px] text-muted-foreground mt-0.5 leading-snug">
                    {opt.description}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-between gap-4">
          <span className="text-xs font-semibold text-foreground">Tu es étudiant ?</span>
          <Tabs
            value={isStudent ? 'yes' : 'no'}
            onValueChange={(v) => {
              if (v === 'yes' || v === 'no') {
                onIsStudentChange(v === 'yes');
              }
            }}
          >
            <TabsList className="grid grid-cols-2 !h-9 w-[156px] rounded-xl bg-muted p-1">
              <TabsTrigger
                value="yes"
                className="rounded-lg text-xs font-bold text-muted-foreground data-active:bg-white data-active:text-[#141413] data-active:shadow-xs cursor-pointer"
              >
                Oui
              </TabsTrigger>
              <TabsTrigger
                value="no"
                className="rounded-lg text-xs font-bold text-muted-foreground data-active:bg-white data-active:text-[#141413] data-active:shadow-xs cursor-pointer"
              >
                Non
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </div>

        {isStudent && (
          <div className="rounded-2xl bg-white border border-border p-4 space-y-3">
            <div className="space-y-1">
              <Label htmlFor="reg-univ" className="text-[11px] font-semibold text-[#5C5953]">
                Université / établissement
              </Label>
              <Select
                value={university}
                onValueChange={(v) => {
                  if (v !== null) onUniversityChange(v);
                }}
              >
                <SelectTrigger
                  id="reg-univ"
                  className="w-full !h-10 px-3 rounded-xl bg-background border-input text-xs font-medium"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {UNIVERSITIES.map((u) => (
                    <SelectItem key={u} value={u}>
                      {u}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label htmlFor="reg-filiere" className="text-[11px] font-semibold text-[#5C5953]">
                Filière
              </Label>
              <Select
                value={filiere}
                onValueChange={(v) => {
                  if (v !== null) onFiliereChange(v);
                }}
              >
                <SelectTrigger
                  id="reg-filiere"
                  className="w-full !h-10 px-3 rounded-xl bg-background border-input text-xs font-medium"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {availableFilieres.map((f) => (
                    <SelectItem key={f} value={f}>
                      {f}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="reg-niveau" className="text-[11px] font-semibold text-[#5C5953]">
                  Niveau
                </Label>
                <Select
                  value={level}
                  onValueChange={(v) => {
                    if (v === 'L1' || v === 'L2' || v === 'L3') {
                      onLevelChange(v);
                      onSemesterChange(SEMESTERS_BY_LEVEL[v][0]);
                    }
                  }}
                >
                  <SelectTrigger
                    id="reg-niveau"
                    className="w-full !h-10 px-3 rounded-xl bg-background border-input text-xs font-medium"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="L1">Licence 1 (L1)</SelectItem>
                    <SelectItem value="L2">Licence 2 (L2)</SelectItem>
                    <SelectItem value="L3">Licence 3 (L3)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label htmlFor="reg-semestre" className="text-[11px] font-semibold text-[#5C5953]">
                  Semestre
                </Label>
                <Select
                  value={semester}
                  onValueChange={(v) => {
                    if (v === 'S1' || v === 'S2' || v === 'S3' || v === 'S4' || v === 'S5') {
                      onSemesterChange(v);
                    }
                  }}
                >
                  <SelectTrigger
                    id="reg-semestre"
                    className="w-full !h-10 px-3 rounded-xl bg-background border-input text-xs font-medium"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {SEMESTERS_BY_LEVEL[level].map((s) => (
                      <SelectItem key={s} value={s}>
                        Semestre {s.slice(1)} ({s})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <p className="text-[11px] text-muted-foreground">
              Tu pourras modifier ton semestre ou ta filière à tout moment depuis ton profil.
            </p>
          </div>
        )}
      </div>

      <div className="space-y-1.5">
        <div className="flex items-start gap-2.5 text-xs text-[#5C5953]">
          <Checkbox
            id="auth-terms"
            checked={acceptTerms}
            aria-invalid={Boolean(termsError)}
            onCheckedChange={(checked) => onAcceptTermsChange(Boolean(checked))}
            className="mt-0.5 cursor-pointer"
          />
          <Label
            htmlFor="auth-terms"
            className="text-xs font-normal text-[#5C5953] leading-relaxed cursor-pointer block"
          >
            J&apos;accepte les{' '}
            <Link href="/cgu" className="text-[#D94312] font-medium underline underline-offset-2">
              conditions d&apos;utilisation
            </Link>{' '}
            et la{' '}
            <Link
              href="/confidentialite"
              className="text-[#D94312] font-medium underline underline-offset-2"
            >
              politique de confidentialité
            </Link>
            .
          </Label>
        </div>
        {termsError && (
          <p className="flex items-center gap-1.5 text-xs font-medium text-[#D9383A]">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{termsError}</span>
          </p>
        )}
      </div>
    </div>
  );
}
