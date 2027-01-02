import type { Metadata } from 'next';
import RenforcementClient from './RenforcementClient';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: 'Espace UNCHK — Learnity',
    description: 'Espace privé réservé aux étudiants UNCHK vérifiés sur Learnity.',
    robots: { index: false, follow: false },
  };
}

export default function RenforcementPage() {
  return <RenforcementClient />;
}
