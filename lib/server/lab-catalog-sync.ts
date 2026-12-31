import { ConvexHttpClient } from 'convex/browser';
import { api } from '@/convex/_generated/api';
import type {
  CodingChallenge,
  CodingExercise,
  GuidedProject,
} from '@/lib/core/lab-types';
import { getConvexUrl, isConvexConfigured } from '@/lib/convex/config';
import { getConvexAuthNextServer } from '@/lib/convex/server';
import {
  CODING_CHALLENGES,
  CODING_EXERCISES,
  GUIDED_PROJECTS,
} from '@/lib/data/lab-seed';
import { saveStore, type ServerStore } from './store';

const LAB_HYDRATE_TTL_MS = 60_000;

type LabAuthScope = 'staff' | 'public';

interface LabSyncCache {
  lastSyncedAt: Record<LabAuthScope, number>;
  inFlight: Record<LabAuthScope, Promise<boolean> | null>;
}

const globalForLabSync = globalThis as unknown as {
  __learnityLabCatalogSyncCache?: LabSyncCache;
};

function getLabSyncCache(): LabSyncCache {
  if (!globalForLabSync.__learnityLabCatalogSyncCache) {
    globalForLabSync.__learnityLabCatalogSyncCache = {
      lastSyncedAt: { staff: 0, public: 0 },
      inFlight: { staff: null, public: null },
    };
  }
  return globalForLabSync.__learnityLabCatalogSyncCache;
}

export function invalidateLabCatalogCache(): void {
  const cache = getLabSyncCache();
  cache.lastSyncedAt.staff = 0;
  cache.lastSyncedAt.public = 0;
}

function mapConvexExercise(doc: {
  _id: string;
  slug: string;
  title: string;
  description: string;
  category: CodingExercise['category'];
  primaryLanguage: CodingExercise['primaryLanguage'];
  difficulty: CodingExercise['difficulty'];
  durationMinutes: number;
  xpReward: number;
  courseSlug?: string;
  objectives: string[];
  instructions: string[];
  validationCriteria: string[];
  starterFiles: CodingExercise['starterFiles'];
  tests: CodingExercise['tests'];
  solutionFiles: CodingExercise['solutionFiles'];
  solutionExplanation: string;
  sandboxUrl?: string;
  scrimSteps?: CodingExercise['scrimSteps'];
  isPublished: boolean;
}): CodingExercise {
  return {
    id: String(doc._id),
    slug: doc.slug,
    title: doc.title,
    description: doc.description,
    category: doc.category,
    primaryLanguage: doc.primaryLanguage,
    difficulty: doc.difficulty,
    durationMinutes: doc.durationMinutes,
    xpReward: doc.xpReward,
    courseSlug: doc.courseSlug,
    objectives: doc.objectives,
    instructions: doc.instructions,
    validationCriteria: doc.validationCriteria,
    starterFiles: doc.starterFiles,
    tests: doc.tests,
    solutionFiles: doc.solutionFiles,
    solutionExplanation: doc.solutionExplanation,
    sandboxUrl: doc.sandboxUrl,
    scrimSteps: doc.scrimSteps,
    isPublished: doc.isPublished,
  };
}

function mapConvexChallenge(doc: {
  _id: string;
  slug: string;
  title: string;
  description: string;
  primaryLanguage: CodingChallenge['primaryLanguage'];
  difficulty: CodingChallenge['difficulty'];
  estimatedMinutes: number;
  xpReward: number;
  tags: string[];
  objectives: string[];
  instructions: string[];
  validationCriteria: string[];
  starterFiles: CodingChallenge['starterFiles'];
  tests: CodingChallenge['tests'];
  solutionFiles: CodingChallenge['solutionFiles'];
  solutionExplanation: string;
  sandboxUrl?: string;
  scrimSteps?: CodingChallenge['scrimSteps'];
  isPublished: boolean;
}): CodingChallenge {
  return {
    id: String(doc._id),
    slug: doc.slug,
    title: doc.title,
    description: doc.description,
    primaryLanguage: doc.primaryLanguage,
    difficulty: doc.difficulty,
    estimatedMinutes: doc.estimatedMinutes,
    xpReward: doc.xpReward,
    tags: doc.tags,
    objectives: doc.objectives,
    instructions: doc.instructions,
    validationCriteria: doc.validationCriteria,
    starterFiles: doc.starterFiles,
    tests: doc.tests,
    solutionFiles: doc.solutionFiles,
    solutionExplanation: doc.solutionExplanation,
    sandboxUrl: doc.sandboxUrl,
    scrimSteps: doc.scrimSteps,
    isPublished: doc.isPublished,
  };
}

function mapConvexProject(doc: {
  _id: string;
  slug: string;
  title: string;
  tagline: string;
  description: string;
  difficulty: GuidedProject['difficulty'];
  estimatedHours: string;
  xpReward: number;
  courseSlug?: string;
  skills: string[];
  accentVariant: GuidedProject['accentVariant'];
  objectives: string[];
  instructions: string[];
  validationCriteria: string[];
  starterFiles: GuidedProject['starterFiles'];
  tests: GuidedProject['tests'];
  solutionFiles: GuidedProject['solutionFiles'];
  solutionExplanation: string;
  scrimSteps?: GuidedProject['scrimSteps'];
  isPublished: boolean;
}): GuidedProject {
  return {
    id: String(doc._id),
    slug: doc.slug,
    title: doc.title,
    tagline: doc.tagline,
    description: doc.description,
    difficulty: doc.difficulty,
    estimatedHours: doc.estimatedHours,
    xpReward: doc.xpReward,
    courseSlug: doc.courseSlug,
    skills: doc.skills,
    accentVariant: doc.accentVariant,
    objectives: doc.objectives,
    instructions: doc.instructions,
    validationCriteria: doc.validationCriteria,
    starterFiles: doc.starterFiles,
    tests: doc.tests,
    solutionFiles: doc.solutionFiles,
    solutionExplanation: doc.solutionExplanation,
    scrimSteps: doc.scrimSteps,
    isPublished: doc.isPublished,
  };
}

function cloneSeedCatalog() {
  return {
    exercises: structuredClone(CODING_EXERCISES),
    challenges: structuredClone(CODING_CHALLENGES),
    projects: structuredClone(GUIDED_PROJECTS),
  };
}

/**
 * Hydrates `store.codingExercises`, `store.codingChallenges`, and
 * `store.guidedProjects` from Convex (primary source of truth).
 * When Convex is not configured, unreachable, or has not been seeded yet,
 * falls back once to the built-in `lab-seed.ts` catalog so `/pratique`,
 * `/admin/pratique`, and `/projets` are populated out of the box without
 * resurrecting items an admin intentionally deleted later.
 */
export async function hydrateStoreLabFromConvex(
  store: ServerStore,
  options?: { force?: boolean; isStaff?: boolean }
): Promise<boolean> {
  const authScope: LabAuthScope = options?.isStaff ? 'staff' : 'public';
  const cache = getLabSyncCache();
  const now = Date.now();

  const needsInitialSeed =
    !store.labSeeded &&
    (store.codingExercises?.length ?? 0) === 0 &&
    (store.codingChallenges?.length ?? 0) === 0 &&
    (store.guidedProjects?.length ?? 0) === 0;

  if (
    !options?.force &&
    !needsInitialSeed &&
    now - cache.lastSyncedAt[authScope] < LAB_HYDRATE_TTL_MS
  ) {
    return false;
  }

  if (!options?.force && cache.inFlight[authScope]) {
    return cache.inFlight[authScope]!;
  }

  const run = (async (): Promise<boolean> => {

  let convexExercises: CodingExercise[] | null = null;
  let convexChallenges: CodingChallenge[] | null = null;
  let convexProjects: GuidedProject[] | null = null;

  const convexUrl = getConvexUrl();
  if (isConvexConfigured() && convexUrl) {
    try {
      const convexServer = getConvexAuthNextServer();
      const isAuthed = Boolean(
        convexServer && (await convexServer.isAuthenticated().catch(() => false))
      );

      if (isAuthed && convexServer && options?.isStaff) {
        const [exAdmin, chAdmin, prAdmin] = await Promise.all([
          convexServer.fetchAuthQuery(api.codingExercises.listAllForAdmin, {}).catch(() => null),
          convexServer.fetchAuthQuery(api.codingChallenges.listAllForAdmin, {}).catch(() => null),
          convexServer.fetchAuthQuery(api.projects.listAllForAdmin, {}).catch(() => null),
        ]);

        // If staff user is not admin (listAllForAdmin returns []), fall back to published list
        const [exPub, chPub, prPub] = await Promise.all([
          exAdmin && exAdmin.length > 0
            ? Promise.resolve(exAdmin)
            : convexServer
                .fetchAuthQuery(api.codingExercises.listPublishedExercises, {})
                .catch(() => null),
          chAdmin && chAdmin.length > 0
            ? Promise.resolve(chAdmin)
            : convexServer
                .fetchAuthQuery(api.codingChallenges.listPublishedChallenges, {})
                .catch(() => null),
          prAdmin && prAdmin.length > 0
            ? Promise.resolve(prAdmin)
            : convexServer
                .fetchAuthQuery(api.projects.listPublishedProjects, {})
                .catch(() => null),
        ]);

        if (Array.isArray(exPub)) convexExercises = exPub.map(mapConvexExercise);
        if (Array.isArray(chPub)) convexChallenges = chPub.map(mapConvexChallenge);
        if (Array.isArray(prPub)) convexProjects = prPub.map(mapConvexProject);
      } else {
        const client = new ConvexHttpClient(convexUrl);
        const [exRes, chRes, prRes] = await Promise.all([
          client.query(api.codingExercises.listPublishedExercises, {}).catch(() => null),
          client.query(api.codingChallenges.listPublishedChallenges, {}).catch(() => null),
          client.query(api.projects.listPublishedProjects, {}).catch(() => null),
        ]);

        if (Array.isArray(exRes)) convexExercises = exRes.map(mapConvexExercise);
        if (Array.isArray(chRes)) convexChallenges = chRes.map(mapConvexChallenge);
        if (Array.isArray(prRes)) convexProjects = prRes.map(mapConvexProject);
      }
    } catch (err) {
      console.warn(
        '[lab-catalog-sync] Convex lab hydration failed, using local fallback:',
        err instanceof Error ? err.message : String(err)
      );
    }
  }

  let changed = false;
  const seed = !store.labSeeded ? cloneSeedCatalog() : null;

  if (convexExercises && convexExercises.length > 0) {
    if (JSON.stringify(store.codingExercises) !== JSON.stringify(convexExercises)) {
      store.codingExercises = convexExercises;
      changed = true;
    }
  } else if (seed && store.codingExercises.length === 0) {
    store.codingExercises = seed.exercises;
    changed = true;
  }

  if (convexChallenges && convexChallenges.length > 0) {
    if (JSON.stringify(store.codingChallenges) !== JSON.stringify(convexChallenges)) {
      store.codingChallenges = convexChallenges;
      changed = true;
    }
  } else if (seed && store.codingChallenges.length === 0) {
    store.codingChallenges = seed.challenges;
    changed = true;
  }

  if (convexProjects && convexProjects.length > 0) {
    if (JSON.stringify(store.guidedProjects) !== JSON.stringify(convexProjects)) {
      store.guidedProjects = convexProjects;
      changed = true;
    }
  } else if (seed && store.guidedProjects.length === 0) {
    store.guidedProjects = seed.projects;
    changed = true;
  }

  if (!store.labSeeded) {
    store.labSeeded = true;
    changed = true;
  }

  cache.lastSyncedAt[authScope] = Date.now();

  if (changed) {
    saveStore(store);
  }
  return changed;
  })();

  cache.inFlight[authScope] = run;
  return run.finally(() => {
    if (cache.inFlight[authScope] === run) {
      cache.inFlight[authScope] = null;
    }
  });
}
