'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';
import { CourseArtwork } from '@/components/shared/CourseArtwork';
import { NewsletterBanner } from '@/components/shared/NewsletterBanner';
import { useAppState } from '@/components/providers/AppProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

const BLOG_FILTERS_FALLBACK = ['Tous', 'Tutoriels', 'JavaScript', 'React', 'Mobile', 'IA', 'Carrière'];

export default function BlogPage() {
  const { state } = useAppState();
  const [activeCategory, setActiveCategory] = useState('Tous');

  const livePosts = useQuery(api.blog.listPublishedPosts, {});
  const posts =
    livePosts && livePosts.length > 0
      ? livePosts.map((p) => ({
          id: String(p._id),
          slug: p.slug,
          title: p.title,
          category: p.category,
          excerpt: p.excerpt,
          readTime: p.readTime,
          publishedAt: p.publishedAt,
          featured: p.featured,
          accentVariant: p.accentVariant,
          iconText: p.iconText,
          associatedCourseSlug: p.associatedCourseSlug,
          tags: p.tags,
          sections: p.sections,
        }))
      : (state?.blogPosts ?? []);

  // Build category filters from real post data; keep 'Tous' first
  const blogFilters = posts.length > 0
    ? ['Tous', ...Array.from(new Set(posts.map((p) => p.category).filter(Boolean))).sort()]
    : BLOG_FILTERS_FALLBACK;
  const featured = posts.find((p) => p.featured) ?? posts[0];
  const featuredNumber = (() => {
    if (!featured) return 1;
    if (livePosts && livePosts.length > 0) {
      const orderedByCreation = [...livePosts].sort(
        (a, b) => a.createdAt - b.createdAt
      );
      const idx = orderedByCreation.findIndex(
        (p) => String(p._id) === featured.id
      );
      return idx >= 0 ? idx + 1 : 1;
    }
    const idx = posts.findIndex((p) => p.id === featured.id);
    return idx >= 0 ? posts.length - idx : 1;
  })();
  const filtered = posts.filter(
    (p) => activeCategory === 'Tous' || p.category === activeCategory
  );

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Navbar />

      <main className="flex-1 max-w-[1140px] w-full mx-auto px-4 sm:px-6 py-10 sm:py-12 space-y-10">
        {/* Header */}
        <div className="space-y-3 max-w-2xl">
          <p className="text-[11px] font-bold uppercase tracking-widest text-[#FF5218]">
            LE BLOG
          </p>
          <h1 className="text-3xl sm:text-[42px] font-extrabold tracking-tight text-foreground">
            Apprendre la tech, <span className="highlight-yellow">pas à pas</span>.
          </h1>
          <p className="text-sm sm:text-base text-muted-foreground">
            Tutoriels, plans d&apos;apprentissage et conseils de carrière : des articles courts
            écrits par les développeurs de l&apos;équipe Learnity.
          </p>
        </div>

        {/* Category Filters */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar -mx-4 px-4 pb-1 sm:mx-0 sm:px-0 sm:pb-0 sm:flex-wrap">
          {blogFilters.map((cat) => {
            const active = activeCategory === cat;
            return (
              <Button
                key={cat}
                type="button"
                variant={active ? 'default' : 'outline'}
                size="sm"
                onClick={() => setActiveCategory(cat)}
                className={`h-10 sm:h-9 px-4 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#141413] text-white hover:bg-[#2A2926]'
                    : 'bg-white border-input text-[#3D3B37] hover:border-[#141413] hover:bg-white'
                }`}
              >
                {cat}
              </Button>
            );
          })}
        </div>

        {/* Featured Split Banner matching Page 8 */}
        {featured && activeCategory === 'Tous' && (
          <Link
            href={`/blog/${featured.slug}`}
            className="group grid grid-cols-1 md:grid-cols-12 rounded-3xl overflow-hidden border border-border"
          >
            <div className="md:col-span-5 bg-[#FF5218] relative min-h-[128px] sm:min-h-[210px] p-6 sm:p-8 flex items-end justify-start">
              <div
                className="absolute top-5 right-5 sm:top-6 sm:right-6 w-12 h-12 sm:w-16 sm:h-16 rounded-full bg-[#141413]"
                aria-hidden="true"
              />
              <span className="font-sans font-extrabold text-[52px] sm:text-[84px] leading-none text-foreground">
                {featuredNumber}
              </span>
            </div>
            <div className="md:col-span-7 bg-[#141413] text-white p-7 sm:p-10 flex flex-col justify-center space-y-4">
              <Badge className="self-start h-auto px-2.5 py-1 rounded bg-[#FF5218] text-white text-[10px] font-bold uppercase tracking-wider">
                À LA UNE
              </Badge>
              <h2 className="text-xl sm:text-2xl font-extrabold leading-snug group-hover:text-[#FCE068] transition-colors">
                {featured.title}
              </h2>
              <p className="text-sm text-[#A6A199] leading-relaxed">{featured.excerpt}</p>
              <span className="text-xs font-bold text-[#FF5218]">Lire l&apos;article →</span>
            </div>
          </Link>
        )}

        {/* Articles Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {filtered.map((post) => (
            <Link
              key={post.id}
              href={`/blog/${post.slug}`}
              className="group rounded-2xl bg-white border border-border hover:border-[#141413] transition-all flex flex-col overflow-hidden"
            >
              <CourseArtwork
                variant={post.accentVariant}
                iconText={post.iconText}
                heightClass="h-36"
              />
              <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                <div className="space-y-2">
                  <Badge
                    variant="secondary"
                    className="h-auto px-2.5 py-0.5 rounded bg-muted text-[11px] font-semibold text-[#5C5953]"
                  >
                    {post.category}
                  </Badge>
                  <h2 className="text-base font-extrabold text-foreground leading-snug group-hover:text-[#FF5218] transition-colors">
                    {post.title}
                  </h2>
                </div>
                <p className="text-xs text-muted-foreground">{post.readTime}</p>
              </div>
            </Link>
          ))}
        </div>

        {/* Yellow Newsletter Banner */}
        <NewsletterBanner source="blog" />
      </main>

      <Footer />
    </div>
  );
}
