import { fetchQuery } from 'convex/nextjs';
import { api } from '@/convex/_generated/api';
import { isConvexConfigured } from '@/lib/convex/config';
import type {
  CodingChallenge,
  CodingExercise,
  GuidedProject,
} from '@/lib/core/lab-types';
import {
  CODING_CHALLENGES,
  CODING_EXERCISES,
  GUIDED_PROJECTS,
} from '@/lib/data/lab-seed';
import { hydrateStoreCoursesFromConvex } from './course-catalog-sync';
import { getSessionUser } from './session';
import { loadStoreAsync } from './store';

async function safeConvexFetch<T>(fn: () => Promise<T>): Promise<T | null> {
  if (!isConvexConfigured()) return null;
  try {
    return await fn();
  } catch {
    return null;
  }
}

export async function getPracticeExercisePageData(slug: string) {
  const store = await loadStoreAsync();
  await hydrateStoreCoursesFromConvex(store, { isStaff: false });

  const allCourses = [
    ...(store.courses ?? []),
    ...(store.renforcementCourses ?? []),
  ];

  // 1. Primary source: Convex (published exercises & challenges)
  const convexExercise = await safeConvexFetch(() =>
    fetchQuery(api.codingExercises.getBySlug, { slug })
  );
  if (convexExercise) {
    const exercise: CodingExercise = {
      id: String(convexExercise._id),
      slug: convexExercise.slug,
      title: convexExercise.title,
      description: convexExercise.description,
      category: convexExercise.category,
      primaryLanguage: convexExercise.primaryLanguage,
      difficulty: convexExercise.difficulty,
      durationMinutes: convexExercise.durationMinutes,
      xpReward: convexExercise.xpReward,
      courseSlug: convexExercise.courseSlug,
      objectives: convexExercise.objectives,
      instructions: convexExercise.instructions,
      validationCriteria: convexExercise.validationCriteria,
      starterFiles: convexExercise.starterFiles,
      tests: convexExercise.tests,
      solutionFiles: convexExercise.solutionFiles,
      solutionExplanation: convexExercise.solutionExplanation,
      sandboxUrl: convexExercise.sandboxUrl,
      scrimSteps: convexExercise.scrimSteps,
      isPublished: convexExercise.isPublished,
    };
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

  const convexChallenge = await safeConvexFetch(() =>
    fetchQuery(api.codingChallenges.getBySlug, { slug })
  );
  if (convexChallenge) {
    const challenge: CodingChallenge = {
      id: String(convexChallenge._id),
      slug: convexChallenge.slug,
      title: convexChallenge.title,
      description: convexChallenge.description,
      primaryLanguage: convexChallenge.primaryLanguage,
      difficulty: convexChallenge.difficulty,
      estimatedMinutes: convexChallenge.estimatedMinutes,
      xpReward: convexChallenge.xpReward,
      tags: convexChallenge.tags,
      objectives: convexChallenge.objectives,
      instructions: convexChallenge.instructions,
      validationCriteria: convexChallenge.validationCriteria,
      starterFiles: convexChallenge.starterFiles,
      tests: convexChallenge.tests,
      solutionFiles: convexChallenge.solutionFiles,
      solutionExplanation: convexChallenge.solutionExplanation,
      sandboxUrl: convexChallenge.sandboxUrl,
      scrimSteps: convexChallenge.scrimSteps,
      isPublished: convexChallenge.isPublished,
    };

    return {
      kind: 'challenge' as const,
      challenge,
    };
  }

  // 2. Fallback: local store / seed catalog
  const exercise =
    (store.codingExercises ?? []).find((e) => e.slug === slug) ??
    CODING_EXERCISES.find((e) => e.slug === slug && e.isPublished);
  if (exercise) {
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

  const challenge =
    (store.codingChallenges ?? []).find((c) => c.slug === slug) ??
    CODING_CHALLENGES.find((c) => c.slug === slug && c.isPublished);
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

  let project: GuidedProject | undefined;

  const convexProject = await safeConvexFetch(() =>
    fetchQuery(api.projects.getBySlug, { slug })
  );
  if (convexProject) {
    project = {
      id: String(convexProject._id),
      slug: convexProject.slug,
      title: convexProject.title,
      tagline: convexProject.tagline,
      description: convexProject.description,
      difficulty: convexProject.difficulty,
      estimatedHours: convexProject.estimatedHours,
      xpReward: convexProject.xpReward,
      courseSlug: convexProject.courseSlug,
      skills: convexProject.skills,
      accentVariant: convexProject.accentVariant,
      objectives: convexProject.objectives,
      instructions: convexProject.instructions,
      validationCriteria: convexProject.validationCriteria,
      starterFiles: convexProject.starterFiles,
      tests: convexProject.tests,
      solutionFiles: convexProject.solutionFiles,
      solutionExplanation: convexProject.solutionExplanation,
      scrimSteps: convexProject.scrimSteps,
      isPublished: convexProject.isPublished,
    };
  } else {
    project =
      (store.guidedProjects ?? []).find((p) => p.slug === slug) ??
      GUIDED_PROJECTS.find((p) => p.slug === slug && p.isPublished);
  }

  if (!project) return null;

  const allCourses = [
    ...(store.courses ?? []),
    ...(store.renforcementCourses ?? []),
  ];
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
