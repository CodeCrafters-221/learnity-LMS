import type { Metadata } from 'next';
import { createNoIndexMetadata } from '@/lib/seo/metadata';

export const metadata: Metadata = createNoIndexMetadata(
  'Prépa examen UNCHK',
  'Examens blancs, questions probables, flashcards et check-list de révision UNCHK.'
);

export default function UePrepaLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
