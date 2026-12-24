import { permanentRedirect } from 'next/navigation';
import { getCourseSeoData } from '@/lib/seo/server';

export const dynamic = 'force-dynamic';

export default async function FormationsSlugRedirectPage({
  params,
}: {
  params: Promise<{ slug: string[] }>;
}) {
  const { slug } = await params;
  const candidate = decodeURIComponent(slug?.[0] ?? '').trim();
  const matched = candidate ? await getCourseSeoData(candidate) : null;

  if (matched) {
    if (slug[1] === 'lecons' && slug[2]) {
      permanentRedirect(`/cours/${matched.slug}/lecons/${slug[2]}`);
    }
    permanentRedirect(`/cours/${matched.slug}`);
  }

  permanentRedirect('/formations');
}
