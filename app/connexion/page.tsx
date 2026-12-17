import type { Metadata } from 'next';
import AuthSplitView from '@/components/auth/AuthSplitView.server';

export const metadata: Metadata = {
  title: 'Connexion — Learnity',
  description:
    'Connecte-toi à ton espace Learnity pour reprendre tes cours tech, tes quiz et ta préparation UNCHK.',
};

export default function ConnexionPage() {
  return <AuthSplitView initialMode="login" />;
}
