import type { Metadata } from 'next';
import { getUeDetailPageData } from '@/lib/server/ue-page';
import UeDetailClient from './UeDetailClient';

export const dynamic = 'force-dynamic';

interface PageProps {
  params: Promise<{ code: string }>;
}

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: 'Espace UNCHK — Learnity',
    description: 'Espace privé réservé aux étudiants UNCHK vérifiés sur Learnity.',
    robots: { index: false, follow: false },
  };
}

export default async function UeDetailPage({ params }: PageProps) {
  const { code } = await params;
  const decodedCode = decodeURIComponent(code);
  const initialData = await getUeDetailPageData(decodedCode);

  return <UeDetailClient initialData={initialData} />;
}
