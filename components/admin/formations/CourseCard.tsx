'use client';

import Link from 'next/link';
import {
  AlertCircle,
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  Clock,
  HelpCircle,
  Layers,
  SlidersHorizontal,
} from 'lucide-react';
import { computeCourseRealStats } from '@/lib/core/course-stats';
import type { Course } from '@/lib/core/types';
import {
  getAccentTheme,
  getCourseHealth,
  getStatusBadgeClass,
  isCourseOnLanding,
} from './course-health';
import { isDarkHexColor, normalizeHexColor } from '@/components/shared/CourseArtwork';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Switch } from '@/components/ui/switch';

interface CourseCardProps {
  course: Course;
  onInspect: (course: Course) => void;
  onToggleVisibility: (courseId: string, field: 'isAvailable' | 'showOnLanding') => void;
}

export function CourseCard({
  course,
  onInspect,
  onToggleVisibility,
}: CourseCardProps) {
  const health = getCourseHealth(course);
  const realStats = computeCourseRealStats(course);
  const accent = getAccentTheme(course.accentVariant);
  const coverImage = course.coverImageUrl?.trim() || null;
  const customHex = !coverImage ? normalizeHexColor(course.coverColor) : null;
  const customDark = customHex ? isDarkHexColor(customHex) : false;
  const isAvailable = course.isAvailable !== false;
  const onLanding = isCourseOnLanding(course);

  const healthBarColor =
    health.level === 'ready'
      ? 'bg-[#1D9A56]'
      : health.level === 'warning'
        ? 'bg-[#D97706]'
        : 'bg-[#A8A29E]';

  return (
    <article className="group flex flex-col rounded-2xl bg-white border border-[#E8E5DE] hover:border-[#D3CEC3] hover:shadow-[0_12px_32px_-16px_rgba(20,20,19,0.14)] transition-all duration-200 overflow-hidden">
      {/* Editorial Cover Banner */}
      <button
        type="button"
        onClick={() => onInspect(course)}
        className={`w-full text-left p-5 ${
          coverImage
            ? 'bg-[#141413] text-white'
            : customHex
              ? customDark
                ? 'text-white'
                : 'text-[#141413]'
              : accent.banner
        } relative overflow-hidden cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5218]`}
        style={customHex ? { backgroundColor: customHex } : undefined}
      >
        {coverImage && (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={coverImage}
              alt=""
              className="absolute inset-0 w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
            />
            <div
              className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/45 to-black/25 pointer-events-none"
              aria-hidden="true"
            />
          </>
        )}
        <div className="relative z-10 flex items-start justify-between gap-3">
          <div
            className={`w-11 h-11 rounded-xl border flex items-center justify-center font-mono text-xs font-extrabold tracking-tight shrink-0 ${
              coverImage
                ? 'bg-black/45 text-white border-white/25 backdrop-blur-xs'
                : customHex
                  ? customDark
                    ? 'bg-white/15 text-white border-white/25'
                    : 'bg-[#141413]/10 text-[#141413] border-[#141413]/20'
                  : accent.iconBg
            }`}
          >
            {course.iconText || course.technology.slice(0, 2).toUpperCase()}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-1.5">
            <Badge
              variant="outline"
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold h-auto border ${getStatusBadgeClass(course.status)}`}
            >
              {course.status}
            </Badge>
            {course.isNew && (
              <Badge className="rounded-full px-2 py-0.5 text-[10px] font-bold h-auto bg-[#FF5218] text-white">
                Nouveau
              </Badge>
            )}
          </div>
        </div>

        <div className="relative z-10 mt-4 space-y-1">
          <p
            className={`text-[11px] font-semibold uppercase tracking-[0.08em] ${
              coverImage
                ? 'text-white/85'
                : customHex
                  ? customDark
                    ? 'text-white/80'
                    : 'text-[#141413]/75'
                  : accent.subText
            }`}
          >
            {course.domain} · {course.technology}
          </p>
          <h2 className="text-[17px] leading-snug font-extrabold line-clamp-2">
            {course.title}
          </h2>
        </div>
      </button>

      {/* Body */}
      <div className="flex-1 flex flex-col p-5 space-y-5">
        <div className="space-y-3">
          <p className="text-[13px] leading-relaxed text-[#5F5C56] line-clamp-2 min-h-[42px]">
            {course.subtitle || `Parcours structuré autour de ${course.technology}.`}
          </p>

          <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-[#57534E]">
            <span className="px-2.5 py-1 rounded-lg bg-[#F7F5F0] border border-[#ECE8E0]">
              {course.level}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-[#F7F5F0] border border-[#ECE8E0]">
              {realStats.formatLabel}
            </span>
            {realStats.totalDuration && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F7F5F0] border border-[#ECE8E0]">
                <Clock className="w-3 h-3 text-[#8C877E]" />
                {realStats.totalDuration}
              </span>
            )}
          </div>
        </div>

        {/* Content Metrics + Price */}
        <div className="grid grid-cols-3 gap-2 rounded-xl bg-[#FAF8F5] border border-[#EFECE6] p-3">
          <div className="space-y-0.5">
            <span className="flex items-center gap-1 text-[11px] font-medium text-[#6E6B65]">
              <Layers className="w-3 h-3" />
              Chapitres
            </span>
            <p className="text-sm font-extrabold text-[#141413] tabular-nums">
              {course.chapters.length}
            </p>
          </div>
          <div className="space-y-0.5 border-l border-[#E8E5DE] pl-2.5">
            <span className="flex items-center gap-1 text-[11px] font-medium text-[#6E6B65]">
              <BookOpen className="w-3 h-3" />
              Leçons
            </span>
            <p className="text-sm font-extrabold text-[#141413] tabular-nums">
              {realStats.lessonCount}
            </p>
          </div>
          <div className="space-y-0.5 border-l border-[#E8E5DE] pl-2.5">
            <span className="flex items-center gap-1 text-[11px] font-medium text-[#6E6B65]">
              <HelpCircle className="w-3 h-3" />
              Quiz
            </span>
            <p className="text-sm font-extrabold text-[#141413] tabular-nums">
              {realStats.quizCount}
            </p>
          </div>
        </div>

        {/* Editorial Health Meter */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs">
            <button
              type="button"
              onClick={() => onInspect(course)}
              className="inline-flex items-center gap-1.5 font-semibold text-[#3D3B37] hover:text-[#141413] cursor-pointer"
            >
              {health.level === 'ready' ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-[#1D9A56]" />
              ) : (
                <AlertCircle className="w-3.5 h-3.5 text-[#D97706]" />
              )}
              <span>Santé éditoriale · {health.label}</span>
            </button>
            <span className="font-mono text-xs font-bold text-[#141413] tabular-nums">
              {health.score}%
            </span>
          </div>
          <Progress
            value={health.score}
            trackClassName="h-1.5 bg-[#EFECE6] rounded-full"
            indicatorClassName={`${healthBarColor} rounded-full`}
          />
          {health.missingLabels.length > 0 && (
            <p className="text-[11px] text-[#7D7870] truncate" title={health.missingLabels.join(', ')}>
              Manque : {health.missingLabels.slice(0, 2).join(', ')}
              {health.missingLabels.length > 2 ? ` +${health.missingLabels.length - 2}` : ''}
            </p>
          )}
        </div>

        {/* Tactile Visibility Switches */}
        <div className="grid grid-cols-2 gap-3 pt-1 border-t border-[#F1EFEA]">
          <label className="flex items-center justify-between gap-2 rounded-xl bg-[#FAF8F5] px-3 py-2.5 cursor-pointer select-none">
            <span className="text-xs font-semibold text-[#3D3B37]">Disponible</span>
            <Switch
              size="sm"
              checked={isAvailable}
              onCheckedChange={() => onToggleVisibility(course.id, 'isAvailable')}
              aria-label={`Disponibilité de ${course.title}`}
              className="data-checked:bg-[#1D9A56] data-unchecked:bg-[#D8D4CC]"
            />
          </label>

          <label className="flex items-center justify-between gap-2 rounded-xl bg-[#FAF8F5] px-3 py-2.5 cursor-pointer select-none">
            <span className="text-xs font-semibold text-[#3D3B37]">Accueil</span>
            <Switch
              size="sm"
              checked={onLanding}
              onCheckedChange={() => onToggleVisibility(course.id, 'showOnLanding')}
              aria-label={`Mise en avant sur l'accueil de ${course.title}`}
              className="data-checked:bg-[#FF5218] data-unchecked:bg-[#D8D4CC]"
            />
          </label>
        </div>

        {/* Price + Footer Actions */}
        <div className="mt-auto pt-3 border-t border-[#F1EFEA] flex items-center justify-between gap-3">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#8C877E]">
              Accès à vie
            </p>
            <p className="text-sm font-extrabold font-mono text-[#141413] tabular-nums">
              {course.lifetimePriceFcfa > 0
                ? `${course.lifetimePriceFcfa.toLocaleString('fr-FR')} F`
                : 'Gratuit / 0 F'}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onInspect(course)}
              className="h-9 px-3 rounded-xl border-[#DDD8CE] bg-white hover:bg-[#FAF8F5] text-xs font-semibold text-[#141413] gap-1.5 cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#6E6B65]" />
              <span>Aperçu</span>
            </Button>

            <Button
              nativeButton={false}
              size="sm"
              render={
                <Link
                  href={`/admin/cours/${course.id}`}
                  className="h-9 px-3.5 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold gap-1 inline-flex items-center"
                />
              }
            >
              <span>Studio</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Button>
          </div>
        </div>
      </div>
    </article>
  );
}
