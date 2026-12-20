'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { AdminShell } from '@/components/layout/AdminShell';
import { LabAuthoringStudio } from '@/components/admin/pratique/LabAuthoringStudio';
import { useAppState } from '@/components/providers/AppProvider';
import type { LabItemKind } from '@/lib/core/lab-health';
import { isStaffRole } from '@/lib/core/rbac';

function NewLabStudioInner() {
  const params = useSearchParams();
  const { state, loading } = useAppState();
  const rawKind = params.get('kind');
  const kind: LabItemKind =
    rawKind === 'challenge' || rawKind === 'project' ? rawKind : 'exercise';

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

  return <LabAuthoringStudio key={kind} kind={kind} />;
}

export default function NewAdminPratiquePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#141413] text-[#FAF8F5] flex items-center justify-center text-sm">
          Chargement du Studio…
        </div>
      }
    >
      <NewLabStudioInner />
    </Suspense>
  );
}
