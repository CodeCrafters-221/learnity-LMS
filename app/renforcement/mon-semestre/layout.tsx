import type { Metadata } from 'next';
import { createNoIndexMetadata } from '@/lib/seo/metadata';

export const metadata: Metadata = createNoIndexMetadata(
  'Mon semestre UNCHK',
  'Suis ta progression semestrielle et tes unités d’enseignement UNCHK sur Learnity.'
);

export default function MonSemestreLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
