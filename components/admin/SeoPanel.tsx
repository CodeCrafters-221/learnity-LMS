'use client';

import { useMemo, useState } from 'react';
import { useMutation, useQuery } from 'convex/react';
import {
  BookOpen,
  ExternalLink,
  Globe,
  Loader2,
  Newspaper,
  Pencil,
  Save,
  Search,
} from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import { isConvexConfigured } from '@/lib/convex/config';
import {
  DEFAULT_SITE_DESCRIPTION,
  DEFAULT_SITE_NAME,
  DEFAULT_SITE_TITLE,
  DEFAULT_TITLE_TEMPLATE,
  STATIC_SEO_ROUTES,
} from '@/lib/seo/config';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';

type SeoDraft = {
  targetType: 'global' | 'page' | 'course' | 'blog';
  targetId?: string;
  routeKey?: string;
  label: string;
  previewPath: string;
  fallbackTitle: string;
  fallbackDescription: string;
  siteName: string;
  titleTemplate: string;
  twitterHandle: string;
  metaTitle: string;
  metaDescription: string;
  ogImageUrl: string;
  canonicalUrl: string;
  keywordsText: string;
  noIndex: boolean;
};

function charCountClass(len: number, idealMax: number, hardMax: number) {
  if (len === 0) return 'text-[#8D8982]';
  if (len <= idealMax) return 'text-[#1D9A56]';
  if (len <= hardMax) return 'text-amber-600';
  return 'text-red-600';
}

export function SeoPanel() {
  const convexReady = isConvexConfigured();
  if (!convexReady) {
    return (
      <Card className="rounded-2xl bg-white border border-[#E8E5DE] ring-0 p-6 shadow-none">
        <p className="text-sm font-bold text-[#141413]">
          SEO dynamique actif en mode automatique
        </p>
        <p className="text-xs text-[#6E6B65] mt-1">
          Connecte Convex (`NEXT_PUBLIC_CONVEX_URL`) pour personnaliser les balises SEO
          en direct depuis l&apos;administration. Les balises automatiques, le sitemap
          dynamique (`/sitemap.xml`) et les images OpenGraph fonctionnent déjà.
        </p>
      </Card>
    );
  }

  return <SeoPanelConvex />;
}

function SeoPanelConvex() {
  const overview = useQuery(api.seo.listAdminSeoOverview, {});
  const upsertPageSeo = useMutation(api.seo.upsertPageSeo);
  const updateCourseSeo = useMutation(api.seo.updateCourseSeo);
  const updateBlogPostSeo = useMutation(api.seo.updateBlogPostSeo);

  const [section, setSection] = useState<'pages' | 'courses' | 'blog'>('pages');
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState<SeoDraft | null>(null);
  const [saving, setSaving] = useState(false);

  const settingsByRoute = useMemo(() => {
    const map = new Map<
      string,
      NonNullable<typeof overview>['settings'][number]
    >();
    for (const s of overview?.settings ?? []) {
      map.set(s.routeKey, s);
    }
    return map;
  }, [overview]);

  const globalSetting = settingsByRoute.get('global');

  const filteredCourses = useMemo(() => {
    const list = overview?.courses ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.slug.toLowerCase().includes(q) ||
        c.technology.toLowerCase().includes(q)
    );
  }, [overview, search]);

  const filteredPosts = useMemo(() => {
    const list = overview?.blogPosts ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.slug.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
    );
  }, [overview, search]);

  const openGlobalEditor = () => {
    setDraft({
      targetType: 'global',
      routeKey: 'global',
      label: 'Paramètres SEO globaux',
      previewPath: '/',
      fallbackTitle: DEFAULT_SITE_TITLE,
      fallbackDescription: DEFAULT_SITE_DESCRIPTION,
      siteName: globalSetting?.siteName ?? DEFAULT_SITE_NAME,
      titleTemplate: globalSetting?.titleTemplate ?? DEFAULT_TITLE_TEMPLATE,
      twitterHandle: globalSetting?.twitterHandle ?? '',
      metaTitle: globalSetting?.metaTitle ?? '',
      metaDescription: globalSetting?.metaDescription ?? '',
      ogImageUrl: globalSetting?.ogImageUrl ?? '',
      canonicalUrl: '',
      keywordsText: (globalSetting?.keywords ?? []).join(', '),
      noIndex: false,
    });
  };

  const openPageEditor = (route: (typeof STATIC_SEO_ROUTES)[number]) => {
    const existing = settingsByRoute.get(route.routeKey);
    setDraft({
      targetType: 'page',
      routeKey: route.routeKey,
      label: `${route.label} (${route.routeKey})`,
      previewPath: route.routeKey,
      fallbackTitle: route.defaultTitle,
      fallbackDescription: route.defaultDescription,
      siteName: '',
      titleTemplate: '',
      twitterHandle: '',
      metaTitle: existing?.metaTitle ?? '',
      metaDescription: existing?.metaDescription ?? '',
      ogImageUrl: existing?.ogImageUrl ?? '',
      canonicalUrl: existing?.canonicalUrl ?? '',
      keywordsText: (existing?.keywords ?? []).join(', '),
      noIndex: Boolean(existing?.noIndex),
    });
  };

  const openCourseEditor = (
    course: NonNullable<typeof overview>['courses'][number]
  ) => {
    const path =
      course.kind === 'reinforcement' && course.ueCode
        ? `/renforcement/ue/${course.ueCode}`
        : `/cours/${course.slug}`;
    setDraft({
      targetType: 'course',
      targetId: String(course.id),
      label: course.title,
      previewPath: path,
      fallbackTitle: `${course.title} — Formation ${course.technology} (${course.level})`,
      fallbackDescription: course.subtitle,
      siteName: '',
      titleTemplate: '',
      twitterHandle: '',
      metaTitle: course.seo?.metaTitle ?? '',
      metaDescription: course.seo?.metaDescription ?? '',
      ogImageUrl: course.seo?.ogImageUrl ?? '',
      canonicalUrl: course.seo?.canonicalUrl ?? '',
      keywordsText: (course.seo?.keywords ?? []).join(', '),
      noIndex: Boolean(course.seo?.noIndex),
    });
  };

  const openBlogEditor = (
    post: NonNullable<typeof overview>['blogPosts'][number]
  ) => {
    setDraft({
      targetType: 'blog',
      targetId: String(post.id),
      label: post.title,
      previewPath: `/blog/${post.slug}`,
      fallbackTitle: post.title,
      fallbackDescription: post.excerpt,
      siteName: '',
      titleTemplate: '',
      twitterHandle: '',
      metaTitle: post.seo?.metaTitle ?? '',
      metaDescription: post.seo?.metaDescription ?? '',
      ogImageUrl: post.seo?.ogImageUrl ?? '',
      canonicalUrl: post.seo?.canonicalUrl ?? '',
      keywordsText: (post.seo?.keywords ?? []).join(', '),
      noIndex: Boolean(post.seo?.noIndex),
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    setSaving(true);

    const keywords = draft.keywordsText
      .split(',')
      .map((k) => k.trim())
      .filter(Boolean);

    try {
      if (draft.targetType === 'global' || draft.targetType === 'page') {
        await upsertPageSeo({
          routeKey: draft.routeKey!,
          label: draft.label,
          siteName: draft.targetType === 'global' ? draft.siteName : undefined,
          titleTemplate:
            draft.targetType === 'global' ? draft.titleTemplate : undefined,
          twitterHandle:
            draft.targetType === 'global' ? draft.twitterHandle : undefined,
          metaTitle: draft.metaTitle,
          metaDescription: draft.metaDescription,
          ogImageUrl: draft.ogImageUrl,
          canonicalUrl: draft.canonicalUrl,
          keywords,
          noIndex: draft.noIndex,
        });
      } else if (draft.targetType === 'course' && draft.targetId) {
        await updateCourseSeo({
          courseId: draft.targetId as Id<'courses'>,
          seo: {
            metaTitle: draft.metaTitle || undefined,
            metaDescription: draft.metaDescription || undefined,
            ogImageUrl: draft.ogImageUrl || undefined,
            canonicalUrl: draft.canonicalUrl || undefined,
            keywords: keywords.length > 0 ? keywords : undefined,
            noIndex: draft.noIndex || undefined,
          },
        });
      } else if (draft.targetType === 'blog' && draft.targetId) {
        await updateBlogPostSeo({
          postId: draft.targetId as Id<'blogPosts'>,
          seo: {
            metaTitle: draft.metaTitle || undefined,
            metaDescription: draft.metaDescription || undefined,
            ogImageUrl: draft.ogImageUrl || undefined,
            canonicalUrl: draft.canonicalUrl || undefined,
            keywords: keywords.length > 0 ? keywords : undefined,
            noIndex: draft.noIndex || undefined,
          },
        });
      }

      toast.success('Métadonnées SEO enregistrées.');
      setDraft(null);
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : 'Impossible d’enregistrer les métadonnées SEO.'
      );
    } finally {
      setSaving(false);
    }
  };

  if (overview === undefined) {
    return (
      <Card className="rounded-2xl bg-white border border-[#E8E5DE] ring-0 p-8 shadow-none flex items-center justify-center gap-2 text-xs text-[#6E6B65]">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>Chargement de la configuration SEO…</span>
      </Card>
    );
  }

  const effectivePreviewTitle =
    draft?.metaTitle.trim() || draft?.fallbackTitle || DEFAULT_SITE_TITLE;
  const effectivePreviewDesc =
    draft?.metaDescription.trim() ||
    draft?.fallbackDescription ||
    DEFAULT_SITE_DESCRIPTION;

  return (
    <div className="space-y-6">
      {/* Header & Quick Technical Links */}
      <div className="flex flex-wrap items-end justify-between gap-4 pb-2 border-b border-[#E8E5DE]">
        <div>
          <h2 className="text-lg font-extrabold text-[#141413]">
            SEO Dynamique &amp; Indexation
          </h2>
          <p className="text-xs text-[#6E6B65] mt-0.5">
            Personnalise les titres, descriptions, images OpenGraph et règles
            d&apos;indexation sans redéployer. Les champs vides utilisent le
            générateur automatique.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            nativeButton={false}
            render={
              <a
                href="/sitemap.xml"
                target="_blank"
                rel="noopener noreferrer"
              />
            }
            className="h-9 px-3 rounded-xl border-[#D8D4CC] text-xs font-semibold text-[#141413]"
          >
            <ExternalLink className="w-3.5 h-3.5 mr-1.5" />
            sitemap.xml
          </Button>
          <Button
            type="button"
            variant="outline"
            nativeButton={false}
            render={
              <a
                href="/robots.txt"
                target="_blank"
                rel="noopener noreferrer"
              />
            }
            className="h-9 px-3 rounded-xl border-[#D8D4CC] text-xs font-semibold text-[#141413]"
          >
            <ExternalLink className="w-3.5 h-3.5 mr-1.5" />
            robots.txt
          </Button>
          <Button
            type="button"
            onClick={openGlobalEditor}
            className="h-9 px-4 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
          >
            <Globe className="w-3.5 h-3.5 mr-1.5" />
            Paramètres globaux
          </Button>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#EFECE6]">
          {[
            {
              id: 'pages' as const,
              label: `Pages vitrines (${STATIC_SEO_ROUTES.length})`,
              icon: Globe,
            },
            {
              id: 'courses' as const,
              label: `Cours & UE (${overview.courses.length})`,
              icon: BookOpen,
            },
            {
              id: 'blog' as const,
              label: `Blog (${overview.blogPosts.length})`,
              icon: Newspaper,
            },
          ].map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSection(item.id);
                  setSearch('');
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-white text-[#141413] shadow-xs'
                    : 'text-[#6E6B65] hover:text-[#141413]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>

        {section !== 'pages' && (
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-[#8D8982] absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filtrer par titre ou slug..."
              className="pl-8 h-9 rounded-xl border-[#D8D4CC] bg-white text-xs"
            />
          </div>
        )}
      </div>

      {/* Section: Static pages */}
      {section === 'pages' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {STATIC_SEO_ROUTES.map((route) => {
            const custom = settingsByRoute.get(route.routeKey);
            const hasOverride = Boolean(
              custom?.metaTitle ||
                custom?.metaDescription ||
                custom?.ogImageUrl ||
                custom?.noIndex
            );
            return (
              <Card
                key={route.routeKey}
                className="rounded-2xl bg-white border border-[#E8E5DE] ring-0 p-4 shadow-none"
              >
                <CardContent className="p-0 flex items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-extrabold text-[#141413]">
                        {route.label}
                      </span>
                      <code className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-[#F1EFEA] text-[#5C5953]">
                        {route.routeKey}
                      </code>
                      {custom?.noIndex ? (
                        <Badge className="bg-red-100 text-red-700 border-0 text-[10px] h-auto py-0.5 px-2">
                          noindex
                        </Badge>
                      ) : hasOverride ? (
                        <Badge className="bg-[#EAF7EF] text-[#1D9A56] border-0 text-[10px] h-auto py-0.5 px-2">
                          Personnalisé
                        </Badge>
                      ) : (
                        <Badge
                          variant="secondary"
                          className="bg-[#F1EFEA] text-[#6E6B65] text-[10px] h-auto py-0.5 px-2"
                        >
                          Auto
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs font-semibold text-[#3D3B37] truncate">
                      {custom?.metaTitle || route.defaultTitle}
                    </p>
                    <p className="text-[11px] text-[#6E6B65] line-clamp-2">
                      {custom?.metaDescription || route.defaultDescription}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => openPageEditor(route)}
                    className="shrink-0 h-8 px-2.5 rounded-lg border-[#D8D4CC] text-xs font-semibold cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5 mr-1" />
                    Éditer
                  </Button>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Section: Courses */}
      {section === 'courses' && (
        <div className="space-y-2.5">
          {filteredCourses.map((course) => {
            const hasCustom = Boolean(
              course.seo?.metaTitle ||
                course.seo?.metaDescription ||
                course.seo?.ogImageUrl ||
                course.seo?.noIndex
            );
            return (
              <Card
                key={course.id}
                className="rounded-2xl bg-white border border-[#E8E5DE] ring-0 p-4 shadow-none"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-extrabold text-[#141413]">
                        {course.title}
                      </span>
                      <Badge
                        variant="secondary"
                        className="bg-[#F1EFEA] text-[#5C5953] text-[10px] h-auto py-0.5 px-2"
                      >
                        {course.status}
                      </Badge>
                      {course.seo?.noIndex ? (
                        <Badge className="bg-red-100 text-red-700 border-0 text-[10px] h-auto py-0.5 px-2">
                          noindex
                        </Badge>
                      ) : hasCustom ? (
                        <Badge className="bg-[#EAF7EF] text-[#1D9A56] border-0 text-[10px] h-auto py-0.5 px-2">
                          SEO personnalisé
                        </Badge>
                      ) : null}
                    </div>
                    <p className="text-[11px] font-mono text-[#8D8982]">
                      {course.kind === 'reinforcement' && course.ueCode
                        ? `/renforcement/ue/${course.ueCode}`
                        : `/cours/${course.slug}`}
                    </p>
                    <p className="text-xs text-[#6E6B65] line-clamp-1">
                      {course.seo?.metaDescription || course.subtitle}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => openCourseEditor(course)}
                    className="h-8 px-3 rounded-lg border-[#D8D4CC] text-xs font-semibold cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5 mr-1.5" />
                    SEO
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Section: Blog */}
      {section === 'blog' && (
        <div className="space-y-2.5">
          {filteredPosts.map((post) => {
            const hasCustom = Boolean(
              post.seo?.metaTitle ||
                post.seo?.metaDescription ||
                post.seo?.ogImageUrl ||
                post.seo?.noIndex
            );
            return (
              <Card
                key={post.id}
                className="rounded-2xl bg-white border border-[#E8E5DE] ring-0 p-4 shadow-none"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-extrabold text-[#141413]">
                        {post.title}
                      </span>
                      <Badge
                        variant="secondary"
                        className="bg-[#F1EFEA] text-[#5C5953] text-[10px] h-auto py-0.5 px-2"
                      >
                        {post.status === 'published' ? 'Publié' : 'Brouillon'}
                      </Badge>
                      {post.seo?.noIndex ? (
                        <Badge className="bg-red-100 text-red-700 border-0 text-[10px] h-auto py-0.5 px-2">
                          noindex
                        </Badge>
                      ) : hasCustom ? (
                        <Badge className="bg-[#EAF7EF] text-[#1D9A56] border-0 text-[10px] h-auto py-0.5 px-2">
                          SEO personnalisé
                        </Badge>
                      ) : null}
                    </div>
                    <p className="text-[11px] font-mono text-[#8D8982]">
                      /blog/{post.slug}
                    </p>
                    <p className="text-xs text-[#6E6B65] line-clamp-1">
                      {post.seo?.metaDescription || post.excerpt}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => openBlogEditor(post)}
                    className="h-8 px-3 rounded-lg border-[#D8D4CC] text-xs font-semibold cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5 mr-1.5" />
                    SEO
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* SEO Editor Dialog with live SERP preview */}
      <Dialog
        open={Boolean(draft)}
        onOpenChange={(open) => {
          if (!open) setDraft(null);
        }}
      >
        <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-[#E8E5DE] bg-white p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-extrabold text-[#141413]">
              Éditer le SEO — {draft?.label}
            </DialogTitle>
            <DialogDescription className="text-xs text-[#6E6B65]">
              Laisse un champ vide pour conserver la génération automatique.
            </DialogDescription>
          </DialogHeader>

          {draft && (
            <form onSubmit={handleSave} className="space-y-4">
              {/* Live Google SERP Preview */}
              <div className="rounded-xl border border-[#E8E5DE] bg-[#FAF8F5] p-4 space-y-1">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#8D8982]">
                  Aperçu Google (SERP)
                </p>
                <p className="text-xs text-[#1D9A56] font-mono truncate">
                  learnity.sn{draft.previewPath === '/' ? '' : draft.previewPath}
                </p>
                <p className="text-base font-bold text-[#1A0DAB] leading-snug line-clamp-1">
                  {effectivePreviewTitle}
                </p>
                <p className="text-xs text-[#4D5156] leading-relaxed line-clamp-2">
                  {effectivePreviewDesc}
                </p>
              </div>

              {draft.targetType === 'global' && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold">Nom du site</Label>
                    <Input
                      value={draft.siteName}
                      onChange={(e) =>
                        setDraft({ ...draft, siteName: e.target.value })
                      }
                      placeholder={DEFAULT_SITE_NAME}
                      className="h-9 rounded-xl text-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold">Modèle de titre</Label>
                    <Input
                      value={draft.titleTemplate}
                      onChange={(e) =>
                        setDraft({ ...draft, titleTemplate: e.target.value })
                      }
                      placeholder="%s | Learnity"
                      className="h-9 rounded-xl text-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold">Compte X / Twitter</Label>
                    <Input
                      value={draft.twitterHandle}
                      onChange={(e) =>
                        setDraft({ ...draft, twitterHandle: e.target.value })
                      }
                      placeholder="@learnity"
                      className="h-9 rounded-xl text-xs"
                    />
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-bold">Meta Title</Label>
                  <span
                    className={`text-[11px] font-mono ${charCountClass(
                      effectivePreviewTitle.length,
                      60,
                      70
                    )}`}
                  >
                    {effectivePreviewTitle.length} / 60 car.
                  </span>
                </div>
                <Input
                  value={draft.metaTitle}
                  onChange={(e) =>
                    setDraft({ ...draft, metaTitle: e.target.value })
                  }
                  placeholder={draft.fallbackTitle}
                  className="h-9 rounded-xl text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-bold">Meta Description</Label>
                  <span
                    className={`text-[11px] font-mono ${charCountClass(
                      effectivePreviewDesc.length,
                      155,
                      165
                    )}`}
                  >
                    {effectivePreviewDesc.length} / 155 car.
                  </span>
                </div>
                <Textarea
                  value={draft.metaDescription}
                  onChange={(e) =>
                    setDraft({ ...draft, metaDescription: e.target.value })
                  }
                  placeholder={draft.fallbackDescription}
                  rows={3}
                  className="rounded-xl text-xs"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold">
                    Image OpenGraph (URL optionnelle)
                  </Label>
                  <Input
                    value={draft.ogImageUrl}
                    onChange={(e) =>
                      setDraft({ ...draft, ogImageUrl: e.target.value })
                    }
                    placeholder="Auto (carte OG dynamique Learnity)"
                    className="h-9 rounded-xl text-xs"
                  />
                </div>
                {draft.targetType !== 'global' && (
                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold">
                      URL Canonique (optionnelle)
                    </Label>
                    <Input
                      value={draft.canonicalUrl}
                      onChange={(e) =>
                        setDraft({ ...draft, canonicalUrl: e.target.value })
                      }
                      placeholder={draft.previewPath}
                      className="h-9 rounded-xl text-xs"
                    />
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-bold">
                  Mots-clés (séparés par des virgules)
                </Label>
                <Input
                  value={draft.keywordsText}
                  onChange={(e) =>
                    setDraft({ ...draft, keywordsText: e.target.value })
                  }
                  placeholder="formation JavaScript, apprendre à coder, UNCHK"
                  className="h-9 rounded-xl text-xs"
                />
              </div>

              {draft.targetType !== 'global' && (
                <div className="flex items-center justify-between rounded-xl border border-[#E8E5DE] p-3">
                  <div>
                    <p className="text-xs font-bold text-[#141413]">
                      Exclure de l&apos;indexation (noindex)
                    </p>
                    <p className="text-[11px] text-[#6E6B65]">
                      Masque cette page de Google et du sitemap.xml.
                    </p>
                  </div>
                  <Switch
                    checked={draft.noIndex}
                    onCheckedChange={(checked) =>
                      setDraft({ ...draft, noIndex: Boolean(checked) })
                    }
                  />
                </div>
              )}

              <DialogFooter className="pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setDraft(null)}
                  className="h-9 rounded-xl text-xs font-semibold cursor-pointer"
                >
                  Annuler
                </Button>
                <Button
                  type="submit"
                  disabled={saving}
                  className="h-9 px-4 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold cursor-pointer"
                >
                  {saving ? (
                    <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5 mr-1.5" />
                  )}
                  Enregistrer
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
