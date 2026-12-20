import type { CategoryNode, Course } from '@/lib/core/types';
import { hydrateStoreCoursesFromConvex } from './course-catalog-sync';
import { loadStoreAsync } from './store';

export type PublicCourseCard = Pick<
  Course,
  | 'id'
  | 'slug'
  | 'title'
  | 'subtitle'
  | 'domain'
  | 'technology'
  | 'level'
  | 'format'
  | 'status'
  | 'isAvailable'
  | 'isNew'
  | 'iconText'
  | 'accentVariant'
  | 'lessonCount'
  | 'quizCount'
  | 'totalDuration'
  | 'lifetimePriceFcfa'
  | 'tags'
> & {
  publicLessonsCount: number;
};

export interface FormationsPageData {
  courses: PublicCourseCard[];
  categories: CategoryNode[];
}

export async function getFormationsPageData(): Promise<FormationsPageData> {
  const store = await loadStoreAsync();
  await hydrateStoreCoursesFromConvex(store, { isStaff: false });

  const courses: PublicCourseCard[] = (store.courses ?? [])
    .filter((c) => c.status !== 'Brouillon')
    .map((c) => ({
      id: c.id,
      slug: c.slug,
      title: c.title,
      subtitle: c.subtitle,
      domain: c.domain,
      technology: c.technology,
      level: c.level,
      format: c.format,
      status: c.status,
      isAvailable: c.isAvailable,
      isNew: c.isNew,
      iconText: c.iconText,
      accentVariant: c.accentVariant,
      lessonCount: c.lessonCount,
      quizCount: c.quizCount,
      totalDuration: c.totalDuration,
      lifetimePriceFcfa: c.lifetimePriceFcfa,
      tags: c.tags,
      publicLessonsCount: c.chapters
        .flatMap((ch) => ch.lessons)
        .filter((l) => l.previewRank !== null && l.previewRank !== undefined).length,
    }));

  return {
    courses,
    categories: store.categories ?? [],
  };
}
