'use client';

import { useParams } from 'next/navigation';
import { AdminShell } from '@/components/layout/AdminShell';
import { BlogAuthoringStudio } from '@/components/admin/blog/BlogAuthoringStudio';
import type { Id } from '@/convex/_generated/dataModel';

export default function EditBlogStudioPage() {
  const params = useParams<{ postId: string }>();
  const postId = params?.postId as Id<'blogPosts'> | undefined;

  return (
    <AdminShell>
      <BlogAuthoringStudio key={postId} initialPostId={postId} />
    </AdminShell>
  );
}
