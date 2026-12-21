'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from 'convex/react';
import { toast } from 'sonner';
import { api } from '@/convex/_generated/api';
import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';
import { CourseArtwork } from '@/components/shared/CourseArtwork';
import { useAppState } from '@/components/providers/AppProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

const BLOG_FILTERS_FALLBACK = ['Tous', 'Tutoriels', 'JavaScript', 'React', 'Mobile', 'IA', 'Carrière'];

export default function BlogPage() {
  const { state } = useAppState();
  const [activeCategory, setActiveCategory] = useState('Tous');
  const [email, setEmail] = useState('');
  const [subMessage, setSubMessage] = useState('');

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
  const filtered = posts.filter(
    (p) => activeCategory === 'Tous' || p.category === activeCategory
  );

  const handleSubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/newsletter', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'newsletter', email }),
    });
    const data = await res.json();
    const msg = data.message || data.error;
    setSubMessage(msg);
    if (res.ok) {
      setEmail('');
      toast.success(msg || 'Inscription à la newsletter confirmée.');
    } else {
      toast.error(msg || "Impossible de s'abonner.");
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF8F5]">
      <Navbar />

      <main className="flex-1 max-w-[1140px] w-full mx-auto px-4 sm:px-6 py-10 sm:py-12 space-y-10">
        {/* Header */}
        <div className="space-y-3 max-w-2xl">
          <p className="text-[11px] font-bold uppercase tracking-widest text-[#FF5218]">
            LE BLOG
          </p>
          <h1 className="text-3xl sm:text-[42px] font-extrabold tracking-tight text-[#141413]">
            Apprendre la tech, <span className="highlight-yellow">pas à pas</span>.
          </h1>
          <p className="text-sm sm:text-base text-[#6E6B65]">
            Tutoriels, plans d&apos;apprentissage et conseils de carrière : des articles courts
            écrits par les développeurs de l&apos;équipe Learnity.
          </p>
        </div>

        {/* Category Filters */}
        <div className="flex items-center gap-2 flex-wrap">
          {blogFilters.map((cat) => {
            const active = activeCategory === cat;
            return (
              <Button
                key={cat}
                type="button"
                variant={active ? 'default' : 'outline'}
                size="sm"
                onClick={() => setActiveCategory(cat)}
                className={`h-9 px-4 rounded-full text-xs font-semibold whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#141413] text-white hover:bg-[#2A2926]'
                    : 'bg-white border-[#D8D4CC] text-[#3D3B37] hover:border-[#141413] hover:bg-white'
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
            className="group grid grid-cols-1 md:grid-cols-12 rounded-3xl overflow-hidden border border-[#E8E5DE]"
          >
            <div className="md:col-span-5 bg-[#FF5218] relative min-h-[210px] p-8 flex items-end justify-start">
              <div
                className="absolute top-6 right-6 w-16 h-16 rounded-full bg-[#141413]"
                aria-hidden="true"
              />
              <span className="font-sans font-extrabold text-[84px] leading-none text-[#141413]">
                3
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
              className="group rounded-2xl bg-white border border-[#E8E5DE] hover:border-[#141413] transition-all flex flex-col overflow-hidden"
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
                    className="h-auto px-2.5 py-0.5 rounded bg-[#F1EFEA] text-[11px] font-semibold text-[#5C5953]"
                  >
                    {post.category}
                  </Badge>
                  <h2 className="text-base font-extrabold text-[#141413] leading-snug group-hover:text-[#FF5218] transition-colors">
                    {post.title}
                  </h2>
                </div>
                <p className="text-xs text-[#6E6B65]">{post.readTime}</p>
              </div>
            </Link>
          ))}
        </div>

        {/* Yellow Newsletter Banner */}
        <div className="rounded-3xl bg-[#FCE068] border border-[#EBD055] p-7 sm:p-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-1.5">
            <h2 className="text-xl font-extrabold text-[#141413]">
              Un tutoriel tech chaque semaine
            </h2>
            <p className="text-sm text-[#5E4E10]">
              Dans ta boîte mail, le dimanche soir. Désinscription en un clic.
            </p>
          </div>
          <form onSubmit={handleSubscribe} className="flex flex-col sm:flex-row gap-3 w-full lg:w-auto">
            <Input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="toi@exemple.com"
              aria-label="Ton e-mail"
              required
              className="h-11 px-4 rounded-xl bg-white border-[#D8C25B] text-sm text-[#141413] sm:w-64"
            />
            <Button
              type="submit"
              className="h-11 px-6 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-sm font-bold whitespace-nowrap cursor-pointer"
            >
              S&apos;abonner
            </Button>
          </form>
        </div>
        {subMessage && (
          <p className="text-center text-sm font-semibold text-[#1D9A56]">{subMessage}</p>
        )}
      </main>

      <Footer />
    </div>
  );
}
