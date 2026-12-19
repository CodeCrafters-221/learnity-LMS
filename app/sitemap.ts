import type { MetadataRoute } from 'next';
import { absoluteUrl, STATIC_SEO_ROUTES } from '@/lib/seo/config';
import { getDynamicSitemapData } from '@/lib/seo/server';

export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const data = await getDynamicSitemapData();
  const now = new Date();

  const overrideMap = new Map(
    data.pageOverrides.map((o) => [o.routeKey, o])
  );

  const staticEntries: MetadataRoute.Sitemap = STATIC_SEO_ROUTES.filter(
    (route) => !overrideMap.get(route.routeKey)?.noIndex
  ).map((route) => {
    const override = overrideMap.get(route.routeKey);
    return {
      url: absoluteUrl(route.routeKey),
      lastModified: override?.updatedAt ? new Date(override.updatedAt) : now,
      changeFrequency: route.changeFrequency,
      priority: route.priority,
    };
  });

  const courseEntries: MetadataRoute.Sitemap = data.courses.map((course) => ({
    url: absoluteUrl(`/cours/${course.slug}`),
    lastModified: course.updatedAt ? new Date(course.updatedAt) : now,
    changeFrequency: 'weekly',
    priority: 0.85,
  }));

  const ueEntries: MetadataRoute.Sitemap = data.reinforcementUes.map((ue) => ({
    url: absoluteUrl(`/renforcement/ue/${encodeURIComponent(ue.ueCode)}`),
    lastModified: ue.updatedAt ? new Date(ue.updatedAt) : now,
    changeFrequency: 'weekly',
    priority: 0.8,
  }));

  const blogEntries: MetadataRoute.Sitemap = data.blogPosts.map((post) => ({
    url: absoluteUrl(`/blog/${post.slug}`),
    lastModified: post.updatedAt ? new Date(post.updatedAt) : now,
    changeFrequency: 'monthly',
    priority: 0.75,
  }));

  const exerciseEntries: MetadataRoute.Sitemap = data.exercises.map((ex) => ({
    url: absoluteUrl(`/pratique/${ex.slug}`),
    lastModified: ex.updatedAt ? new Date(ex.updatedAt) : now,
    changeFrequency: 'monthly',
    priority: 0.7,
  }));

  const projectEntries: MetadataRoute.Sitemap = data.projects.map((proj) => ({
    url: absoluteUrl(`/projets/${proj.slug}`),
    lastModified: proj.updatedAt ? new Date(proj.updatedAt) : now,
    changeFrequency: 'monthly',
    priority: 0.7,
  }));

  return [
    ...staticEntries,
    ...courseEntries,
    ...ueEntries,
    ...blogEntries,
    ...exerciseEntries,
    ...projectEntries,
  ];
}
