'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAppState } from '@/components/providers/AppProvider';
import { Button } from '@/components/ui/button';

interface ResumeLessonMeta {
  id: string;
  title: string;
  type: 'Vidéo' | 'Texte' | 'Quiz';
  quizId?: string;
}

export function CourseResumeButton({
  courseSlug,
  lessons,
  initialProgressPct,
  variant = 'primary',
  defaultLabel,
}: {
  courseSlug: string;
  lessons: ResumeLessonMeta[];
  initialProgressPct: number;
  variant?: 'primary' | 'outline';
  defaultLabel: string;
}) {
  const { state } = useAppState();
  const [localLastLessonKey, setLocalLastLessonKey] = useState<string | null>(null);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(`learnity_last_lesson:${courseSlug}`);
      if (!raw) return;
      const parsed = JSON.parse(raw) as { lessonKey?: string };
      if (parsed?.lessonKey) setLocalLastLessonKey(parsed.lessonKey);
    } catch {
      // ignore storage errors
    }
  }, [courseSlug]);

  if (lessons.length === 0) return null;

  const completedIds = state?.completedLessonIds ?? [];
  const completedInCourse = lessons.filter((l) => completedIds.includes(l.id)).length;
  const savedLessonKey =
    state?.lastLessonsByCourse?.[courseSlug]?.lessonKey ?? localLastLessonKey;

  const savedLesson = savedLessonKey
    ? lessons.find((l) => l.id === savedLessonKey)
    : undefined;
  const firstUncompleted = lessons.find((l) => !completedIds.includes(l.id));
  const targetLesson = savedLesson ?? firstUncompleted ?? lessons[0];

  const hasStarted =
    Boolean(savedLesson) || completedInCourse > 0 || initialProgressPct > 0;

  const href =
    targetLesson.type === 'Quiz' && targetLesson.quizId
      ? `/quiz/${targetLesson.quizId}`
      : `/cours/${courseSlug}/lecons/${targetLesson.id}`;

  const label = hasStarted ? 'Reprendre le cours' : defaultLabel;

  return (
    <div className="space-y-1.5">
      <Button
        nativeButton={false}
        variant={variant === 'outline' ? 'outline' : 'default'}
        render={<Link href={href} />}
        className={
          variant === 'outline'
            ? 'w-full h-11 rounded-xl border-input hover:bg-background text-foreground text-sm font-bold'
            : 'w-full h-11 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-sm font-bold'
        }
      >
        {label}
      </Button>
      {hasStarted && targetLesson && (
        <p className="text-[11px] text-center text-muted-foreground truncate px-1">
          Dernière leçon : {targetLesson.title}
        </p>
      )}
    </div>
  );
}
