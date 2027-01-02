import type { Metadata } from 'next';
import AuthSplitView from '@/components/auth/AuthSplitView.server';
import { createNoIndexMetadata } from '@/lib/seo/metadata';

export const metadata: Metadata = createNoIndexMetadata(
  'Créer un compte gratuit',
  'Inscris-toi gratuitement sur Learnity pour accéder aux 3 premières leçons de chaque cours tech, aux quiz et aux projets guidés.'
);

export default function InscriptionPage() {
  return <AuthSplitView initialMode="register" />;
}
