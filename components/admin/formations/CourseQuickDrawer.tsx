'use client';

import Link from 'next/link';
import {
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  Circle,
  Clock,
  Copy,
  ExternalLink,
  HelpCircle,
  Layers,
  Trash2,
} from 'lucide-react';
import type { Course, CourseStatus } from '@/lib/core/types';
import {
  getAccentTheme,
  getCourseHealth,
  getStatusBadgeClass,
  isCourseOnLanding,
} from './course-health';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Separator } from '@/components/ui/separator';
import {
  Sheet,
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

export function CourseQuickDrawer({
  course,
  open,
  onOpenChange,
  onSetStatus,
  onToggleVisibility,
  onDuplicate,
  onRequestDelete,
}: CourseQuickDrawerProps) {
  if (!course) return null;

  const health = getCourseHealth(course);
  const accent = getAccentTheme(course.accentVariant);
  const isAvailable = course.isAvailable !== false;
  const onLanding = isCourseOnLanding(course);

  const healthBarColor =
    health.level === 'ready'
      ? 'bg-[#1D9A56]'
      : health.level === 'warning'
        ? 'bg-[#D97706]'
        : 'bg-[#A8A29E]';

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-full sm:max-w-[500px] p-0 bg-[#FAF8F5] border-l border-[#E8E5DE] flex flex-col gap-0 overflow-hidden"
      >
        {/* Top Editorial Banner */}
        <div className={`p-6 pr-12 ${accent.banner} shrink-0`}>
          <div className="flex items-center gap-3">
            <div
              className={`w-11 h-11 rounded-xl border flex items-center justify-center font-mono text-xs font-extrabold shrink-0 ${accent.iconBg}`}
            >
              {course.iconText || course.technology.slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0">
              <p className={`text-[11px] font-semibold uppercase tracking-[0.08em] truncate ${accent.subText}`}>
                {course.domain} · {course.technology}
              </p>
              <div className="flex items-center gap-2 mt-1">
                <Badge
                  variant="outline"
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold h-auto border ${getStatusBadgeClass(course.status)}`}
                >
                  {course.status}
                </Badge>
                <span className={`text-xs font-mono truncate ${accent.subText}`}>
                  /{course.slug}
                </span>
              </div>
            </div>
          </div>

          <SheetHeader className="p-0 mt-4 space-y-1.5">
            <SheetTitle className="text-xl font-extrabold leading-snug text-current">
              {course.title}
            </SheetTitle>
            <SheetDescription className={`text-[13px] leading-relaxed ${accent.subText}`}>
              {course.subtitle || 'Inspecte le programme, la qualité éditoriale et la diffusion.'}
            </SheetDescription>
          </SheetHeader>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Key Stats */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="rounded-xl bg-white border border-[#E8E5DE] p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#8C877E]">
                Prix à vie
              </p>
              <p className="mt-1 text-sm font-extrabold font-mono text-[#141413] tabular-nums">
                {course.lifetimePriceFcfa > 0
                  ? `${course.lifetimePriceFcfa.toLocaleString('fr-FR')} F`
                  : '0 F'}
              </p>
            </div>
            <div className="rounded-xl bg-white border border-[#E8E5DE] p-3">
              <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-[#8C877E]">
                <Layers className="w-3 h-3" /> Chap.
              </p>
              <p className="mt-1 text-sm font-extrabold text-[#141413] tabular-nums">
                {course.chapters.length}
              </p>
            </div>
            <div className="rounded-xl bg-white border border-[#E8E5DE] p-3">
              <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-[#8C877E]">
                <BookOpen className="w-3 h-3" /> Leçons
              </p>
              <p className="mt-1 text-sm font-extrabold text-[#141413] tabular-nums">
                {course.lessonCount}
              </p>
            </div>
            <div className="rounded-xl bg-white border border-[#E8E5DE] p-3">
              <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-[#8C877E]">
                <HelpCircle className="w-3 h-3" /> Quiz
              </p>
              <p className="mt-1 text-sm font-extrabold text-[#141413] tabular-nums">
                {course.quizCount}
              </p>
            </div>
          </div>

          {/* Direct Publication & Visibility Controls */}
          <section className="rounded-2xl bg-white border border-[#E8E5DE] p-4 space-y-3">
            <h3 className="text-xs font-extrabold uppercase tracking-[0.08em] text-[#6E6B65]">
              Pilotage de la diffusion
            </h3>

            <div className="space-y-2 py-1">
              <div>
                <p className="text-sm font-bold text-[#141413]">Statut de diffusion</p>
                <p className="text-xs text-[#6E6B65]">
                  {course.status === 'Publié'
                    ? 'Visible et accessible dans le catalogue.'
                    : course.status === 'Bientôt'
                      ? 'Affichée comme bientôt disponible (achat bloqué).'
                      : 'Masquée en brouillon.'}
                </p>
              </div>
              <div className="grid grid-cols-3 gap-1.5 bg-[#F3F0EA] p-1 rounded-xl">
                {(['Brouillon', 'Bientôt', 'Publié'] as const).map((statusOption) => {
                  const active = course.status === statusOption;
                  return (
                    <button
                      key={statusOption}
                      type="button"
                      onClick={() => onSetStatus(course.id, statusOption)}
                      className={`h-8 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        active
                          ? statusOption === 'Publié'
                            ? 'bg-[#1D9A56] text-white shadow-xs'
                            : statusOption === 'Bientôt'
                              ? 'bg-[#FF5218] text-white shadow-xs'
                              : 'bg-[#141413] text-white shadow-xs'
                          : 'text-[#6E6B65] hover:text-[#141413]'
                      }`}
                    >
                      {statusOption}
                    </button>
                  );
                })}
              </div>
            </div>

            <Separator className="bg-[#F1EFEA]" />

            <label className="flex items-center justify-between gap-4 py-1.5 cursor-pointer">
              <div>
                <p className="text-sm font-bold text-[#141413]">Inscriptions disponibles</p>
                <p className="text-xs text-[#6E6B65]">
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

            <Separator className="bg-[#F1EFEA]" />

            <label className="flex items-center justify-between gap-4 py-1.5 cursor-pointer">
              <div>
                <p className="text-sm font-bold text-[#141413]">Mise en avant accueil</p>
                <p className="text-xs text-[#6E6B65]">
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

          {/* Editorial Quality Checklist */}
          <section className="rounded-2xl bg-white border border-[#E8E5DE] p-4 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-extrabold uppercase tracking-[0.08em] text-[#6E6B65]">
                  Santé éditoriale
                </h3>
                <p className="text-xs text-[#57534E] mt-0.5">
                  {health.passedCount}/{health.totalCount} critères validés · {health.label}
                </p>
              </div>
              <span className="text-lg font-extrabold font-mono text-[#141413] tabular-nums">
                {health.score}%
              </span>
            </div>

            <Progress
              value={health.score}
              trackClassName="h-2 bg-[#EFECE6] rounded-full"
              indicatorClassName={`${healthBarColor} rounded-full`}
            />

            <ul className="space-y-2">
              {health.checks.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-3 text-xs rounded-xl bg-[#FAF8F5] px-3 py-2"
                >
                  <span className="flex items-center gap-2 font-semibold text-[#141413]">
                    {item.passed ? (
                      <CheckCircle2 className="w-4 h-4 text-[#1D9A56] shrink-0" />
                    ) : (
                      <Circle className="w-4 h-4 text-[#D97706] shrink-0" />
                    )}
                    {item.label}
                  </span>
                  <span className={`text-[11px] shrink-0 ${item.passed ? 'text-[#6E6B65]' : 'text-[#B45309] font-medium'}`}>
                    {item.hint}
                  </span>
                </li>
              ))}
            </ul>
          </section>

          {/* Curriculum Preview */}
          <section className="rounded-2xl bg-white border border-[#E8E5DE] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-extrabold uppercase tracking-[0.08em] text-[#6E6B65]">
                Aperçu du programme
              </h3>
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#6E6B65]">
                <Clock className="w-3 h-3" />
                {course.totalDuration || 'Durée n/c'}
              </span>
            </div>

            {course.chapters.length === 0 ? (
              <p className="text-xs text-[#6E6B65] py-3 text-center bg-[#FAF8F5] rounded-xl">
                Aucun chapitre créé pour le moment. Ouvre le studio pour structurer le cours.
              </p>
            ) : (
              <ol className="space-y-2">
                {course.chapters.map((chapter, idx) => {
                  const previewCount = chapter.lessons.filter((l) => l.previewRank === 1).length;
                  return (
                    <li
                      key={chapter.id}
                      className="flex items-start justify-between gap-3 rounded-xl bg-[#FAF8F5] px-3.5 py-2.5 border border-[#EFECE6]"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#141413] truncate">
                          <span className="text-[#8C877E] font-mono mr-1.5">
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          {chapter.title}
                        </p>
                        <p className="text-[11px] text-[#6E6B65] mt-0.5">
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
                  className="h-10 rounded-xl border-[#DDD8CE] bg-white hover:bg-[#F3F1EC] text-xs font-semibold text-[#141413] gap-2 inline-flex items-center justify-center"
                />
              }
            >
              <ExternalLink className="w-3.5 h-3.5 text-[#6E6B65]" />
              <span>Fiche publique</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              onClick={() => onDuplicate(course.id)}
              className="h-10 rounded-xl border-[#DDD8CE] bg-white hover:bg-[#F3F1EC] text-xs font-semibold text-[#141413] gap-2 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5 text-[#6E6B65]" />
              <span>Dupliquer</span>
            </Button>
          </section>
        </div>

        {/* Sticky Footer */}
        <SheetFooter className="p-4 bg-white border-t border-[#E8E5DE] flex-row items-center gap-2.5">
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              onOpenChange(false);
              onRequestDelete({ id: course.id, title: course.title });
            }}
            className="h-11 px-3.5 rounded-xl text-[#D9383A] hover:bg-[#FEECEE] hover:text-[#B91C1C] text-xs font-bold gap-1.5 cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
            <span>Supprimer</span>
          </Button>

          <Button
            nativeButton={false}
            render={
              <Link
                href={`/admin/cours/${course.id}`}
                className="flex-1 h-11 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-sm font-bold gap-1.5 inline-flex items-center justify-center"
              />
            }
          >
            <span>Ouvrir le studio</span>
            <ArrowUpRight className="w-4 h-4" />
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
