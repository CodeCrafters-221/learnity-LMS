import { computeCourseRealStats } from '@/lib/core/course-stats';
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
  | 'showOnLanding'
  | 'isNew'
  | 'iconText'
  | 'accentVariant'
  | 'coverColor'
  | 'coverImageUrl'
  | 'lessonCount'
  | 'quizCount'
  | 'totalDuration'
  | 'lifetimePriceFcfa'
  | 'tags'
> & {
  formatLabel: string;
  publicLessonsCount: number;
};

export interface FormationsPageData {
  courses: PublicCourseCard[];
  categories: CategoryNode[];
}

export async function getFormationsPageData(): Promise<FormationsPageData> {
  const store = await loadStoreAsync();
  await hydrateStoreCoursesFromConvex(store, {
    isStaff: false,
    canAccessUnchk: false,
  });

  const courses: PublicCourseCard[] = (store.courses ?? [])
    .filter(
      (c) =>
        c.kind === 'training' &&
        c.status !== 'Brouillon' &&
        c.status !== 'Archivé'
    )
    .map((c) => {
      const stats = computeCourseRealStats(c);
      return {
        id: c.id,
        slug: c.slug,
        title: c.title,
        subtitle: c.subtitle,
        domain: c.domain,
        technology: c.technology,
        level: c.level,
        format: stats.primaryFormat,
        formatLabel: stats.formatLabel,
        status: c.status,
        isAvailable: c.isAvailable,
        showOnLanding: c.showOnLanding,
        isNew: c.isNew,
        iconText: c.iconText,
        accentVariant: c.accentVariant,
        coverColor: c.coverColor,
        coverImageUrl: c.coverImageUrl,
        lessonCount: stats.lessonCount,
        quizCount: stats.quizCount,
        totalDuration: stats.totalDuration,
        lifetimePriceFcfa: c.lifetimePriceFcfa,
        tags: c.tags,
        publicLessonsCount: c.chapters
          .flatMap((ch) => ch.lessons)
          .filter((l) => l.previewRank !== null && l.previewRank !== undefined).length,
      };
    });

  return {
    courses,
    categories: store.categories ?? [],
  };
}
