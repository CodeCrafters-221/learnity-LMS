'use client';

import Link from 'next/link';
import { motion, useReducedMotion } from 'motion/react';
import {
  CheckCircle2,
  Crown,
  Lock,
  Play,
  Sparkles,
  Swords,
} from 'lucide-react';
import type { CourseProgramChapter } from '@/lib/server/course-page';
import { useAppState } from '@/components/providers/AppProvider';
import { Badge } from '@/components/ui/badge';

interface CourseJourneyMapProps {
  courseSlug: string;
  isCourseBlocked: boolean;
  chapters: CourseProgramChapter[];
}

export function CourseJourneyMap({
  courseSlug,
  isCourseBlocked,
  chapters,
}: CourseJourneyMapProps) {
  const prefersReducedMotion = useReducedMotion();
  const { state } = useAppState();
  const completedIds = new Set(state?.completedLessonIds ?? []);
  const passedQuizIds = new Set(
    (state?.quizAttempts ?? []).filter((a) => a.passed).map((a) => a.quizId)
  );

  // Identify the first uncompleted unlocked lesson as the active "next step"
  let nextActiveLessonId: string | null = null;
  for (const ch of chapters) {
    for (const lesson of ch.lessons) {
      const isQuizDone = lesson.type === 'Quiz' && lesson.quizId && passedQuizIds.has(lesson.quizId);
      const isDone = completedIds.has(lesson.id) || Boolean(isQuizDone);
      if (!isDone && !isCourseBlocked && lesson.unlocked) {
        nextActiveLessonId = lesson.id;
        break;
      }
    }
    if (nextActiveLessonId) break;
  }

  return (
    <div className="space-y-6">
      {chapters.map((chapter, chapterIdx) => {
        const chapterTotal = chapter.lessons.length;
        const chapterCompleted = chapter.lessons.filter((l) => {
          const isQuizDone = l.type === 'Quiz' && l.quizId && passedQuizIds.has(l.quizId);
          return completedIds.has(l.id) || Boolean(isQuizDone);
        }).length;
        const chapterDone = chapterTotal > 0 && chapterCompleted === chapterTotal;
        const isLastChapter = chapterIdx === chapters.length - 1;

        return (
          <div
            key={chapter.id}
            className="rounded-2xl border border-border bg-card p-5 space-y-4"
          >
            {/* Stage header */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-border">
              <div className="flex items-center gap-3 min-w-0">
                <span
                  className={`w-8 h-8 rounded-xl flex items-center justify-center text-xs font-mono font-extrabold shrink-0 ${
                    chapterDone
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                      : 'bg-[#FFF3EC] dark:bg-[#FF5218]/15 text-[#FF5218]'
                  }`}
                >
                  {chapterDone ? (
                    <CheckCircle2 className="w-4 h-4" />
                  ) : (
                    String(chapter.order).padStart(2, '0')
                  )}
                </span>
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    Étape {chapter.order}
                  </p>
                  <h3 className="text-sm font-extrabold text-foreground truncate">
                    {chapter.title}
                  </h3>
                </div>
              </div>

              <Badge
                variant="secondary"
                className="rounded-full px-2.5 py-0.5 text-[11px] font-mono font-bold tabular-nums shrink-0"
              >
                {chapterCompleted}/{chapterTotal}
              </Badge>
            </div>

            {/* Connected nodes path */}
            <div className="relative pl-4 space-y-2.5">
              {/* Vertical track line */}
              <div
                className="absolute left-[27px] top-4 bottom-4 w-0.5 bg-border"
                aria-hidden="true"
              />

              {chapter.lessons.map((lesson, lessonIdx) => {
                const isQuiz = lesson.type === 'Quiz';
                const isFinalBoss =
                  isQuiz && (isLastChapter || lessonIdx === chapter.lessons.length - 1);
                const isQuizPassed = Boolean(
                  isQuiz && lesson.quizId && passedQuizIds.has(lesson.quizId)
                );
                const isDone = completedIds.has(lesson.id) || isQuizPassed;
                const isCurrent = lesson.id === nextActiveLessonId;
                const unlocked = !isCourseBlocked && lesson.unlocked;
                const targetHref =
                  isQuiz && lesson.quizId
                    ? `/quiz/${lesson.quizId}`
                    : `/cours/${courseSlug}/lecons/${lesson.id}`;

                const nodeContent = (
                  <div
                    className={`relative flex items-center justify-between gap-3 rounded-xl border p-3 transition-all ${
                      isFinalBoss
                        ? isDone
                          ? 'border-amber-500/40 bg-amber-500/10'
                          : unlocked
                            ? 'border-[#FF5218]/45 bg-[#FFF6F2] dark:bg-[#FF5218]/10 hover:border-[#FF5218]'
                            : 'border-border bg-muted/40 opacity-75'
                        : isCurrent
                          ? 'border-[#FF5218] bg-[#FFF6F2] dark:bg-[#FF5218]/10'
                          : isDone
                            ? 'border-emerald-500/30 bg-emerald-500/5 hover:border-emerald-500/50'
                            : unlocked
                              ? 'border-border bg-background/60 hover:border-foreground/30'
                              : 'border-border bg-muted/30 opacity-75'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {/* Node circle */}
                      <span
                        className={`relative z-10 w-8 h-8 rounded-full flex items-center justify-center shrink-0 border-2 ${
                          isDone
                            ? isFinalBoss
                              ? 'bg-amber-500 border-amber-500 text-white'
                              : 'bg-emerald-500 border-emerald-500 text-white'
                            : isCurrent
                              ? 'bg-[#FF5218] border-[#FF5218] text-white'
                              : isFinalBoss && unlocked
                                ? 'bg-[#141413] border-[#FF5218] text-[#FF5218]'
                                : unlocked
                                  ? 'bg-card border-border text-foreground'
                                  : 'bg-muted border-border text-muted-foreground'
                        }`}
                      >
                        {isCurrent && !prefersReducedMotion && (
                          <motion.span
                            className="absolute -inset-1.5 rounded-full border-2 border-[#FF5218]/50"
                            animate={{ scale: [0.95, 1.18, 0.95], opacity: [0.7, 0.15, 0.7] }}
                            transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
                          />
                        )}
                        {!unlocked ? (
                          <Lock className="w-3.5 h-3.5" />
                        ) : isDone ? (
                          isFinalBoss ? (
                            <Crown className="w-4 h-4" />
                          ) : (
                            <CheckCircle2 className="w-4 h-4" />
                          )
                        ) : isFinalBoss ? (
                          <Swords className="w-4 h-4" />
                        ) : isCurrent ? (
                          <Sparkles className="w-3.5 h-3.5" />
                        ) : (
                          <Play className="w-3 h-3 fill-current" />
                        )}
                      </span>

                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-bold text-foreground truncate">
                            {lesson.title}
                          </span>
                          {isFinalBoss && (
                            <Badge
                              variant="secondary"
                              className={`h-auto px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider ${
                                isDone
                                  ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                                  : 'bg-[#FF5218] text-white'
                              }`}
                            >
                              {isDone ? 'Boss vaincu' : 'Défi Boss'}
                            </Badge>
                          )}
                          {isCurrent && !isFinalBoss && (
                            <Badge
                              variant="secondary"
                              className="h-auto px-2 py-0.5 rounded-full bg-[#FF5218]/15 text-[#FF5218] text-[10px] font-bold"
                            >
                              Étape suivante
                            </Badge>
                          )}
                        </div>
                        <p className="text-[11px] text-muted-foreground font-mono mt-0.5">
                          {lesson.type} · {lesson.duration}
                        </p>
                      </div>
                    </div>

                    <span className="text-xs font-semibold text-muted-foreground shrink-0">
                      {isDone ? 'Validé' : unlocked ? 'Ouvrir' : 'Verrouillé'}
                    </span>
                  </div>
                );

                return unlocked ? (
                  <Link key={lesson.id} href={targetHref} className="block">
                    {nodeContent}
                  </Link>
                ) : (
                  <div key={lesson.id} className="cursor-not-allowed">
                    {nodeContent}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
