'use client';

import Link from 'next/link';
import { FileUp } from 'lucide-react';
import type { CourseKind, UeDirectoryItem } from '@/lib/core/types';
import { Button } from '@/components/ui/button';

interface PdfCourseImportModalProps {
  kind: CourseKind;
  ueOptions?: UeDirectoryItem[];
  defaultTargetCourseId?: string;
  triggerLabel?: string;
  triggerClassName?: string;
}

/**
 * Navigates to the dedicated /admin/import-pdf workspace page
 * (replacing the previous modal while keeping all existing call sites intact).
 */
export function PdfCourseImportModal({
  kind,
  defaultTargetCourseId,
  triggerLabel = 'Importer un PDF',
  triggerClassName,
}: PdfCourseImportModalProps) {
  const params = new URLSearchParams();
  params.set('kind', kind);
  if (defaultTargetCourseId) {
    params.set('targetCourseId', defaultTargetCourseId);
  }
  const href = `/admin/import-pdf?${params.toString()}`;

  return (
    <Button
      nativeButton={false}
      variant="outline"
      className={
        triggerClassName ??
        'px-4 h-10 rounded-xl border-[#141413] bg-white hover:bg-background text-foreground hover:text-foreground text-xs font-bold gap-1.5 inline-flex items-center cursor-pointer'
      }
      render={<Link href={href} />}
    >
      <FileUp className="w-4 h-4 text-[#FF5218]" />
      <span>{triggerLabel}</span>
    </Button>
  );
}
