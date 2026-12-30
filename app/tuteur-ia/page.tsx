'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { LearnerShell } from '@/components/layout/LearnerShell';
import { AiTutorWorkspace } from '@/components/ai/AiTutorWorkspace';

function TutorPageInner() {
  const searchParams = useSearchParams();
  const courseId = searchParams.get('courseId') ?? undefined;
  const lessonId = searchParams.get('lessonId') ?? undefined;
  return (
    <AiTutorWorkspace
      key={`${courseId ?? ''}:${lessonId ?? ''}`}
      initialCourseId={courseId}
      initialLessonId={lessonId}
    />
  );
}

export default function TuteurIaPage() {
  return (
    <LearnerShell>
      <Suspense fallback={<div className="p-6 text-xs text-muted-foreground">Chargement du Tuteur IA…</div>}>
        <TutorPageInner />
      </Suspense>
    </LearnerShell>
  );
}
