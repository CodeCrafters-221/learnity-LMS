import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Espace UNCHK — Learnity',
  description: 'Espace privé réservé aux étudiants UNCHK vérifiés sur Learnity.',
  robots: { index: false, follow: false },
};

export default function UePrepaLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
