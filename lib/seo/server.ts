import type { Metadata } from 'next';
import { fetchQuery } from 'convex/nextjs';
import { api } from '@/convex/_generated/api';
import { isConvexConfigured } from '@/lib/convex/config';
import { loadStoreAsync } from '@/lib/server/store';
import {
  DEFAULT_KEYWORDS,
  DEFAULT_SITE_DESCRIPTION,
  DEFAULT_SITE_NAME,
  DEFAULT_SITE_TITLE,
  getStaticRoutePreset,
  STATIC_SEO_ROUTES,
} from './config';
import { buildMetadata, type SeoOverrideInput } from './metadata';

export interface CourseSeoRecord {
  id: string;
  slug: string;
  kind: 'training' | 'reinforcement';
  title: string;
  subtitle: string;
  domain: string;
  technology: string;
  level: string;
  format: string;
  status: string;
  lifetimePriceFcfa: number;
  lessonCount: number;
  quizCount: number;
  totalDuration: string;
  tags: string[];
  ueCode?: string;
  semester?: string;
  credits?: number;
  seo?: SeoOverrideInput;
  updatedAt: number;
  reviewCount: number;
  ratingValue: number | null;
}

export interface BlogSeoRecord {
  id: string;
  slug: string;
  title: string;
  category: string;
  excerpt: string;
  readTime: string;
  publishedAt: string;
  authorName: string;
  tags: string[];
  status: string;
  seo?: SeoOverrideInput;
  createdAt?: number;
  updatedAt: number;
}

export interface UeSeoRecord {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  ueCode: string;
  semester?: string;
  credits?: number;
  level: string;
  lessonCount: number;
  totalDuration: string;
  tags: string[];
  status: string;
  seo?: SeoOverrideInput;
  updatedAt: number;
}

export interface LessonSeoRecord {
  courseTitle: string;
  courseSlug: string;
  courseStatus: string;
  courseDomain: string;
  courseTechnology: string;
  lessonId: string;
  lessonTitle: string;
  lessonSummary: string;
  lessonDuration: string;
  lessonType: string;
  isFreePreview: boolean;
  updatedAt: number;
}

export interface ExerciseSeoRecord {
  slug: string;
  title: string;
  description: string;
  category: string;
  difficulty: string;
  isPublished: boolean;
  seo?: SeoOverrideInput;
  updatedAt: number;
}

export interface ProjectSeoRecord {
  slug: string;
  title: string;
  tagline: string;
  description: string;
  difficulty: string;
  skills: string[];
  isPublished: boolean;
  seo?: SeoOverrideInput;
  updatedAt: number;
}

export interface SitemapDataResult {
  courses: Array<{ slug: string; updatedAt: number }>;
  reinforcementUes: Array<{ slug: string; ueCode: string; updatedAt: number }>;
  blogPosts: Array<{ slug: string; updatedAt: number }>;
  exercises: Array<{ slug: string; updatedAt: number }>;
  projects: Array<{ slug: string; updatedAt: number }>;
  pageOverrides: Array<{ routeKey: string; noIndex: boolean; updatedAt: number }>;
}

async function safeConvexQuery<T>(fn: () => Promise<T>): Promise<T | null> {
  if (!isConvexConfigured()) return null;
  try {
    return await fn();
  } catch {
    return null;
  }
}

export async function getDynamicPageSeo(routeKey: string) {
  const res = await safeConvexQuery(() =>
    fetchQuery(api.seo.getPageSeo, { routeKey })
  );
  return {
    global: res?.global ?? null,
    page: res?.page ?? null,
  };
}

export async function buildStaticRouteMetadata(
  routeKey: string,
  overrides?: {
    canonicalPath?: string;
    absoluteTitle?: boolean;
  }
): Promise<Metadata> {
  const preset = getStaticRoutePreset(routeKey);
  const { global, page } = await getDynamicPageSeo(routeKey);

  const siteName = global?.siteName || DEFAULT_SITE_NAME;
  const title =
    page?.metaTitle ||
    preset?.defaultTitle ||
    global?.metaTitle ||
    DEFAULT_SITE_TITLE;
  const description =
    page?.metaDescription ||
    preset?.defaultDescription ||
    global?.metaDescription ||
    DEFAULT_SITE_DESCRIPTION;
  const ogImage = page?.ogImageUrl || global?.ogImageUrl || null;
  const keywords =
    page?.keywords ??
    preset?.defaultKeywords ??
    global?.keywords ??
    DEFAULT_KEYWORDS;

  return buildMetadata({
    title,
    description,
    path: overrides?.canonicalPath ?? routeKey,
    canonicalOverride: page?.canonicalUrl ?? null,
    absoluteTitle: overrides?.absoluteTitle ?? routeKey === '/',
    ogImage,
    keywords,
    noIndex: Boolean(page?.noIndex),
    siteName,
    twitterHandle: global?.twitterHandle,
  });
}

export async function getCourseSeoData(slug: string): Promise<CourseSeoRecord | null> {
  const live = await safeConvexQuery(() =>
    fetchQuery(api.seo.getCourseSeoBySlug, { slug })
  );
  if (live) {
    return live as CourseSeoRecord;
  }

  try {
    const store = await loadStoreAsync();
    const all = [...store.courses, ...store.renforcementCourses];
    const found = all.find((c) => c.slug === slug || c.id === slug);
    if (!found) return null;

    const reviews = store.reviews.filter((r) => r.courseId === found.id);
    const reviewCount = reviews.length;
    const ratingValue =
      reviewCount > 0
        ? Number(
            (reviews.reduce((sum, r) => sum + r.rating, 0) / reviewCount).toFixed(1)
          )
        : null;

    return {
      id: found.id,
      slug: found.slug,
      kind: found.kind,
      title: found.title,
      subtitle: found.subtitle,
      domain: found.domain,
      technology: found.technology,
      level: found.level,
      format: found.format,
      status: found.status,
      lifetimePriceFcfa: found.lifetimePriceFcfa,
      lessonCount: found.lessonCount,
      quizCount: found.quizCount,
      totalDuration: found.totalDuration,
      tags: found.tags,
      ueCode: found.ueCode,
      semester: found.semester,
      credits: found.credits,
      updatedAt: Date.now(),
      reviewCount,
      ratingValue,
    };
  } catch {
    return null;
  }
}

export async function getBlogSeoData(slug: string): Promise<BlogSeoRecord | null> {
  const live = await safeConvexQuery(() =>
    fetchQuery(api.seo.getBlogSeoBySlug, { slug })
  );
  if (live) {
    return live as BlogSeoRecord;
  }

  try {
    const store = await loadStoreAsync();
    const found = store.blogPosts.find((p) => p.slug === slug);
    if (!found) return null;

    return {
      id: found.id,
      slug: found.slug,
      title: found.title,
      category: found.category,
      excerpt: found.excerpt,
      readTime: found.readTime,
      publishedAt: found.publishedAt,
      authorName: 'Équipe Learnity',
      tags: found.tags,
      status: 'published',
      updatedAt: Date.now(),
    };
  } catch {
    return null;
  }
}

export async function getUeSeoData(code: string): Promise<UeSeoRecord | null> {
  const live = await safeConvexQuery(() =>
    fetchQuery(api.seo.getUeSeoByCode, { code })
  );
  if (live) {
    return live as UeSeoRecord;
  }

  try {
    const store = await loadStoreAsync();
    const normalized = code.trim().toLowerCase();
    const found = store.renforcementCourses.find(
      (c) =>
        (c.ueCode && c.ueCode.toLowerCase() === normalized) ||
        c.slug.toLowerCase() === normalized
    );
    if (!found) return null;

    return {
      id: found.id,
      slug: found.slug,
      title: found.title,
      subtitle: found.subtitle,
      ueCode: found.ueCode ?? code.toUpperCase(),
      semester: found.semester,
      credits: found.credits,
      level: found.level,
      lessonCount: found.lessonCount,
      totalDuration: found.totalDuration,
      tags: found.tags,
      status: found.status,
      updatedAt: Date.now(),
    };
  } catch {
    return null;
  }
}

export async function getLessonSeoData(
  courseSlug: string,
  lessonId: string
): Promise<LessonSeoRecord | null> {
  const live = await safeConvexQuery(() =>
    fetchQuery(api.seo.getLessonSeo, { courseSlug, lessonId })
  );
  if (live) {
    return live as LessonSeoRecord;
  }

  try {
    const store = await loadStoreAsync();
    const all = [...store.courses, ...store.renforcementCourses];
    const course = all.find((c) => c.slug === courseSlug || c.id === courseSlug);
    if (!course) return null;
    const lesson = course.chapters
      .flatMap((ch) => ch.lessons)
      .find((l) => l.id === lessonId);
    if (!lesson) return null;

    return {
      courseTitle: course.title,
      courseSlug: course.slug,
      courseStatus: course.status,
      courseDomain: course.domain,
      courseTechnology: course.technology,
      lessonId: lesson.id,
      lessonTitle: lesson.title,
      lessonSummary: lesson.summary,
      lessonDuration: lesson.duration,
      lessonType: lesson.type,
      isFreePreview: lesson.previewRank === 1 || lesson.previewRank === 2 || lesson.previewRank === 3,
      updatedAt: Date.now(),
    };
  } catch {
    return null;
  }
}

export async function getExerciseSeoData(
  slug: string
): Promise<ExerciseSeoRecord | null> {
  const live = await safeConvexQuery(() =>
    fetchQuery(api.seo.getExerciseSeoBySlug, { slug })
  );
  if (live) {
    return live as ExerciseSeoRecord;
  }

  try {
    const store = await loadStoreAsync();
    const found = (store.codingExercises ?? []).find((e) => e.slug === slug);
    if (!found) return null;

    return {
      slug: found.slug,
      title: found.title,
      description: found.description,
      category: found.category,
      difficulty: found.difficulty,
      isPublished: true,
      updatedAt: Date.now(),
    };
  } catch {
    return null;
  }
}

export async function getProjectSeoData(
  slug: string
): Promise<ProjectSeoRecord | null> {
  const live = await safeConvexQuery(() =>
    fetchQuery(api.seo.getProjectSeoBySlug, { slug })
  );
  if (live) {
    return live as ProjectSeoRecord;
  }

  try {
    const store = await loadStoreAsync();
    const found = (store.guidedProjects ?? []).find((p) => p.slug === slug);
    if (!found) return null;

    return {
      slug: found.slug,
      title: found.title,
      tagline: found.tagline,
      description: found.description,
      difficulty: found.difficulty,
      skills: found.skills,
      isPublished: true,
      updatedAt: Date.now(),
    };
  } catch {
    return null;
  }
}

export async function getCertificateSeoData(certId: string) {
  const live = await safeConvexQuery(() =>
    fetchQuery(api.seo.getCertificateSeo, { certId })
  );
  return live ?? null;
}

export async function getDynamicSitemapData(): Promise<SitemapDataResult> {
  const live = await safeConvexQuery(() => fetchQuery(api.seo.getSitemapData, {}));
  if (live) {
    return live as SitemapDataResult;
  }

  try {
    const store = await loadStoreAsync();
    const now = Date.now();
    return {
      courses: store.courses
        .filter((c) => c.status === 'Publié')
        .map((c) => ({ slug: c.slug, updatedAt: now })),
      reinforcementUes: store.renforcementCourses
        .filter((c) => c.status === 'Publié')
        .map((c) => ({ slug: c.slug, ueCode: c.ueCode ?? c.slug, updatedAt: now })),
      blogPosts: store.blogPosts.map((p) => ({ slug: p.slug, updatedAt: now })),
      exercises: (store.codingExercises ?? []).map((e) => ({
        slug: e.slug,
        updatedAt: now,
      })),
      projects: (store.guidedProjects ?? []).map((p) => ({
        slug: p.slug,
        updatedAt: now,
      })),
      pageOverrides: STATIC_SEO_ROUTES.map((r) => ({
        routeKey: r.routeKey,
        noIndex: false,
        updatedAt: now,
      })),
    };
  } catch {
    return {
      courses: [],
      reinforcementUes: [],
      blogPosts: [],
      exercises: [],
      projects: [],
      pageOverrides: [],
    };
  }
}
