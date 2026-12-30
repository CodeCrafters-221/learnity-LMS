'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import { usePreloadedQuery, type Preloaded } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { LearnerShell } from '@/components/layout/LearnerShell';
import { type AppState, useAppState } from '@/components/providers/AppProvider';
import type { User } from '@/lib/core/types';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { mapConvexUserToLegacy } from './profil-helpers';
import { ProfileGeneralTab } from './ProfileGeneralTab';

const ProfileNotificationsTab = dynamic(
  () => import('./ProfileNotificationsTab').then((m) => m.ProfileNotificationsTab),
  { ssr: false }
);

const ProfileSecurityTab = dynamic(
  () => import('./ProfileSecurityTab').then((m) => m.ProfileSecurityTab),
  { ssr: false }
);

function ProfilSkeleton() {
  return (
    <LearnerShell>
      <div className="space-y-6 animate-pulse" role="status" aria-label="Chargement du profil">
        <div className="h-20 rounded-2xl bg-white border border-border" />
        <div className="h-10 w-72 rounded-xl bg-secondary" />
        <div className="h-64 rounded-2xl bg-white border border-border" />
      </div>
    </LearnerShell>
  );
}

function ProfilWithPreloaded({
  preloadedMe,
  initialUser,
}: {
  preloadedMe: Preloaded<typeof api.users.me>;
  initialUser: User | null;
}) {
  const me = usePreloadedQuery(preloadedMe);
  const { state, setStateDirect } = useAppState();
  const user = me ? mapConvexUserToLegacy(me) : (state?.user ?? initialUser);

  if (!user) return <ProfilSkeleton />;

  return (
    <ProfilInner
      key={user.id}
      user={user}
      filieres={(state?.filieres ?? []).map((f) => f.name)}
      setStateDirect={setStateDirect}
    />
  );
}

export function ProfilClient({
  preloadedMe,
  initialUser,
}: {
  preloadedMe?: Preloaded<typeof api.users.me> | null;
  initialUser: User | null;
}) {
  const { state, setStateDirect } = useAppState();

  if (preloadedMe) {
    return <ProfilWithPreloaded preloadedMe={preloadedMe} initialUser={initialUser} />;
  }

  const user = state?.user ?? initialUser;
  if (!user) return <ProfilSkeleton />;

  return (
    <ProfilInner
      key={user.id}
      user={user}
      filieres={(state?.filieres ?? []).map((f) => f.name)}
      setStateDirect={setStateDirect}
    />
  );
}

function ProfilInner({
  user,
  filieres,
  setStateDirect,
}: {
  user: User;
  filieres: string[];
  setStateDirect: (next: AppState) => void;
}) {
  const [tab, setTab] = useState<'profil' | 'notifications' | 'securite'>('profil');
  const [saveMessage, setSaveMessage] = useState('');

  return (
    <LearnerShell>
      <div className="space-y-6 max-w-3xl">
        <h1 className="text-3xl font-extrabold tracking-tight text-foreground">
          Profil et paramètres
        </h1>

        {saveMessage && (
          <p className="text-xs font-bold text-[#1D9A56] bg-[#EAF7EF] px-4 py-2.5 rounded-xl">
            {saveMessage}
          </p>
        )}

        <Tabs
          value={tab}
          onValueChange={(value) => {
            if (value === 'profil' || value === 'notifications' || value === 'securite') {
              setTab(value);
              setSaveMessage('');
            }
          }}
          className="flex flex-col w-full gap-6"
        >
          <TabsList className="inline-flex w-fit !h-10 items-center gap-1 p-1 rounded-xl bg-muted">
            <TabsTrigger
              value="profil"
              className="px-4 py-1.5 rounded-lg text-xs font-semibold text-muted-foreground data-active:bg-white data-active:text-[#141413] data-active:shadow-xs cursor-pointer"
            >
              Profil
            </TabsTrigger>
            <TabsTrigger
              value="notifications"
              className="px-4 py-1.5 rounded-lg text-xs font-semibold text-muted-foreground data-active:bg-white data-active:text-[#141413] data-active:shadow-xs cursor-pointer"
            >
              Notifications
            </TabsTrigger>
            <TabsTrigger
              value="securite"
              className="px-4 py-1.5 rounded-lg text-xs font-semibold text-muted-foreground data-active:bg-white data-active:text-[#141413] data-active:shadow-xs cursor-pointer"
            >
              Compte et sécurité
            </TabsTrigger>
          </TabsList>

          <TabsContent value="profil" className="w-full space-y-6 mt-0">
            <ProfileGeneralTab
              user={user}
              filieres={filieres}
              onSaveMessage={setSaveMessage}
            />
          </TabsContent>

          <TabsContent value="notifications" className="mt-0">
            {tab === 'notifications' && (
              <ProfileNotificationsTab user={user} onSaveMessage={setSaveMessage} />
            )}
          </TabsContent>

          <TabsContent value="securite" className="mt-0 space-y-6">
            {tab === 'securite' && (
              <ProfileSecurityTab
                user={user}
                setStateDirect={setStateDirect}
                onSaveMessage={setSaveMessage}
              />
            )}
          </TabsContent>
        </Tabs>
      </div>
    </LearnerShell>
  );
}
