import { getAccess, isEntitlementActive } from '@/lib/core/access';
import { computeCourseRealStats } from '@/lib/core/course-stats';
import { isStaffRole } from '@/lib/core/rbac';
import { canAccessUnchk } from '@/lib/core/unchk-access';
import type { CourseReview, Lesson } from '@/lib/core/types';
import { calculateCourseProgress } from '@/lib/core/xp';
import {
  hydrateStorePlansFromConvex,
  hydrateUserSubscriptionsFromConvex,
} from './convex-sync';
import { hydrateStoreCoursesFromConvex } from './course-catalog-sync';
import { getSessionUser } from './session';
import { loadStoreAsync } from './store';

export interface CourseProgramLesson {
  id: string;
  title: string;
  duration: string;
  type: Lesson['type'];
  previewRank?: Lesson['previewRank'];
  quizId?: string;
  unlocked: boolean;
}

export interface CourseProgramChapter {
  id: string;
  order: number;
  title: string;
  lessons: CourseProgramLesson[];
}

export interface CourseLinkedExerciseSummary {
  id: string;
  slug: string;
  title: string;
  description: string;
  difficulty: string;
  xpReward: number;
  durationMinutes: number;
  testCount: number;
}

export interface CourseLinkedProjectSummary {
  id: string;
  slug: string;
  title: string;
  tagline: string;
  difficulty: string;
  xpReward: number;
  estimatedHours: string;
  testCount: number;
}

export interface CourseDetailPageData {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  domain: string;
  technology: string;
  level: string;
  format: string;
  formatLabel: string;
  status: string;
  isAvailable: boolean;
  isNew?: boolean;
  iconText: string;
  lessonCount: number;
  quizCount: number;
  hasFinalTest: boolean;
  totalDuration: string;
  lifetimePriceFcfa: number;
  prerequisites: string;
  prerequisiteCourseSlug?: string;
  prerequisiteCourseTitle: string | null;
  objectives: string[];
  chapters: CourseProgramChapter[];
  linkedExercises: CourseLinkedExerciseSummary[];
  linkedProjects: CourseLinkedProjectSummary[];
  reviews: CourseReview[];
  firstLessonId: string | null;
  initialIsFavorite: boolean;
  initialProgressPct: number;
  /** True when the viewer can open every lesson (Premium, lifetime purchase, free course, or staff). */
  hasFullAccess: boolean;
  accessKind: 'premium' | 'lifetime' | 'free' | 'staff' | 'none';
}

export async function getCourseDetailPageData(
  slug: string
): Promise<CourseDetailPageData | null> {
  const store = await loadStoreAsync();
  const user = await getSessionUser(store);

  await Promise.all([
    hydrateStoreCoursesFromConvex(store, {
      isStaff: isStaffRole(user?.role),
    }),
    hydrateStorePlansFromConvex(store),
  ]);
  await hydrateUserSubscriptionsFromConvex(store, user);

  const allowUnchk = canAccessUnchk(user);
  const allCourses = allowUnchk
    ? [...(store.courses ?? []), ...(store.renforcementCourses ?? [])]
    : [...(store.courses ?? [])];
  const course = allCourses.find((c) => c.slug === slug || c.id === slug);
  if (!course) return null;
  if (course.kind === 'reinforcement' && !allowUnchk) return null;

  const access = getAccess(user, store.entitlements, course);
  const isCourseBlocked = course.status === 'Bientôt' || course.isAvailable === false;

  const userEntitlements = user
    ? store.entitlements.filter((e) => e.userId === user.id && isEntitlementActive(e))
    : [];
  const ownsLifetime = userEntitlements.some(
    (e) => e.scope === 'course' && e.courseId === course.id
  );
  const hasActivePremium = userEntitlements.some((e) => e.scope === 'all_courses');
  const isFreeCourse = course.lifetimePriceFcfa === 0;
  const hasFullAccess =
    !isCourseBlocked &&
    (access.hasPaidEntitlement || (Boolean(user) && isFreeCourse));
  const accessKind: CourseDetailPageData['accessKind'] = !hasFullAccess
    ? 'none'
    : ownsLifetime
      ? 'lifetime'
      : hasActivePremium
        ? 'premium'
        : Boolean(user) && isFreeCourse
          ? 'free'
          : 'staff';

  const chapters: CourseProgramChapter[] = course.chapters.map((ch) => ({
    id: ch.id,
    order: ch.order,
    title: ch.title,
    lessons: ch.lessons.map((l) => ({
      id: l.id,
      title: l.title,
      duration: l.duration,
      type: l.type,
      previewRank: l.previewRank,
      quizId: l.quizId,
      unlocked: !isCourseBlocked && access.canAccessLesson(l),
    })),
  }));

  const allLessonIds = chapters.flatMap((ch) => ch.lessons.map((l) => l.id));
  const firstLessonId = allLessonIds[0] ?? null;

  const completedIds = user ? (store.completedLessonIds[user.id] ?? []) : [];
  const favoriteIds = user ? (store.favoriteCourseIds[user.id] ?? []) : [];

  const linkedExercises: CourseLinkedExerciseSummary[] = (store.codingExercises ?? [])
    .filter((e) => e.courseSlug === course.slug)
    .map((e) => ({
      id: e.id,
      slug: e.slug,
      title: e.title,
      description: e.description,
      difficulty: e.difficulty,
      xpReward: e.xpReward,
      durationMinutes: e.durationMinutes,
      testCount: e.tests.length,
    }));

  const linkedProjects: CourseLinkedProjectSummary[] = (store.guidedProjects ?? [])
    .filter((p) => p.courseSlug === course.slug)
    .map((p) => ({
      id: p.id,
      slug: p.slug,
      title: p.title,
      tagline: p.tagline,
      difficulty: p.difficulty,
      xpReward: p.xpReward,
      estimatedHours: p.estimatedHours,
      testCount: p.tests.length,
    }));

  const prereqCourse = course.prerequisiteCourseSlug
    ? store.courses.find((c) => c.slug === course.prerequisiteCourseSlug)
    : null;

  const reviews = (store.reviews ?? []).filter((r) => r.courseId === course.id);
  const realStats = computeCourseRealStats(course);

  return {
    id: course.id,
    slug: course.slug,
    title: course.title,
    subtitle: course.subtitle,
    domain: course.domain,
    technology: course.technology,
    level: course.level,
    format: realStats.primaryFormat,
    formatLabel: realStats.formatLabel,
    status: course.status,
    isAvailable: course.isAvailable !== false,
    isNew: course.isNew,
    iconText: course.iconText,
    lessonCount: realStats.lessonCount,
    quizCount: realStats.quizCount,
    hasFinalTest: realStats.hasFinalTest,
    totalDuration: realStats.totalDuration,
    lifetimePriceFcfa: course.lifetimePriceFcfa,
    prerequisites: course.prerequisites,
    prerequisiteCourseSlug: course.prerequisiteCourseSlug,
    prerequisiteCourseTitle: prereqCourse?.title ?? null,
    objectives: course.objectives,
    chapters,
    linkedExercises,
    linkedProjects,
    reviews,
    firstLessonId,
    initialIsFavorite: favoriteIds.includes(course.id),
    initialProgressPct: user ? calculateCourseProgress(completedIds, allLessonIds) : 0,
    hasFullAccess,
    accessKind,
  };
}
