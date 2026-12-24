import type { Metadata } from 'next';
import AuthSplitView from '@/components/auth/AuthSplitView.server';
import { createNoIndexMetadata } from '@/lib/seo/metadata';

export const metadata: Metadata = createNoIndexMetadata(
  'Connexion',
  'Connecte-toi à ton espace Learnity pour reprendre tes cours tech, tes quiz et ta préparation UNCHK.'
);

export default function ConnexionPage() {
  return <AuthSplitView initialMode="login" />;
}
