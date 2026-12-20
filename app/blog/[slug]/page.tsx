import type { Metadata } from 'next';
import Link from 'next/link';
import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';
import { CodeBlock } from '@/components/shared/CodeBlock';
import { JsonLd } from '@/components/seo/JsonLd';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import {
  buildBlogPostingJsonLd,
  buildBreadcrumbJsonLd,
} from '@/lib/seo/jsonld';
import { buildMetadata } from '@/lib/seo/metadata';
import { getBlogSeoData } from '@/lib/seo/server';
import { getBlogArticlePageData } from '@/lib/server/blog-page';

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
  const [seoPost, pageData] = await Promise.all([
    getBlogSeoData(slug),
    getBlogArticlePageData(slug),
  ]);

  if (!pageData) {
    return (
      <div className="min-h-screen flex flex-col bg-[#FAF8F5]">
        <Navbar />
        <main className="flex-1 max-w-[1140px] w-full mx-auto px-6 py-16 text-center space-y-4">
          <h1 className="text-2xl font-extrabold text-[#141413]">Article introuvable</h1>
          <p className="text-sm text-[#6E6B65]">
            Cet article n&apos;existe pas ou n&apos;est plus publié.
          </p>
          <Button
            nativeButton={false}
            render={<Link href="/blog" />}
            className="h-10 px-5 rounded-xl bg-[#141413] text-white text-xs font-bold"
          >
            Retour au blog
          </Button>
        </main>
        <Footer />
      </div>
    );
  }

  const { post, relatedPosts, associatedCourse } = pageData;

  return (
    <>
      {seoPost && (
        <JsonLd
          data={[
            buildBlogPostingJsonLd({
              slug: seoPost.slug,
              title: seoPost.seo?.metaTitle || seoPost.title,
              description: seoPost.seo?.metaDescription || seoPost.excerpt,
              authorName: seoPost.authorName,
              publishedAt: seoPost.publishedAt,
              updatedAt: seoPost.updatedAt,
              category: seoPost.category,
              tags: seoPost.tags,
              imageUrl: seoPost.seo?.ogImageUrl ?? undefined,
            }),
            buildBreadcrumbJsonLd([
              { name: 'Accueil', path: '/' },
              { name: 'Blog', path: '/blog' },
              { name: seoPost.title, path: `/blog/${seoPost.slug}` },
            ]),
          ]}
        />
      )}

      <div className="min-h-screen flex flex-col bg-[#FAF8F5]">
        <Navbar />

        <main className="flex-1 max-w-[1140px] w-full mx-auto px-4 sm:px-6 py-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            {/* Article Column */}
            <article className="lg:col-span-8 space-y-6">
              <div className="text-xs text-[#6E6B65] flex items-center gap-1.5">
                <Link href="/blog" className="hover:text-[#141413]">
                  Blog
                </Link>
                <span>›</span>
                <span className="text-[#141413] font-medium">{post.category}</span>
              </div>

              <h1 className="text-3xl sm:text-[38px] font-extrabold tracking-tight leading-[1.12] text-[#141413]">
                {post.title}
              </h1>

              <div className="flex items-center gap-2.5 text-xs text-[#6E6B65]">
                <Avatar className="size-6 rounded-md">
                  <AvatarFallback className="rounded-md bg-[#141413] text-white font-bold text-[11px]">
                    L
                  </AvatarFallback>
                </Avatar>
                <span className="font-semibold text-[#141413]">
                  {post.authorName || 'Équipe Learnity'}
                </span>
                <span>·</span>
                <span>{post.publishedAt}</span>
                <span>·</span>
                <span>{post.readTime}</span>
              </div>

              {/* Cover Graphic */}
              <div className="rounded-3xl bg-[#FF5218] relative h-52 sm:h-64 p-8 flex items-end overflow-hidden">
                <span className="font-sans font-extrabold text-[96px] leading-none text-[#141413]">
                  {post.featured ? '3' : post.iconText}
                </span>
                <div
                  className="absolute bottom-6 right-0 w-1/2 h-9 bg-[#FCE068]"
                  aria-hidden="true"
                />
              </div>

              {/* Sections */}
              <div className="space-y-6 pt-2">
                {post.sections.map((sec, idx) => (
                  <div key={idx} className="space-y-3">
                    {sec.heading && (
                      <h2 className="text-xl font-extrabold text-[#141413] pt-2">
                        {sec.heading}
                      </h2>
                    )}
                    <p className="text-sm sm:text-base text-[#3D3B37] leading-relaxed">
                      {sec.body}
                    </p>
                    {sec.code && (
                      <CodeBlock language={sec.codeLanguage} code={sec.code} />
                    )}
                    {sec.calloutBody && (
                      <Card className="rounded-2xl bg-[#F1EFEA] border border-[#E8E5DE] ring-0 p-5 gap-1.5 shadow-none">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[#FF5218]">
                          {sec.calloutTitle ?? 'MÉTHODE'}
                        </p>
                        <p className="text-sm text-[#3D3B37] leading-relaxed">
                          {sec.calloutBody}
                        </p>
                      </Card>
                    )}
                  </div>
                ))}
              </div>

              <Separator className="bg-[#E8E5DE]" />

              <div className="flex flex-wrap gap-2">
                {post.tags.map((tag) => (
                  <Badge
                    key={tag}
                    variant="secondary"
                    className="h-auto px-3 py-1 rounded-lg bg-[#F1EFEA] text-xs font-medium text-[#5C5953]"
                  >
                    {tag}
                  </Badge>
                ))}
              </div>
            </article>

            {/* Right Sidebar */}
            <aside className="lg:col-span-4 space-y-5 lg:sticky lg:top-24">
              {associatedCourse && (
                <Card className="rounded-2xl bg-[#141413] text-white border-0 ring-0 py-0 gap-0 overflow-hidden shadow-none">
                  <div className="h-24 bg-[#FF5218] flex items-center justify-end px-6">
                    <span className="font-mono font-extrabold text-3xl text-[#141413]">
                      {associatedCourse.iconText}
                    </span>
                  </div>
                  <div className="p-6 space-y-3">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#FF5218]">
                      LE COURS ASSOCIÉ
                    </p>
                    <h2 className="text-lg font-extrabold leading-snug">
                      {associatedCourse.title}
                    </h2>
                    <p className="text-xs text-[#A6A199]">
                      3 leçons gratuites pour commencer.
                    </p>
                    <Button
                      nativeButton={false}
                      render={<Link href={`/cours/${associatedCourse.slug}`} />}
                      className="w-full h-10 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold"
                    >
                      Voir le cours
                    </Button>
                  </div>
                </Card>
              )}

              <Card className="rounded-2xl bg-white border border-[#E8E5DE] ring-0 p-5 gap-3 shadow-none">
                <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#6E6B65]">
                  À LIRE AUSSI
                </h3>
                <ul className="space-y-2.5">
                  {relatedPosts.map((rp) => (
                    <li key={rp.id}>
                      <Link
                        href={`/blog/${rp.slug}`}
                        className="text-sm font-bold text-[#141413] hover:text-[#FF5218] transition-colors block"
                      >
                        {rp.title}
                      </Link>
                    </li>
                  ))}
                </ul>
              </Card>
            </aside>
          </div>
        </main>

        <Footer />
      </div>
    </>
  );
}
