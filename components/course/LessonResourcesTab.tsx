'use client';

import Link from 'next/link';
import { Download, FileText } from 'lucide-react';
import { formatFcfa, getPlanMonthlyPrice } from '@/lib/core/plans';
import type { Lesson, Plan } from '@/lib/core/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

interface LessonResourcesTabProps {
  courseId: string;
  canDownloadResources: boolean;
  lesson: Lesson;
  premiumMonthlyPlan?: Plan | null;
  premiumRefPlan?: Plan | null;
}

export function LessonResourcesTab({
  courseId,
  canDownloadResources,
  lesson,
  premiumMonthlyPlan,
  premiumRefPlan,
}: LessonResourcesTabProps) {
  if (!canDownloadResources) {
    return (
      <Card className="rounded-2xl bg-[#141413] text-white border-0 ring-0 py-0 shadow-none">
        <CardContent className="p-6 space-y-3">
          <p className="text-sm font-bold">
            Les supports PDF et le code source sont inclus dans Premium
          </p>
          <p className="text-xs text-[#A6A199]">
            {premiumRefPlan
              ? `Débloque tous les PDF, fiches mémo et archives .zip dès ${formatFcfa(getPlanMonthlyPrice(premiumRefPlan))} / mois.`
              : 'Débloque tous les PDF, fiches mémo et archives .zip avec Premium.'}
          </p>
          <Button
            nativeButton={false}
            render={
              <Link
                href={`/paiement?plan=${premiumMonthlyPlan?.id ?? 'premium_monthly'}`}
                className="px-4 h-9 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold"
              />
            }
          >
            Passer Premium
          </Button>
        </CardContent>
      </Card>
    );
  }

  const resources = lesson.resources ?? [];
  if (resources.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Aucun fichier complémentaire pour cette leçon.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      {resources.map((res) => (
        <Card
          key={res.id}
          className="rounded-2xl border border-border ring-0 py-0 shadow-none"
        >
          <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
            <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
              <span className="w-10 h-10 rounded-xl bg-muted flex items-center justify-center text-foreground shrink-0">
                <FileText className="w-4 h-4" />
              </span>
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-bold text-foreground break-words">{res.title}</p>
                  <Badge
                    variant="secondary"
                    className="px-1.5 py-0.5 rounded bg-[#FFEFE8] text-[#D94312] text-[10px] font-bold uppercase h-auto shrink-0"
                  >
                    {res.type === 'code' ? 'CODE' : res.type}
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground break-words">
                  {res.fileName} · {res.size}
                </p>
              </div>
            </div>
            <Button
              nativeButton={false}
              variant="outline"
              render={
                <a
                  href={`/api/resources?courseId=${encodeURIComponent(
                    courseId
                  )}&lessonId=${encodeURIComponent(lesson.id)}&resourceId=${encodeURIComponent(
                    res.id
                  )}`}
                  className="w-full sm:w-auto shrink-0 inline-flex items-center justify-center gap-1.5 px-3.5 h-9 rounded-xl border-input hover:border-[#141413] hover:bg-white text-xs font-bold text-foreground"
                />
              }
            >
              <Download className="w-3.5 h-3.5" />
              <span>Télécharger</span>
            </Button>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
