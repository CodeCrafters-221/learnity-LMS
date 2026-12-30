'use client';

import Link from 'next/link';
import { Check, Lock, Play } from 'lucide-react';
import type { Course, Lesson } from '@/lib/core/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

interface LessonSidebarProps {
  course: Course;
  currentLessonId: string;
  completedLessonIds: string[];
  lockedCount: number;
}

export function LessonSidebar({
  course,
  currentLessonId,
  completedLessonIds,
  lockedCount,
}: LessonSidebarProps) {
  return (
    <aside className="hidden lg:flex w-[275px] shrink-0 flex-col justify-between border-r border-border bg-background p-5 sticky top-16 h-[calc(100dvh-4rem)] overflow-y-auto no-scrollbar">
      <div className="space-y-6">
        {course.chapters.map((ch) => (
          <div key={ch.id} className="space-y-2">
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground px-2">
              {String(ch.order).padStart(2, '0')} · {ch.title}
            </p>
            <div className="space-y-1">
              {ch.lessons.map((lesson) => {
                const active = lesson.id === currentLessonId;
                const done = completedLessonIds.includes(lesson.id);
                const unlocked =
                  (lesson as unknown as { unlocked?: boolean }).unlocked ??
                  lesson.previewRank === 1;
                const isQuiz = lesson.type === 'Quiz';

                const href =
                  isQuiz && lesson.quizId
                    ? `/quiz/${lesson.quizId}`
                    : `/cours/${course.slug}/lecons/${lesson.id}`;

                return (
                  <Link
                    key={lesson.id}
                    href={href}
                    className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-xs transition-colors ${
                      active
                        ? 'bg-[#FFEFE8] text-foreground font-bold'
                        : unlocked
                          ? 'text-[#3D3B37] hover:bg-muted'
                          : 'text-[#8D8982] hover:bg-muted'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0 ${
                          done
                            ? 'bg-[#1D9A56] text-white'
                            : active
                              ? 'bg-[#FF5218] text-white'
                              : isQuiz
                                ? 'border border-input text-muted-foreground'
                                : unlocked
                                  ? 'border border-[#BDB8AF] text-muted-foreground'
                                  : 'bg-muted text-[#8D8982]'
                        }`}
                      >
                        {done ? (
                          <Check className="w-3 h-3" />
                        ) : active ? (
                          <Play className="w-2.5 h-2.5 fill-current" />
                        ) : isQuiz ? (
                          '?'
                        ) : !unlocked ? (
                          <Lock className="w-2.5 h-2.5" />
                        ) : (
                          ''
                        )}
                      </span>
                      <span className="truncate">{lesson.title}</span>
                    </span>

                    {!unlocked && (
                      <Badge
                        variant="secondary"
                        className="px-1.5 py-0.5 rounded bg-muted text-[9px] font-bold text-muted-foreground shrink-0 h-auto"
                      >
                        Premium
                      </Badge>
                    )}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {lockedCount > 0 && (
        <Card className="mt-6 rounded-2xl bg-[#141413] text-white border-0 ring-0 py-0 shadow-none">
          <CardContent className="p-4 space-y-3">
            <p className="text-xs font-bold leading-snug">
              Débloque les {lockedCount} leçons suivantes
            </p>
            <Button
              nativeButton={false}
              render={
                <Link
                  href={
                    course.kind === 'reinforcement'
                      ? '/renforcement#tarifs'
                      : '/paiement?plan=premium_monthly'
                  }
                  className="w-full h-9 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold"
                />
              }
            >
              Passer Premium
            </Button>
          </CardContent>
        </Card>
      )}
    </aside>
  );
}

interface LessonMobileProgrammeListProps {
  courseSlug: string;
  flatLessons: Lesson[];
  currentLessonId: string;
  completedLessonIds: string[];
}

export function LessonMobileProgrammeList({
  courseSlug,
  flatLessons,
  currentLessonId,
  completedLessonIds,
}: LessonMobileProgrammeListProps) {
  return (
    <div className="space-y-2.5">
      {flatLessons.map((l) => {
        const active = l.id === currentLessonId;
        const done = completedLessonIds.includes(l.id);
        const unlocked =
          (l as unknown as { unlocked?: boolean }).unlocked ?? l.previewRank === 1;
        const isQuiz = l.type === 'Quiz';
        const href =
          isQuiz && l.quizId
            ? `/quiz/${l.quizId}`
            : `/cours/${courseSlug}/lecons/${l.id}`;

        return (
          <Link
            key={l.id}
            href={href}
            className={`flex items-center justify-between gap-3 p-3.5 rounded-xl border text-xs transition-colors ${
              active
                ? 'bg-[#FFEFE8] border-[#FF5218] text-foreground font-bold'
                : 'bg-white border-border font-semibold hover:border-[#141413]'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <span
                className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0 ${
                  done
                    ? 'bg-[#1D9A56] text-white'
                    : active
                      ? 'bg-[#FF5218] text-white'
                      : isQuiz
                        ? 'border border-input text-muted-foreground'
                        : !unlocked
                          ? 'bg-muted text-[#8D8982]'
                          : 'border border-[#BDB8AF] text-muted-foreground'
                }`}
              >
                {done ? (
                  <Check className="w-3 h-3" />
                ) : active ? (
                  <Play className="w-2.5 h-2.5 fill-current" />
                ) : isQuiz ? (
                  '?'
                ) : !unlocked ? (
                  <Lock className="w-2.5 h-2.5" />
                ) : (
                  ''
                )}
              </span>
              <span className="truncate">{l.title}</span>
            </span>
            <span className="text-muted-foreground shrink-0">{l.duration}</span>
          </Link>
        );
      })}
    </div>
  );
}
