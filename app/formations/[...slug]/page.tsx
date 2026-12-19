import { permanentRedirect } from 'next/navigation';
import { loadStoreAsync } from '@/lib/server/store';

export const dynamic = 'force-dynamic';

export default async function FormationsSlugRedirectPage({
  params,
}: {
  params: Promise<{ slug: string[] }>;
}) {
  const { slug } = await params;
  const candidate = decodeURIComponent(slug?.[0] ?? '').trim();
  const store = await loadStoreAsync();
  const allCourses = [...store.courses, ...store.renforcementCourses];
  const matched = allCourses.find(
    (c) => c.slug === candidate || c.id === candidate
  );

  if (matched) {
    if (slug[1] === 'lecons' && slug[2]) {
      permanentRedirect(`/cours/${matched.slug}/lecons/${slug[2]}`);
    }
    permanentRedirect(`/cours/${matched.slug}`);
  }

  permanentRedirect('/formations');
}
