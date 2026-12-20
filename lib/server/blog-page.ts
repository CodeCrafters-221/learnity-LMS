import { fetchQuery } from 'convex/nextjs';
import { api } from '@/convex/_generated/api';
import type { BlogPost } from '@/lib/core/types';
import { isConvexConfigured } from '@/lib/convex/config';
import { hydrateStoreCoursesFromConvex } from './course-catalog-sync';
import { loadStoreAsync } from './store';

export interface BlogArticleData extends BlogPost {
  authorName: string;
}

export interface BlogArticlePageData {
  post: BlogArticleData;
  relatedPosts: Array<{
    id: string;
    slug: string;
    title: string;
    category: string;
  }>;
  associatedCourse: {
    slug: string;
    title: string;
    iconText: string;
  } | null;
}

async function safeConvexQuery<T>(fn: () => Promise<T>): Promise<T | null> {
  if (!isConvexConfigured()) return null;
  try {
    return await fn();
  } catch {
    return null;
  }
}

export async function getBlogArticlePageData(
  slug: string
): Promise<BlogArticlePageData | null> {
  const [livePost, liveAll, store] = await Promise.all([
    safeConvexQuery(() => fetchQuery(api.blog.getPostBySlug, { slug })),
    safeConvexQuery(() => fetchQuery(api.blog.listPublishedPosts, {})),
    loadStoreAsync(),
  ]);

  const mappedLivePost: BlogArticleData | null = livePost
    ? {
        id: String(livePost._id),
        slug: livePost.slug,
        title: livePost.title,
        category: livePost.category,
        excerpt: livePost.excerpt,
        readTime: livePost.readTime,
        publishedAt: livePost.publishedAt,
        featured: livePost.featured,
        accentVariant: livePost.accentVariant,
        iconText: livePost.iconText,
        associatedCourseSlug: livePost.associatedCourseSlug,
        tags: livePost.tags,
        sections: livePost.sections,
        authorName: livePost.authorName || 'Équipe Learnity',
      }
    : null;

  const fallbackPost = (store.blogPosts ?? []).find((p) => p.slug === slug);
  const post: BlogArticleData | null =
    mappedLivePost ??
    (fallbackPost ? { ...fallbackPost, authorName: 'Équipe Learnity' } : null);

  if (!post) return null;

  const allPosts =
    liveAll && liveAll.length > 0
      ? liveAll.map((p) => ({
          id: String(p._id),
          slug: p.slug,
          title: p.title,
          category: p.category,
        }))
      : (store.blogPosts ?? []).map((p) => ({
          id: p.id,
          slug: p.slug,
          title: p.title,
          category: p.category,
        }));

  const relatedPosts = allPosts.filter((p) => p.slug !== post.slug).slice(0, 3);

  let associatedCourse: BlogArticlePageData['associatedCourse'] = null;
  if (post.associatedCourseSlug) {
    await hydrateStoreCoursesFromConvex(store, { isStaff: false });
    const found = (store.courses ?? []).find(
      (c) => c.slug === post.associatedCourseSlug
    );
    if (found) {
      associatedCourse = {
        slug: found.slug,
        title: found.title,
        iconText: found.iconText,
      };
    }
  }

  return {
    post,
    relatedPosts,
    associatedCourse,
  };
}
