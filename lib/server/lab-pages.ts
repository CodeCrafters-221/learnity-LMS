import { hydrateStoreCoursesFromConvex } from './course-catalog-sync';
import { getSessionUser } from './session';
import { loadStoreAsync } from './store';

export async function getPracticeExercisePageData(slug: string) {
  const store = await loadStoreAsync();
  await hydrateStoreCoursesFromConvex(store, { isStaff: false });

  const exercise = (store.codingExercises ?? []).find((e) => e.slug === slug);
  if (exercise) {
    const allCourses = [...(store.courses ?? []), ...(store.renforcementCourses ?? [])];
    const linkedCourse = exercise.courseSlug
      ? allCourses.find((c) => c.slug === exercise.courseSlug)
      : undefined;

    return {
      kind: 'exercise' as const,
      exercise,
      courseHref: linkedCourse ? `/cours/${linkedCourse.slug}` : undefined,
      courseTitle: linkedCourse?.title,
    };
  }

  const challenge = (store.codingChallenges ?? []).find((c) => c.slug === slug);
  if (challenge) {
    return {
      kind: 'challenge' as const,
      challenge,
    };
  }

  return null;
}

export async function getProjectDetailPageData(slug: string) {
  const store = await loadStoreAsync();
  const user = await getSessionUser(store);
  await hydrateStoreCoursesFromConvex(store, { isStaff: false });

  const project = (store.guidedProjects ?? []).find((p) => p.slug === slug);
  if (!project) return null;

  const allCourses = [...(store.courses ?? []), ...(store.renforcementCourses ?? [])];
  const linkedCourse = project.courseSlug
    ? allCourses.find((c) => c.slug === project.courseSlug)
    : undefined;

  const sub = user
    ? (store.projectSubmissions ?? []).find(
        (s) => s.userId === user.id && s.projectSlug === slug
      )
    : undefined;

  return {
    project,
    courseHref: linkedCourse ? `/cours/${linkedCourse.slug}` : undefined,
    courseTitle: linkedCourse?.title,
    initialPublishedToPortfolio: Boolean(sub?.publishedToPortfolio),
  };
}
