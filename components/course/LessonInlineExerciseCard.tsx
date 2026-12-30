'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { Code2, ExternalLink, Loader2, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { CodeBlock } from '@/components/shared/CodeBlock';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import type { Course, Lesson } from '@/lib/core/types';

const AiRichResponse = dynamic(
  () => import('@/components/ai/AiRichResponse').then((m) => m.AiRichResponse),
  { ssr: false }
);
const ExerciseIllustration = dynamic(
  () =>
    import('@/components/shared/ExerciseIllustration').then(
      (m) => m.ExerciseIllustration
    ),
  { ssr: false }
);

interface LessonInlineExerciseCardProps {
  course: Course;
  lesson: Lesson;
  showCodingLab: boolean;
  isExerciseDone: boolean;
  onCompleteExercise: () => Promise<void> | void;
}

export function LessonInlineExerciseCard({
  course,
  lesson,
  showCodingLab,
  isExerciseDone,
  onCompleteExercise,
}: LessonInlineExerciseCardProps) {
  const [showHint, setShowHint] = useState(false);
  const [showSolution, setShowSolution] = useState(false);
  const [aiExerciseFeedback, setAiExerciseFeedback] = useState<string | null>(null);
  const [aiExerciseLoading, setAiExerciseLoading] = useState(false);

  if (!lesson.exercise) return null;

  const handleExerciseAi = async (action: 'hint' | 'explain') => {
    setAiExerciseLoading(true);
    try {
      const res = await fetch('/api/ai/quiz-assist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scope: 'exercise',
          action,
          courseId: course.id,
          lessonId: lesson.id,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(data?.error ?? 'Assistant IA indisponible pour cet exercice.');
        return;
      }
      setAiExerciseFeedback(data.message);
    } finally {
      setAiExerciseLoading(false);
    }
  };

  return (
    <Card className="rounded-2xl bg-white border border-[#141413] ring-0 py-0 shadow-none">
      <CardContent className="p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#FF5218]">
            EXERCICE
          </p>
          {isExerciseDone && (
            <Badge
              variant="secondary"
              className="bg-[#EAF7EF] text-[#1D9A56] text-xs font-bold rounded"
            >
              ✓ Fait (+20 XP)
            </Badge>
          )}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
          <div className="md:col-span-7 space-y-3">
            <p className="text-sm text-foreground font-medium leading-relaxed">
              {lesson.exercise.prompt}
            </p>
            {showCodingLab && (
              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <Button
                  nativeButton={false}
                  render={
                    <Link
                      href={`/cours/${course.slug}/lecons/${lesson.id}/exercice`}
                      className="px-4 h-10 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2"
                    />
                  }
                >
                  <Code2 className="w-3.5 h-3.5" />
                  <span>Pratiquer dans le Lab</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </Button>
              </div>
            )}
          </div>
          <div className="md:col-span-5">
            {showCodingLab ? (
              <Link
                href={`/cours/${course.slug}/lecons/${lesson.id}/exercice`}
                className="block hover:opacity-95 transition-opacity"
                aria-label="Ouvrir l'atelier de code de l'exercice"
              >
                <ExerciseIllustration technology={course.technology} compact />
              </Link>
            ) : (
              <ExerciseIllustration technology={course.technology} compact />
            )}
          </div>
        </div>

        <div className="space-y-3 pt-1">
          <div className="flex flex-wrap items-center gap-4">
            <Button
              type="button"
              variant="link"
              onClick={() => setShowHint((v) => !v)}
              className="h-auto p-0 text-xs font-bold text-[#D94312] cursor-pointer"
            >
              {showHint ? "Masquer l'indice" : "Voir l'indice"}
            </Button>
            <Button
              type="button"
              variant="link"
              disabled={aiExerciseLoading}
              onClick={() => void handleExerciseAi('hint')}
              className="h-auto p-0 text-xs font-bold text-foreground hover:text-[#FF5218] inline-flex items-center gap-1 cursor-pointer"
            >
              {aiExerciseLoading ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Sparkles className="w-3 h-3 text-[#FF5218]" />
              )}
              <span>Indice IA</span>
            </Button>
          </div>

          {showHint && (
            <p className="text-xs text-[#5C5953] bg-background p-3 rounded-xl border border-border">
              {lesson.exercise.hint}
            </p>
          )}

          {aiExerciseFeedback && (
            <div className="bg-[#FFF9F0] p-4 rounded-2xl border border-[#F3D7B6] space-y-2.5">
              <p className="text-xs font-extrabold text-foreground flex items-center gap-1.5 pb-1.5 border-b border-[#F3D7B6]/70">
                <Sparkles className="w-3.5 h-3.5 text-[#FF5218]" />
                <span>Tuteur IA sur cette leçon</span>
              </p>
              <AiRichResponse content={aiExerciseFeedback} />
            </div>
          )}

          <div>
            <Button
              type="button"
              variant="link"
              onClick={() => setShowSolution((v) => !v)}
              className="h-auto p-0 text-xs font-bold text-[#D94312] cursor-pointer"
            >
              {showSolution ? 'Masquer la correction' : 'Voir la correction'}
            </Button>
            {showSolution && (
              <div className="mt-2 space-y-3">
                <CodeBlock
                  language={lesson.codeLanguage ?? 'Code'}
                  code={lesson.exercise.solutionCode}
                />
                <div className="flex flex-wrap items-center gap-2.5">
                  {!isExerciseDone && (
                    <Button
                      type="button"
                      onClick={() => void onCompleteExercise()}
                      className="px-4 h-9 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
                    >
                      Marquer l&apos;exercice comme fait
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    disabled={aiExerciseLoading}
                    onClick={() => void handleExerciseAi('explain')}
                    className="px-3.5 h-9 rounded-xl border-input text-xs font-bold text-foreground gap-1.5 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[#FF5218]" />
                    <span>Expliquer la solution (IA)</span>
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
