'use client';

import Link from 'next/link';
import { ArrowRight, Code2, FolderGit2 } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import type { CodingExercise, GuidedProject } from '@/lib/core/lab-types';

interface LessonRelatedPracticeProps {
  courseSlug: string;
  contextualExercises: CodingExercise[];
  unlockedProjects: GuidedProject[];
  linkedExercisesCount: number;
  linkedProjectsCount: number;
}

export function LessonRelatedPractice({
  courseSlug,
  contextualExercises,
  unlockedProjects,
  linkedExercisesCount,
  linkedProjectsCount,
}: LessonRelatedPracticeProps) {
  const upcomingExercisesCount = Math.max(
    0,
    linkedExercisesCount - contextualExercises.length
  );
  const upcomingProjectsCount = Math.max(
    0,
    linkedProjectsCount - unlockedProjects.length
  );

  const upcomingParts: string[] = [];
  if (upcomingExercisesCount > 0) {
    upcomingParts.push(
      `${upcomingExercisesCount} exercice${upcomingExercisesCount > 1 ? 's' : ''}`
    );
  }
  if (upcomingProjectsCount > 0) {
    upcomingParts.push(
      `${upcomingProjectsCount} projet${upcomingProjectsCount > 1 ? 's' : ''}`
    );
  }

  if (contextualExercises.length > 0 || unlockedProjects.length > 0) {
    return (
      <Card className="rounded-2xl bg-white border border-border ring-0 py-0 shadow-none">
        <CardContent className="p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#FF5218]">
                Mise en pratique
              </p>
              <h3 className="text-base font-extrabold text-foreground">
                {contextualExercises.length > 0 && unlockedProjects.length > 0
                  ? 'Exercices de cette leçon & Projets débloqués'
                  : contextualExercises.length > 0
                    ? contextualExercises.length > 1
                      ? 'Exercices liés à cette leçon'
                      : 'Exercice lié à cette leçon'
                    : unlockedProjects.length > 1
                      ? 'Projets débloqués pour ce cours'
                      : 'Projet débloqué pour ce cours'}
              </h3>
            </div>
            <Link
              href={`/cours/${courseSlug}`}
              className="text-xs font-semibold text-muted-foreground hover:text-foreground"
            >
              Voir la fiche du cours →
            </Link>
          </div>

          <div
            className={`grid grid-cols-1 gap-2.5 ${
              contextualExercises.length + unlockedProjects.length > 1 ? 'sm:grid-cols-2' : ''
            }`}
          >
            {contextualExercises.map((ex) => (
              <Link
                key={ex.id}
                href={`/pratique/${ex.slug}`}
                className="group rounded-xl border border-border hover:border-[#FF5218] bg-background px-3.5 py-3 flex items-center justify-between gap-3 transition-colors"
              >
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#FF5218] inline-flex items-center gap-1">
                    <Code2 className="w-3 h-3" />
                    Exercice · +{ex.xpReward} XP
                  </p>
                  <p className="text-xs font-bold text-foreground truncate group-hover:text-[#FF5218]">
                    {ex.title}
                  </p>
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-muted-foreground group-hover:text-[#FF5218] shrink-0" />
              </Link>
            ))}

            {unlockedProjects.map((proj) => (
              <Link
                key={proj.id}
                href={`/projets/${proj.slug}`}
                className="group rounded-xl border border-border hover:border-[#141413] bg-white px-3.5 py-3 flex items-center justify-between gap-3 transition-colors"
              >
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-foreground inline-flex items-center gap-1">
                    <FolderGit2 className="w-3 h-3 text-[#FF5218]" />
                    Projet · +{proj.xpReward} XP
                  </p>
                  <p className="text-xs font-bold text-foreground truncate group-hover:text-[#FF5218]">
                    {proj.title}
                  </p>
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-muted-foreground group-hover:text-[#141413] shrink-0" />
              </Link>
            ))}
          </div>

          {upcomingParts.length > 0 && (
            <p className="text-xs text-muted-foreground">
              La suite ({upcomingParts.join(' et ')}) se débloquera progressivement au fil du cours.
            </p>
          )}
        </CardContent>
      </Card>
    );
  }

  if (linkedExercisesCount > 0 || linkedProjectsCount > 0) {
    return (
      <div className="rounded-xl border border-border bg-background px-4 py-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          <span className="font-semibold text-foreground">Mise en pratique progressive :</span>{' '}
          {upcomingParts.join(' et ')} se débloqueront au fil de ta progression.
        </p>
        <Link
          href={`/cours/${courseSlug}`}
          className="text-xs font-semibold text-muted-foreground hover:text-foreground shrink-0"
        >
          Voir le programme →
        </Link>
      </div>
    );
  }

  return null;
}
