import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { api } from '@/convex/_generated/api';
import { getConvexAuthNextServer } from '@/lib/convex/server';
import { createNoIndexMetadata } from '@/lib/seo/metadata';
import { getSessionUser } from '@/lib/server/session';
import { loadStoreAsync } from '@/lib/server/store';
import { ProfilClient } from '@/components/profil/ProfilClient';

export const metadata: Metadata = createNoIndexMetadata(
  'Mon profil',
  'Gère tes informations personnelles, ta sécurité et tes préférences Learnity.'
);

export default async function ProfilPage() {
  const convexServer = getConvexAuthNextServer();

  let preloadedMe = null;
  if (convexServer) {
    const isAuth = await convexServer.isAuthenticated().catch(() => false);
    if (!isAuth) {
      redirect('/connexion?redirect=%2Fprofil');
    }
    try {
      preloadedMe = await convexServer.preloadAuthQuery(api.users.me, {});
    } catch {
      preloadedMe = null;
    }
  }

  const store = await loadStoreAsync();
  const initialUser = await getSessionUser(store);

  return <ProfilClient preloadedMe={preloadedMe} initialUser={initialUser} />;
}
