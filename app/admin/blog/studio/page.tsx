'use client';

import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { AdminShell } from '@/components/layout/AdminShell';
import { BlogAuthoringStudio } from '@/components/admin/blog/BlogAuthoringStudio';
import {
  BLOG_STUDIO_AUTORUN_STORAGE_KEY,
  type BlogAutomationStartConfig,
} from '@/lib/core/blog-ai-stream';

function readStoredAutoConfig(): BlogAutomationStartConfig | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(BLOG_STUDIO_AUTORUN_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as BlogAutomationStartConfig) : null;
  } catch {
    return null;
  }
}

function NewBlogStudioInner() {
  const searchParams = useSearchParams();
  const autorun = searchParams.get('autorun') === '1';
  const [autoConfig] = useState<BlogAutomationStartConfig | null>(() =>
    autorun ? readStoredAutoConfig() : null
  );

  useEffect(() => {
    if (!autorun) return;
    try {
      window.sessionStorage.removeItem(BLOG_STUDIO_AUTORUN_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
    window.history.replaceState(null, '', '/admin/blog/studio');
  }, [autorun]);

  return <BlogAuthoringStudio initialAutoConfig={autoConfig} />;
}

export default function NewBlogStudioPage() {
  return (
    <AdminShell>
      <Suspense fallback={null}>
        <NewBlogStudioInner />
      </Suspense>
    </AdminShell>
  );
}
