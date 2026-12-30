'use client';

import { useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import {
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  Circle,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  HelpCircle,
  Layers,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { Course, CourseStatus } from '@/lib/core/types';
import { useAppState } from '@/components/providers/AppProvider';
import { CourseArtwork } from '@/components/shared/CourseArtwork';
import {
  CourseCoverPicker,
  type CourseCoverValue,
} from './CourseCoverPicker';
import {
  getCourseHealth,
  isCourseOnLanding,
} from './course-health';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Switch } from '@/components/ui/switch';

interface CourseQuickDrawerProps {
  course: Course | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSetStatus: (courseId: string, status: CourseStatus) => void;
  onToggleVisibility: (courseId: string, field: 'isAvailable' | 'showOnLanding') => void;
  onDuplicate: (courseId: string) => void;
  onRequestDelete: (target: { id: string; title: string }) => void;
}

function RadialHealthGauge({
  score,
  level,
}: {
  score: number;
  level: 'ready' | 'warning' | 'draft';
}) {
  const size = 68;
  const stroke = 6;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (Math.max(0, Math.min(100, score)) / 100) * circumference;

  const strokeColor =
    level === 'ready' ? '#1D9A56' : level === 'warning' ? '#F59E0B' : '#A8A29E';

  return (
    <div className="relative flex items-center justify-center shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          className="stroke-[#EDEAE3] dark:stroke-[#3D3934]"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-all duration-500 ease-out"
        />
      </svg>
      <span className="absolute text-sm font-extrabold font-mono text-foreground dark:text-[#EFEAE2] tabular-nums">
        {score}%
      </span>
    </div>
  );
}

export function CourseQuickDrawer({
  course,
  open,
  onOpenChange,
  onSetStatus,
  onToggleVisibility,
  onDuplicate,
  onRequestDelete,
}: CourseQuickDrawerProps) {
  const { setStateDirect } = useAppState();
  const [view, setView] = useState<'control' | 'preview'>('control');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [savingCover, setSavingCover] = useState(false);
  const [coverEdits, setCoverEdits] = useState<Record<string, CourseCoverValue>>({});

  if (!course) return null;

  const baseCover: CourseCoverValue = {
    accentVariant: course.accentVariant,
    iconText: course.iconText || course.technology.slice(0, 2).toUpperCase(),
    coverColor: course.coverColor ?? null,
    coverImageUrl: course.coverImageUrl ?? null,
    coverImageStorageId: course.coverImageStorageId ?? null,
  };
  const draftCover: CourseCoverValue = coverEdits[course.id] ?? baseCover;
  const setDraftCover = (next: CourseCoverValue) => {
    setCoverEdits((prev) => ({ ...prev, [course.id]: next }));
  };

  const isCoverDirty =
    draftCover.accentVariant !== course.accentVariant ||
    (draftCover.iconText.trim() || course.iconText) !== course.iconText ||
    (draftCover.coverColor ?? null) !== (course.coverColor ?? null) ||
    (draftCover.coverImageUrl ?? null) !== (course.coverImageUrl ?? null);

  const handleSaveCover = async () => {
    setSavingCover(true);
    try {
      const res = await fetch('/api/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_course_settings',
          courseId: course.id,
          accentVariant: draftCover.accentVariant,
          iconText: draftCover.iconText.trim() || course.iconText || '</>',
          coverColor: draftCover.coverColor ?? null,
          coverImageUrl: draftCover.coverImageUrl ?? null,
          coverImageStorageId: draftCover.coverImageStorageId ?? null,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setStateDirect(data.state);
        setCoverEdits((prev) => {
          const next = { ...prev };
          delete next[course.id];
          return next;
        });
        toast.success('Apparence de la carte enregistrée.');
      } else {
        const err = await res.json().catch(() => null);
        toast.error(err?.error ?? 'Impossible d’enregistrer le fond de carte.');
      }
    } finally {
      setSavingCover(false);
    }
  };

  const health = getCourseHealth(course);
  const isAvailable = course.isAvailable !== false;
  const onLanding = isCourseOnLanding(course);

  const isPublishedClosed = course.status === 'Publié' && !isAvailable;
  const metaLine =
    course.domain &&
    course.technology &&
    course.domain.trim().toLowerCase() === course.technology.trim().toLowerCase()
      ? course.domain
      : [course.domain, course.technology].filter(Boolean).join(' · ');

  const glowClass =
    course.status === 'Publié' && isAvailable
      ? 'bg-[#1D9A56]/30'
      : isPublishedClosed
        ? 'bg-[#FF5218]/30'
        : course.status === 'Bientôt'
          ? 'bg-[#FCE068]/25'
          : 'bg-white/10';

  const statusPillClass =
    course.status === 'Publié' && isAvailable
      ? 'bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0] dark:bg-[#1D9A56]/20 dark:text-[#86EFAC] dark:border-[#4ADE98]/35'
      : isPublishedClosed
        ? 'bg-[#FFF4EE] text-[#C2410C] border-[#FDBA74] dark:bg-[#FF5218]/20 dark:text-[#FDBA74] dark:border-[#FF8C66]/40'
        : course.status === 'Bientôt'
          ? 'bg-[#FEF9C3] text-[#854D0E] border-[#FDE047] dark:bg-[#FCE068]/20 dark:text-[#FDE047] dark:border-[#FCE068]/35'
          : 'bg-white/15 text-white/90 border-white/20';

  const statusLabel = isPublishedClosed ? 'Publié · Suspendu' : course.status;

  const handleOpenChange = (next: boolean) => {
    if (!next) {
      setConfirmDelete(false);
    }
    onOpenChange(next);
  };

  return (
    <Sheet open={open} onOpenChange={handleOpenChange}>
      <SheetContent
        side="right"
        showCloseButton={false}
        className="w-full sm:max-w-[500px] p-0 bg-background dark:bg-[#211F1D] border-l border-border dark:border-[#3D3934] flex flex-col gap-0 overflow-hidden"
      >
        {/* Atmospheric Status-Reactive Header */}
        <div className="relative bg-[#141413] dark:bg-[#181614] text-white px-4 pt-5 pb-4 sm:px-6 sm:pt-6 sm:pb-5 shrink-0 overflow-hidden border-b border-white/10">
          <div
            className={`absolute -top-20 -right-16 w-56 h-56 rounded-full blur-3xl pointer-events-none transition-colors duration-500 ${glowClass}`}
            aria-hidden="true"
          />

          <SheetClose
            render={
              <button
                type="button"
                aria-label="Fermer le panneau"
                className="absolute top-3.5 right-3.5 sm:top-4 sm:right-4 z-20 w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-white/90 flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5218] active:scale-95 cursor-pointer"
              />
            }
          >
            <X className="w-4 h-4" />
          </SheetClose>

          <div className="relative z-10 flex items-center gap-3 pr-10">
            <div className="w-11 h-11 rounded-xl bg-[#FF5218] text-white border border-white/15 flex items-center justify-center font-mono text-xs font-extrabold shrink-0 shadow-sm">
              {course.iconText || course.technology.slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0">
              {metaLine && (
                <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-white/60 truncate">
                  {metaLine}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-1">
                <Badge
                  variant="outline"
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold h-auto border ${statusPillClass}`}
                >
                  {statusLabel}
                </Badge>
                <span className="text-[11px] font-mono text-white/55 truncate max-w-[190px] sm:max-w-[260px]">
                  /{course.slug}
                </span>
              </div>
            </div>
          </div>

          <SheetHeader className="relative z-10 p-0 mt-3.5 space-y-1">
            <SheetTitle className="text-lg sm:text-xl font-extrabold leading-snug text-white">
              {course.title}
            </SheetTitle>
            <SheetDescription className="text-[13px] leading-relaxed text-white/70 line-clamp-2">
              {course.subtitle || 'Inspecte le programme, la qualité éditoriale et la diffusion.'}
            </SheetDescription>
          </SheetHeader>

          {/* Compact Header Metrics Ribbon */}
          <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 mt-3.5 pt-3 border-t border-white/10 text-[11px] font-semibold text-white/75 tabular-nums">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <Layers className="w-3.5 h-3.5 text-[#FF8C66] shrink-0" />
                {course.chapters.length} chap.
              </span>
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <BookOpen className="w-3.5 h-3.5 text-[#FF8C66] shrink-0" />
                {course.lessonCount} leçons
              </span>
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <HelpCircle className="w-3.5 h-3.5 text-[#FF8C66] shrink-0" />
                {course.quizCount} quiz
              </span>
            </div>
            <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[#FCE068]/15 border border-[#FCE068]/30 font-mono text-[11px] font-bold text-[#FCE068] whitespace-nowrap">
              {course.lifetimePriceFcfa > 0
                ? `${course.lifetimePriceFcfa.toLocaleString('fr-FR')} F`
                : 'Gratuit'}
            </span>
          </div>

          {/* Live View Switcher: Control / Preview */}
          <div className="relative z-10 grid grid-cols-2 gap-1 bg-white/10 p-1 rounded-xl mt-3.5 border border-white/10">
            <button
              type="button"
              onClick={() => setView('control')}
              className={`h-8 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5218] active:scale-[0.98] cursor-pointer ${
                view === 'control'
                  ? 'bg-white text-foreground dark:bg-[#EFEAE2] dark:text-[#1A1817] shadow-xs'
                  : 'text-white/75 hover:text-white hover:bg-white/5'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Contrôle</span>
            </button>
            <button
              type="button"
              onClick={() => setView('preview')}
              className={`h-8 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5218] active:scale-[0.98] cursor-pointer ${
                view === 'preview'
                  ? 'bg-white text-foreground dark:bg-[#EFEAE2] dark:text-[#1A1817] shadow-xs'
                  : 'text-white/75 hover:text-white hover:bg-white/5'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Aperçu carte</span>
            </button>
          </div>
        </div>

        {/* Scrollable Content (hidden scrollbar) */}
        <div className="flex-1 overflow-y-auto no-scrollbar p-4 sm:p-6 space-y-4 sm:space-y-5">
          {view === 'preview' ? (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-xs font-bold text-muted-foreground dark:text-[#A69F95]">
                <Sparkles className="w-3.5 h-3.5 text-[#FF5218] shrink-0" />
                <span>Rendu en direct côté catalogue apprenant</span>
              </div>

              <div className="rounded-2xl bg-white dark:bg-[#2A2724] border border-border dark:border-[#3D3934] overflow-hidden shadow-sm max-w-sm mx-auto">
                <div className="relative">
                  <CourseArtwork
                    variant={draftCover.accentVariant}
                    iconText={draftCover.iconText || course.technology.slice(0, 2).toUpperCase()}
                    coverColor={draftCover.coverColor ?? undefined}
                    coverImageUrl={draftCover.coverImageUrl ?? undefined}
                    alt={course.title}
                    bottomBadge={
                      course.status === 'Bientôt' ? 'BIENTÔT' : course.technology.toUpperCase()
                    }
                    heightClass="h-40"
                  />
                  <div className="absolute top-3 left-3 z-10 flex flex-wrap gap-1.5">
                    {course.status === 'Bientôt' && (
                      <Badge className="bg-[#141413] text-[#FCE068] text-[10px] font-bold border-0">
                        Bientôt
                      </Badge>
                    )}
                    {isPublishedClosed && (
                      <Badge className="bg-[#FF5218] text-white text-[10px] font-bold border-0">
                        Inscriptions fermées
                      </Badge>
                    )}
                    {onLanding && (
                      <Badge className="bg-white/95 text-foreground text-[10px] font-bold border border-border">
                        À la une
                      </Badge>
                    )}
                  </div>
                </div>
                <div className="p-5 space-y-3">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-muted-foreground">
                    <span>{course.technology}</span>
                    <span>{course.level}</span>
                  </div>
                  <h3 className="text-base font-extrabold text-foreground leading-snug">
                    {course.title}
                  </h3>
                  <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
                    {course.subtitle || 'Formation pratique Learnity avec projets concrets.'}
                  </p>
                  <div className="flex items-center justify-between pt-3 border-t border-border text-xs font-bold">
                    <span className="text-muted-foreground font-medium">
                      {course.lessonCount} leçons · {course.totalDuration || '—'}
                    </span>
                    <span className="font-mono text-foreground">
                      {course.lifetimePriceFcfa > 0
                        ? `${course.lifetimePriceFcfa.toLocaleString('fr-FR')} F`
                        : 'Gratuit'}
                    </span>
                  </div>
                </div>
              </div>

              <section className="rounded-2xl bg-white dark:bg-[#2A2724] border border-border dark:border-[#3D3934] p-3.5 sm:p-4 space-y-3.5 shadow-[0_1px_2px_rgba(20,20,19,0.03)]">
                <CourseCoverPicker
                  key={course.id}
                  value={draftCover}
                  onChange={setDraftCover}
                  technologyBadge={course.technology}
                  courseTitle={course.title}
                  showPreview={false}
                />

                {isCoverDirty && (
                  <Button
                    type="button"
                    disabled={savingCover}
                    onClick={() => void handleSaveCover()}
                    className="w-full h-10 rounded-xl bg-[#141413] hover:bg-[#FF5218] text-white dark:bg-[#EFEAE2] dark:text-[#1A1817] dark:hover:bg-[#FF5218] dark:hover:text-white text-xs font-bold cursor-pointer transition-colors active:scale-[0.98]"
                  >
                    {savingCover ? 'Enregistrement…' : 'Appliquer ce fond de carte'}
                  </Button>
                )}
              </section>
            </div>
          ) : (
            <>
              {/* Direct Publication & Visibility Controls */}
              <section className="rounded-2xl bg-white border border-border p-4 space-y-3.5 shadow-[0_1px_2px_rgba(20,20,19,0.03)]">
                <h3 className="text-[11px] font-extrabold uppercase tracking-[0.09em] text-muted-foreground">
                  Pilotage de la diffusion
                </h3>

                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-foreground">Statut de diffusion</p>
                      <p className="text-xs text-muted-foreground">
                        {course.status === 'Publié' && isAvailable
                          ? 'Visible et ouverte aux inscriptions dans le catalogue.'
                          : isPublishedClosed
                            ? 'Visible au catalogue, mais les inscriptions sont fermées.'
                            : course.status === 'Bientôt'
                              ? 'Affichée comme bientôt disponible (achat bloqué).'
                              : 'Masquée en brouillon.'}
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 bg-muted dark:bg-[#1D1B19] border border-transparent dark:border-[#3D3934] p-1 rounded-xl">
                    {(['Brouillon', 'Bientôt', 'Publié'] as const).map((statusOption) => {
                      const active = course.status === statusOption;
                      return (
                        <button
                          key={statusOption}
                          type="button"
                          onClick={() => onSetStatus(course.id, statusOption)}
                          className={`h-8 rounded-lg text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5218] active:scale-[0.98] cursor-pointer ${
                            active
                              ? statusOption === 'Publié'
                                ? 'bg-[#1D9A56] text-white shadow-xs'
                                : statusOption === 'Bientôt'
                                  ? 'bg-[#FF5218] text-white shadow-xs'
                                  : 'bg-[#141413] text-white dark:bg-[#EFEAE2] dark:text-[#1A1817] shadow-xs'
                              : 'text-muted-foreground dark:text-[#A69F95] hover:text-foreground dark:hover:text-[#EFEAE2]'
                          }`}
                        >
                          {statusOption}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <Separator className="bg-muted" />

                <label className="flex items-center justify-between gap-4 py-1 cursor-pointer">
                  <div>
                    <p className="text-sm font-bold text-foreground">Inscriptions disponibles</p>
                    <p className="text-xs text-muted-foreground">
                      {isAvailable
                        ? 'Les apprenants peuvent s’inscrire.'
                        : 'Accès temporairement suspendu.'}
                    </p>
                  </div>
                  <Switch
                    checked={isAvailable}
                    onCheckedChange={() => onToggleVisibility(course.id, 'isAvailable')}
                    className="data-checked:bg-[#1D9A56] data-unchecked:bg-[#D8D4CC]"
                  />
                </label>

                <Separator className="bg-muted" />

                <label className="flex items-center justify-between gap-4 py-1 cursor-pointer">
                  <div>
                    <p className="text-sm font-bold text-foreground">Mise en avant accueil</p>
                    <p className="text-xs text-muted-foreground">
                      {onLanding
                        ? 'Affichée sur la page d’accueil publique.'
                        : 'Non mise en avant sur l’accueil.'}
                    </p>
                  </div>
                  <Switch
                    checked={onLanding}
                    onCheckedChange={() => onToggleVisibility(course.id, 'showOnLanding')}
                    className="data-checked:bg-[#FF5218] data-unchecked:bg-[#D8D4CC]"
                  />
                </label>
              </section>

              {/* Editorial Health Ring + Compact Pills */}
              <section className="rounded-2xl bg-white border border-border p-4 space-y-4 shadow-[0_1px_2px_rgba(20,20,19,0.03)]">
                <div className="flex items-center justify-between gap-4">
                  <div className="space-y-1">
                    <h3 className="text-[11px] font-extrabold uppercase tracking-[0.09em] text-muted-foreground">
                      Santé éditoriale
                    </h3>
                    <p className="text-sm font-extrabold text-foreground">
                      {health.label}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {health.passedCount} / {health.totalCount} critères validés
                    </p>
                  </div>
                  <RadialHealthGauge score={health.score} level={health.level} />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {health.checks.map((item) => (
                    <div
                      key={item.id}
                      className={`flex items-start gap-2 rounded-xl px-3 py-2 border text-xs ${
                        item.passed
                          ? 'bg-[#F8FAF8] border-[#E3ECE5]'
                          : 'bg-[#FFF9F0] border-[#F6DFB8]'
                      }`}
                    >
                      {item.passed ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#1D9A56] shrink-0 mt-0.5" />
                      ) : (
                        <Circle className="w-3.5 h-3.5 text-[#D97706] shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <p className="font-bold text-foreground truncate">{item.label}</p>
                        <p
                          className={`text-[10px] truncate ${
                            item.passed ? 'text-muted-foreground' : 'text-[#B45309] font-semibold'
                          }`}
                        >
                          {item.hint}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              {/* Curriculum Preview */}
              <section className="rounded-2xl bg-white border border-border p-4 space-y-3 shadow-[0_1px_2px_rgba(20,20,19,0.03)]">
                <div className="flex items-center justify-between">
                  <h3 className="text-[11px] font-extrabold uppercase tracking-[0.09em] text-muted-foreground">
                    Aperçu du programme
                  </h3>
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted-foreground">
                    <Clock className="w-3 h-3" />
                    {course.totalDuration || 'Durée n/c'}
                  </span>
                </div>

                {course.chapters.length === 0 ? (
                  <p className="text-xs text-muted-foreground py-3 text-center bg-background rounded-xl">
                    Aucun chapitre créé pour le moment. Ouvre le studio pour structurer le cours.
                  </p>
                ) : (
                  <ol className="space-y-2">
                    {course.chapters.map((chapter, idx) => {
                      const previewCount = chapter.lessons.filter((l) => l.previewRank === 1).length;
                      return (
                        <li
                          key={chapter.id}
                          className="flex items-start justify-between gap-3 rounded-xl bg-background px-3.5 py-2.5 border border-border"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-foreground truncate">
                              <span className="text-[#8C877E] font-mono mr-1.5">
                                {String(idx + 1).padStart(2, '0')}
                              </span>
                              {chapter.title}
                            </p>
                            <p className="text-[11px] text-muted-foreground mt-0.5">
                              {chapter.lessons.length} leçon{chapter.lessons.length > 1 ? 's' : ''}
                              {previewCount > 0 ? ' · Aperçu gratuit' : ''}
                            </p>
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                )}
              </section>

              {/* Secondary Management Actions */}
              <section className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <Button
                  nativeButton={false}
                  variant="outline"
                  render={
                    <Link
                      href={`/cours/${course.slug}`}
                      className="h-10 rounded-xl border-input bg-white hover:bg-muted text-xs font-semibold text-foreground gap-2 inline-flex items-center justify-center"
                    />
                  }
                >
                  <ExternalLink className="w-3.5 h-3.5 text-muted-foreground" />
                  <span>Fiche publique</span>
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  onClick={() => onDuplicate(course.id)}
                  className="h-10 rounded-xl border-input bg-white hover:bg-muted text-xs font-semibold text-foreground gap-2 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5 text-muted-foreground" />
                  <span>Dupliquer</span>
                </Button>
              </section>
            </>
          )}
        </div>

        {/* Frosted Sticky Footer */}
        <SheetFooter className="px-4 pt-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] bg-white/90 dark:bg-[#1A1817]/95 backdrop-blur-md border-t border-border dark:border-[#3D3934] flex-row items-center gap-2.5 shrink-0">
          {confirmDelete ? (
            <div className="flex items-center gap-1.5 shrink-0">
              <Button
                type="button"
                variant="outline"
                onClick={() => setConfirmDelete(false)}
                className="h-11 px-3 rounded-xl border-input dark:border-[#4C4741] dark:bg-[#2A2724] text-xs font-bold text-foreground dark:text-[#EFEAE2] dark:hover:bg-[#383430] active:scale-[0.98] cursor-pointer"
              >
                Annuler
              </Button>
              <Button
                type="button"
                onClick={() => {
                  setConfirmDelete(false);
                  handleOpenChange(false);
                  onRequestDelete({ id: course.id, title: course.title });
                }}
                className="h-11 px-3.5 rounded-xl bg-[#D9383A] hover:bg-[#B91C1C] text-white text-xs font-bold active:scale-[0.98] cursor-pointer"
              >
                Confirmer
              </Button>
            </div>
          ) : (
            <Button
              type="button"
              variant="ghost"
              onClick={() => setConfirmDelete(true)}
              className="h-11 px-3 rounded-xl text-[#D9383A] dark:text-[#FCA5A5] hover:bg-[#FEECEE] dark:hover:bg-[#E55353]/20 hover:text-[#B91C1C] dark:hover:text-[#FECACA] text-xs font-bold gap-1.5 shrink-0 active:scale-[0.98] cursor-pointer"
            >
              <Trash2 className="w-4 h-4 shrink-0" />
              <span>Supprimer</span>
            </Button>
          )}

          <Button
            nativeButton={false}
            render={
              <Link
                href={`/admin/cours/${course.id}`}
                className="flex-1 min-w-0 h-11 px-4 rounded-xl bg-[#141413] hover:bg-[#FF5218] text-white dark:bg-[#EFEAE2] dark:text-[#1A1817] dark:hover:bg-[#FF5218] dark:hover:text-white text-sm font-bold gap-1.5 inline-flex items-center justify-center whitespace-nowrap transition-colors active:scale-[0.98]"
              />
            }
          >
            <span className="truncate">Ouvrir le studio</span>
            <ArrowUpRight className="w-4 h-4 shrink-0" />
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
