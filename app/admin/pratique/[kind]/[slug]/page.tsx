'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { AdminShell } from '@/components/layout/AdminShell';
import { LabAuthoringStudio } from '@/components/admin/pratique/LabAuthoringStudio';
import { useAppState } from '@/components/providers/AppProvider';
import type { LabItemKind } from '@/lib/core/lab-health';
import { isStaffRole } from '@/lib/core/rbac';
import { Button } from '@/components/ui/button';

export default function EditAdminPratiquePage() {
  const params = useParams<{ kind: string; slug: string }>();
  const { state, loading } = useAppState();

  const rawKind = params?.kind ?? 'exercise';
  const kind: LabItemKind =
    rawKind === 'challenge' || rawKind === 'project' ? rawKind : 'exercise';
  const slug = params?.slug ?? '';

  if (loading && !state) {
    return (
      <div className="min-h-screen bg-[#141413] text-[#FAF8F5] flex items-center justify-center text-sm">
        Chargement du Studio…
      </div>
    );
  }

  if (state && !isStaffRole(state.user?.role)) {
    return <AdminShell>{null}</AdminShell>;
  }

  const item =
    kind === 'exercise'
      ? (state?.codingExercises ?? []).find((e) => e.slug === slug)
      : kind === 'challenge'
        ? (state?.codingChallenges ?? []).find((c) => c.slug === slug)
        : (state?.guidedProjects ?? []).find((p) => p.slug === slug);

  if (!item) {
    return (
      <div className="min-h-screen bg-[#141413] text-[#FAF8F5] flex flex-col items-center justify-center p-6 text-center space-y-4">
        <h1 className="text-xl font-extrabold">Contenu introuvable</h1>
        <p className="text-xs text-[#9B968C]">
          Cet élément n’existe pas ou a été supprimé.
        </p>
        <Button
          nativeButton={false}
          render={
            <Link
              href="/admin/pratique"
              className="px-4 h-9 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold"
            />
          }
        >
          Retour au catalogue Pratique
        </Button>
      </div>
    );
  }

  return <LabAuthoringStudio key={`${kind}:${slug}`} kind={kind} initialItem={item} />;
}
