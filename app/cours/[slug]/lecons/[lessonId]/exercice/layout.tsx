import type { Metadata } from 'next';
import { createNoIndexMetadata } from '@/lib/seo/metadata';

export const metadata: Metadata = createNoIndexMetadata(
  'Atelier pratique de la leçon',
  'Environnement de code interactif associé à la leçon Learnity.'
);

export default function LessonExerciseLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
