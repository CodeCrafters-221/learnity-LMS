'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { AdminShell } from '@/components/layout/AdminShell';
import { PdfCourseImportWorkspace } from '@/components/admin/PdfCourseImportWorkspace';
import type { CourseKind } from '@/lib/core/types';

function AdminImportPdfContent() {
  const searchParams = useSearchParams();
  const rawKind = searchParams.get('kind');
  const kind: CourseKind = rawKind === 'reinforcement' ? 'reinforcement' : 'training';
  const targetCourseId = searchParams.get('targetCourseId')?.trim() || undefined;

  return (
    <PdfCourseImportWorkspace
      key={`${kind}-${targetCourseId ?? 'new'}`}
      initialKind={kind}
      defaultTargetCourseId={targetCourseId}
    />
  );
}

export default function AdminImportPdfPage() {
  return (
    <AdminShell>
      <Suspense fallback={<div className="p-8 text-sm text-muted-foreground">Chargement…</div>}>
        <AdminImportPdfContent />
      </Suspense>
    </AdminShell>
  );
}
