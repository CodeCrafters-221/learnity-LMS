import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { isConvexAuthConfigured } from '@/lib/convex/config';
import { getConvexAuthNextServer } from '@/lib/convex/server';
import { createNoIndexMetadata } from '@/lib/seo/metadata';
import { getSessionUser } from '@/lib/server/session';
import { loadStoreAsync } from '@/lib/server/store';
import PratiqueClient from './PratiqueClient';

export const metadata: Metadata = createNoIndexMetadata(
  'Lab de pratique',
  'Connecte-toi pour accéder aux exercices interactifs et défis de code Learnity.'
);

export default async function PratiquePage() {
  if (isConvexAuthConfigured()) {
    const convexServer = getConvexAuthNextServer();
    const isAuth = convexServer
      ? await convexServer.isAuthenticated().catch(() => false)
      : false;
    if (!isAuth) {
      redirect('/connexion?redirect=%2Fpratique');
    }
  } else {
    const store = await loadStoreAsync();
    const user = await getSessionUser(store);
    if (!user) {
      redirect('/connexion?redirect=%2Fpratique');
    }
  }

  return <PratiqueClient />;
}
