import type { Metadata } from 'next';
import { JsonLd } from '@/components/seo/JsonLd';
import {
  buildBlogPostingJsonLd,
  buildBreadcrumbJsonLd,
} from '@/lib/seo/jsonld';
import { buildMetadata } from '@/lib/seo/metadata';
import { getBlogSeoData } from '@/lib/seo/server';
import BlogArticleClient from './BlogArticleClient';

interface PageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const post = await getBlogSeoData(slug);

  if (!post) {
    return buildMetadata({
      title: 'Article introuvable',
      description: 'Cet article n’existe pas ou n’est plus publié sur Learnity.',
      path: `/blog/${slug}`,
      noIndex: true,
    });
  }

  const isIndexable = post.status === 'published' && !post.seo?.noIndex;
  const title = post.seo?.metaTitle || post.title;
  const description = post.seo?.metaDescription || post.excerpt;

  return buildMetadata({
    title,
    description,
    path: `/blog/${post.slug}`,
    canonicalOverride: post.seo?.canonicalUrl ?? null,
    ogType: 'article',
    ogImage: post.seo?.ogImageUrl ?? null,
    useSegmentOgImage: !post.seo?.ogImageUrl,
    keywords: post.seo?.keywords ?? [post.category, ...post.tags, 'blog Learnity'],
    authors: [post.authorName || 'Équipe Learnity'],
    modifiedTime: post.updatedAt ? new Date(post.updatedAt).toISOString() : undefined,
    noIndex: !isIndexable,
  });
}

export default async function BlogArticlePage({ params }: PageProps) {
  const { slug } = await params;
  const post = await getBlogSeoData(slug);

  return (
    <>
      {post && (
        <JsonLd
          data={[
            buildBlogPostingJsonLd({
              slug: post.slug,
              title: post.seo?.metaTitle || post.title,
              description: post.seo?.metaDescription || post.excerpt,
              authorName: post.authorName,
              publishedAt: post.publishedAt,
              updatedAt: post.updatedAt,
              category: post.category,
              tags: post.tags,
              imageUrl: post.seo?.ogImageUrl ?? undefined,
            }),
            buildBreadcrumbJsonLd([
              { name: 'Accueil', path: '/' },
              { name: 'Blog', path: '/blog' },
              { name: post.title, path: `/blog/${post.slug}` },
            ]),
          ]}
        />
      )}
      <BlogArticleClient />
    </>
  );
}
