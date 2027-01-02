import type { SanitizedCourse } from '@/components/providers/AppProvider';
import { getAccess } from '@/lib/core/access';
import { isStaffRole } from '@/lib/core/rbac';
import { canAccessUnchk } from '@/lib/core/unchk-access';
import type { Course, LiveSession, UeDirectoryItem } from '@/lib/core/types';
import { calculateCourseProgress } from '@/lib/core/xp';
import { hydrateUserSubscriptionsFromConvex } from './convex-sync';
import { hydrateStoreCoursesFromConvex } from './course-catalog-sync';
import { getSessionUser } from './session';
import { loadStoreAsync } from './store';

export interface UeQuizSummary {
  id: string;
  title: string;
  questionsCount: number;
}

export interface UeDetailPageData {
  ueItem: UeDirectoryItem;
  course: SanitizedCourse;
  ueProgress: number;
  ueQuiz: UeQuizSummary | null;
  liveForUe: LiveSession[];
}

function sanitizeUeCourse(course: Course, user: Awaited<ReturnType<typeof getSessionUser>>, entitlements: Parameters<typeof getAccess>[1]): SanitizedCourse {
  const access = getAccess(user, entitlements, course);
  const isStaff = isStaffRole(user?.role);
  return {
    ...course,
    accessInfo: {
      hasPaidEntitlement: access.hasPaidEntitlement,
      canAccessQuiz: access.canAccessQuiz,
      canDownloadResources: access.canDownloadResources,
      canEarnXp: access.canEarnXp,
      canAskQuestion: access.canAskQuestion,
      reason: access.reason,
    },
    chapters: course.chapters.map((ch) => ({
      ...ch,
      lessons: ch.lessons.map((l) => {
        const unlocked = access.canAccessLesson(l);
        return {
          ...l,
          unlocked,
          videoFileName: unlocked ? l.videoFileName : undefined,
          videoUrl: unlocked ? l.videoUrl : undefined,
          videoSourceType: unlocked ? l.videoSourceType : undefined,
          resources: access.canDownloadResources
            ? l.resources
            : l.resources?.map((r) => ({
                ...r,
                fileUrl: undefined,
                sourceType: undefined,
                locked: true,
              })),
          summary: unlocked
            ? l.summary
            : 'Contenu réservé aux membres disposant d’un accès actif.',
          contentMarkdown: unlocked ? l.contentMarkdown : undefined,
          contentBlocks: unlocked ? l.contentBlocks : undefined,
          codeSnippet: unlocked ? l.codeSnippet : undefined,
          sandboxUrl: unlocked ? l.sandboxUrl : undefined,
          keyTakeaway: unlocked ? l.keyTakeaway : undefined,
          exercise:
            unlocked && l.exercise
              ? {
                  ...l.exercise,
                  solutionCode: isStaff ? l.exercise.solutionCode : '',
                }
              : undefined,
        };
      }),
    })),
  };
}

export async function getUeDetailPageData(
  rawCode: string
): Promise<UeDetailPageData | null> {
  const code = decodeURIComponent(rawCode).trim();
  const store = await loadStoreAsync();
  const user = await getSessionUser(store);

  if (!canAccessUnchk(user)) {
    return null;
  }

  await hydrateStoreCoursesFromConvex(store, {
    isStaff: isStaffRole(user?.role),
    canAccessUnchk: canAccessUnchk(user),
  });
  await hydrateUserSubscriptionsFromConvex(store, user);

  const normalizedCode = code.toUpperCase();
  const ueItem = (store.ueDirectory ?? []).find(
    (u) => u.code.toUpperCase() === normalizedCode
  );
  const rawCourse = (store.renforcementCourses ?? []).find(
    (c) => c.ueCode?.toUpperCase() === normalizedCode
  );

  if (!ueItem || !rawCourse) return null;

  const course = sanitizeUeCourse(rawCourse, user, store.entitlements);
  const ueLessonIds = course.chapters.flatMap((ch) => ch.lessons.map((l) => l.id));
  const completedIds = user ? (store.completedLessonIds[user.id] ?? []) : [];
  const ueProgress = user ? calculateCourseProgress(completedIds, ueLessonIds) : 0;

  const matchedQuiz =
    store.quizzes.find((q) => q.courseId === course.id) ??
    store.quizzes.find((q) => q.id.toLowerCase().includes(ueItem.code.toLowerCase()));

  const ueQuiz: UeQuizSummary | null = matchedQuiz
    ? {
        id: matchedQuiz.id,
        title: matchedQuiz.title,
        questionsCount: matchedQuiz.questions.length,
      }
    : null;

  const liveForUe = (store.liveSessions ?? []).filter((s) => s.ueCode === ueItem.code);

  return {
    ueItem,
    course,
    ueProgress,
    ueQuiz,
    liveForUe,
  };
}
