import type { Metadata } from 'next';
import AuthSplitView from '@/components/auth/AuthSplitView.server';

export const metadata: Metadata = {
  title: 'Créer un compte gratuit — Learnity',
  description:
    "Inscris-toi gratuitement sur Learnity pour accéder aux 3 premières leçons de chaque cours tech et au renforcement UNCHK.",
};

export default function InscriptionPage() {
  return <AuthSplitView initialMode="register" />;
}
