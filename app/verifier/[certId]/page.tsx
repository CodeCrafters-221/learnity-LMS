import type { Metadata } from 'next';
import { buildMetadata } from '@/lib/seo/metadata';
import { getCertificateSeoData } from '@/lib/seo/server';
import VerifyCertificateClient from './VerifyCertificateClient';

interface PageProps {
  params: Promise<{ certId: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { certId } = await params;
  const cert = await getCertificateSeoData(certId);

  if (!cert) {
    return buildMetadata({
      title: `Vérification de certificat ${certId}`,
      description: 'Vérifie l’authenticité d’un certificat de réussite délivré par Learnity.',
      path: `/verifier/${encodeURIComponent(certId)}`,
      noIndex: true,
    });
  }

  return buildMetadata({
    title: `Certificat Learnity — ${cert.courseTitle}`,
    description: `Certificat officiel n° ${cert.certificateNumber} délivré à ${cert.userName} pour la formation ${cert.courseTitle} (${cert.level}) sur Learnity.`,
    path: `/verifier/${encodeURIComponent(cert.certificateNumber)}`,
    noIndex: true,
  });
}

export default function VerifyCertificatePage({ params }: PageProps) {
  return <VerifyCertificateClient params={params} />;
}
