import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isConvexConfigured } from '@/lib/convex/config';
import type {
  BlogPost,
  CategoryNode,
  ContactMessage,
  Course,
  CourseReview,
  Entitlement,
  FiliereItem,
  Flashcard,
  LessonQuestion,
  LiveSession,
  PaymentRecord,
  Plan,
  ProbableQuestion,
  Quiz,
  QuizAttempt,
  UeDirectoryItem,
  User,
  XpEvent,
} from '@/lib/core/types';
import type {
  AiConversation,
  AiLearningPath,
  AiPreferences,
  AiQuizDraft,
  AiStudentAnalysis,
} from '@/lib/core/ai-types';
import type { StoredAiUsageEntry } from '@/lib/core/ai-quota';
import type { LiveAdminConfig } from '@/lib/live/types';
import { LEARNITY_PLANS } from '@/lib/core/plans';
import type {
  CodingChallenge,
  CodingExercise,
  CourseProjectWorkspace,
  ExerciseSubmission,
  GuidedProject,
  LabWorkspaceDraft,
  ProjectSubmission,
  StudentPortfolioProfile,
} from '@/lib/core/lab-types';
import {
  CODING_CHALLENGES,
  CODING_EXERCISES,
  DEFAULT_PORTFOLIO_PROFILE,
  GUIDED_PROJECTS,
} from '@/lib/data/lab-seed';
import {
  BLOG_POSTS,
  CATEGORIES,
  COURSES,
  createDefaultEntitlements,
  DEFAULT_USER,
  FILIERES,
  FLASHCARDS,
  INITIAL_LESSON_QUESTIONS,
  INITIAL_PAYMENTS,
  INITIAL_QUIZ_ATTEMPTS,
  INITIAL_REVIEWS,
  INITIAL_XP_EVENTS,
  LEADERBOARD_PEERS,
  LIVE_SESSIONS,
  PROBABLE_QUESTIONS,
  QUIZZES,
  RENFORCEMENT_COURSES,
  UE_DIRECTORY,
} from '@/lib/data/seed';

export interface AuditLogEntry {
  id: string;
  actor: string;
  action: string;
  target: string;
  date: string;
}

export interface PasswordResetToken {
  token: string;
  userId: string;
  email: string;
  expiresAt: string;
}

export interface ServerStore {
  users: User[];
  passwordHashes: Record<string, string>; // server-only scrypt hashes
  passwordResetTokens: PasswordResetToken[]; // server-only expiring reset tokens
  adminAccessHash: string | null; // server-only first-run claimed admin hash
  currentUserId: string | null;
  entitlements: Entitlement[];
  plans: Plan[];
  categories: CategoryNode[];
  courses: Course[];
  renforcementCourses: Course[];
  filieres: FiliereItem[];
  ueDirectory: UeDirectoryItem[];
  quizzes: Quiz[];
  quizAttempts: QuizAttempt[];
  xpEvents: XpEvent[];
  completedLessonIds: Record<string, string[]>; // userId -> lessonIds
  completedExerciseIds: Record<string, string[]>; // userId -> lessonIds
  favoriteCourseIds: Record<string, string[]>; // userId -> courseIds
  knownQuestionIds: Record<string, string[]>; // userId -> probableQuestionIds
  reviewQuestionIds: Record<string, string[]>; // userId -> probableQuestionIds
  prepaChecklistIds: Record<string, string[]>; // userId -> `${ueCode}:${itemId}`
  payments: PaymentRecord[];
  reviews: CourseReview[];
  lessonQuestions: LessonQuestion[];
  blogPosts: BlogPost[];
  liveSessions: LiveSession[];
  probableQuestions: ProbableQuestion[];
  flashcards: Flashcard[];
  newsletterEmails: string[];
  contactMessages: ContactMessage[];
  auditLogs: AuditLogEntry[];
  leaderboardPeers: { name: string; xp: number; isCurrentUser?: boolean }[];
  // Phase 2 Interactive Lab & Portfolio
  codingExercises: CodingExercise[];
  codingChallenges: CodingChallenge[];
  guidedProjects: GuidedProject[];
  exerciseSubmissions: ExerciseSubmission[];
  labDrafts: Record<string, LabWorkspaceDraft[]>;
  courseWorkspaces: Record<string, CourseProjectWorkspace[]>;
  projectSubmissions: ProjectSubmission[];
  portfolioProfiles: Record<string, StudentPortfolioProfile>;
  // Phase 3 AI Pedagogical Ecosystem
  aiPreferences: Record<string, AiPreferences>;
  aiConversations: AiConversation[];
  aiLearningPaths: Record<string, AiLearningPath>;
  aiQuizDrafts: AiQuizDraft[];
  aiStudentAnalyses: Record<string, AiStudentAnalysis>;
  aiUsageQuotas: StoredAiUsageEntry[];
  liveConfig?: LiveAdminConfig;
  // Explicit tombstones so migrations never resurrect admin-deleted seeded entities
  deletedCourseIds?: string[];
  deletedQuizIds?: string[];
  // Tracks whether initial Lab catalog fallback seed has already been applied
  labSeeded?: boolean;
}

const STORE_PATH = path.join(os.tmpdir(), 'learnity-v2-store.json');

/**
 * Seeds the canonical plan catalog when the store has none (fresh store, legacy
 * store written before plans existed, or stale in-memory cache). Returns true
 * when the store was modified.
 */
function ensurePlansHydrated(store: ServerStore): boolean {
  if (!Array.isArray(store.plans) || store.plans.length === 0) {
    store.plans = LEARNITY_PLANS.map((plan) => ({
      ...plan,
      features: [...plan.features],
      scopes: [...plan.scopes],
    }));
    return true;
  }
  return false;
}

function hydrateStoreMigrations(store: ServerStore): ServerStore {
  if (!store.passwordHashes || typeof store.passwordHashes !== 'object') {
    store.passwordHashes = {};
  }
  if (!Array.isArray(store.passwordResetTokens)) {
    store.passwordResetTokens = [];
  }
  if (store.adminAccessHash === undefined) {
    store.adminAccessHash = null;
  }
  if (!Array.isArray(store.filieres)) store.filieres = [];
  if (!Array.isArray(store.ueDirectory)) store.ueDirectory = [];
  if (!Array.isArray(store.categories)) store.categories = [];
  if (!Array.isArray(store.courses)) store.courses = [];
  if (!Array.isArray(store.renforcementCourses)) store.renforcementCourses = [];
  if (!Array.isArray(store.quizzes)) store.quizzes = [];
  if (!Array.isArray(store.probableQuestions)) store.probableQuestions = [];
  if (!Array.isArray(store.flashcards)) store.flashcards = [];
  if (!Array.isArray(store.liveSessions)) store.liveSessions = [];
  ensurePlansHydrated(store);
  if (!store.prepaChecklistIds || typeof store.prepaChecklistIds !== 'object') {
    store.prepaChecklistIds = {};
  }
  if (!Array.isArray(store.contactMessages)) {
    store.contactMessages = [];
  }
  if (!Array.isArray(store.deletedCourseIds)) {
    store.deletedCourseIds = [];
  }
  if (!Array.isArray(store.deletedQuizIds)) {
    store.deletedQuizIds = [];
  }
  if (!Array.isArray(store.codingExercises)) store.codingExercises = [];
  if (!Array.isArray(store.codingChallenges)) store.codingChallenges = [];
  if (!Array.isArray(store.guidedProjects)) store.guidedProjects = [];
  if (!Array.isArray(store.exerciseSubmissions)) {
    store.exerciseSubmissions = [];
  }
  if (!store.labDrafts || typeof store.labDrafts !== 'object') {
    store.labDrafts = {};
  }
  if (!store.courseWorkspaces || typeof store.courseWorkspaces !== 'object') {
    store.courseWorkspaces = {};
  }
  if (!Array.isArray(store.projectSubmissions)) {
    store.projectSubmissions = [];
  }
  if (!store.portfolioProfiles || typeof store.portfolioProfiles !== 'object') {
    store.portfolioProfiles = {};
  }
  if (!store.aiPreferences || typeof store.aiPreferences !== 'object') {
    store.aiPreferences = {};
  }
  if (!Array.isArray(store.aiConversations)) {
    store.aiConversations = [];
  }
  if (!store.aiLearningPaths || typeof store.aiLearningPaths !== 'object') {
    store.aiLearningPaths = {};
  }
  if (!Array.isArray(store.aiQuizDrafts)) {
    store.aiQuizDrafts = [];
  }
  if (!store.aiStudentAnalyses || typeof store.aiStudentAnalyses !== 'object') {
    store.aiStudentAnalyses = {};
  }
  if (!Array.isArray(store.aiUsageQuotas)) {
    store.aiUsageQuotas = [];
  }

  pruneOrphanedCourseArtifacts(store);
  return store;
}

export function purgeDeletedCourseArtifacts(
  store: ServerStore,
  courseId: string,
  removedLessonIds: string[] = []
): void {
  if (!Array.isArray(store.deletedCourseIds)) {
    store.deletedCourseIds = [];
  }
  if (!store.deletedCourseIds.includes(courseId)) {
    store.deletedCourseIds.push(courseId);
  }

  if (!Array.isArray(store.deletedQuizIds)) {
    store.deletedQuizIds = [];
  }
  for (const q of store.quizzes ?? []) {
    if (q.courseId === courseId && !store.deletedQuizIds.includes(q.id)) {
      store.deletedQuizIds.push(q.id);
    }
  }

  store.quizzes = (store.quizzes ?? []).filter((q) => q.courseId !== courseId);
  store.aiQuizDrafts = (store.aiQuizDrafts ?? []).filter((d) => d.courseId !== courseId);
  store.reviews = (store.reviews ?? []).filter((r) => r.courseId !== courseId);

  if (store.favoriteCourseIds && typeof store.favoriteCourseIds === 'object') {
    for (const uid of Object.keys(store.favoriteCourseIds)) {
      store.favoriteCourseIds[uid] = (store.favoriteCourseIds[uid] ?? []).filter(
        (id) => id !== courseId
      );
    }
  }

  if (removedLessonIds.length > 0) {
    const lessonSet = new Set(removedLessonIds);
    store.lessonQuestions = (store.lessonQuestions ?? []).filter(
      (lq) => !lessonSet.has(lq.lessonId)
    );
    for (const map of [store.completedLessonIds, store.completedExerciseIds]) {
      if (map && typeof map === 'object') {
        for (const uid of Object.keys(map)) {
          map[uid] = (map[uid] ?? []).filter((id) => !lessonSet.has(id));
        }
      }
    }
  }
}

export function pruneOrphanedCourseArtifacts(store: ServerStore): boolean {
  const allCourses = [...(store.courses ?? []), ...(store.renforcementCourses ?? [])];
  const validCourseIds = new Set(allCourses.map((c) => c.id));
  const validLessonIds = new Set(
    allCourses.flatMap((c) => c.chapters.flatMap((ch) => ch.lessons.map((l) => l.id)))
  );
  let changed = false;

  const prevQuizzesLen = store.quizzes?.length ?? 0;
  store.quizzes = (store.quizzes ?? []).filter((q) => validCourseIds.has(q.courseId));
  if (store.quizzes.length !== prevQuizzesLen) changed = true;

  const validQuizIds = new Set(store.quizzes.map((q) => q.id));

  const prevDraftsLen = store.aiQuizDrafts?.length ?? 0;
  store.aiQuizDrafts = (store.aiQuizDrafts ?? []).filter((d) => validCourseIds.has(d.courseId));
  if (store.aiQuizDrafts.length !== prevDraftsLen) changed = true;

  for (const draft of store.aiQuizDrafts) {
    if (draft.targetQuizId && !validQuizIds.has(draft.targetQuizId)) {
      draft.targetQuizId = undefined;
      changed = true;
    }
  }

  const prevReviewsLen = store.reviews?.length ?? 0;
  store.reviews = (store.reviews ?? []).filter((r) => validCourseIds.has(r.courseId));
  if (store.reviews.length !== prevReviewsLen) changed = true;

  const prevQuestionsLen = store.lessonQuestions?.length ?? 0;
  store.lessonQuestions = (store.lessonQuestions ?? []).filter((lq) =>
    validLessonIds.has(lq.lessonId)
  );
  if (store.lessonQuestions.length !== prevQuestionsLen) changed = true;

  return changed;
}

function buildInitialStore(): ServerStore {
  return {
    users: [],
    passwordHashes: {},
    passwordResetTokens: [],
    adminAccessHash: null,
    currentUserId: null,
    entitlements: [],
    plans: [],
    categories: [],
    courses: [],
    renforcementCourses: [],
    filieres: [],
    ueDirectory: [],
    quizzes: [],
    quizAttempts: [],
    xpEvents: [],
    completedLessonIds: {},
    completedExerciseIds: {},
    favoriteCourseIds: {},
    knownQuestionIds: {},
    reviewQuestionIds: {},
    prepaChecklistIds: {},
    payments: [],
    reviews: [],
    lessonQuestions: [],
    blogPosts: [],
    liveSessions: [],
    probableQuestions: [],
    flashcards: [],
    newsletterEmails: [],
    contactMessages: [],
    auditLogs: [],
    leaderboardPeers: [],
    codingExercises: [],
    codingChallenges: [],
    guidedProjects: [],
    exerciseSubmissions: [],
    labDrafts: {},
    courseWorkspaces: {},
    projectSubmissions: [],
    portfolioProfiles: {},
    aiPreferences: {},
    aiConversations: [],
    aiLearningPaths: {},
    aiQuizDrafts: [],
    aiStudentAnalyses: {},
    aiUsageQuotas: [],
    deletedCourseIds: [],
    deletedQuizIds: [],
  };
}

interface GlobalStoreCache {
  store: ServerStore | null;
  mtimeMs: number;
}

const globalForStore = globalThis as unknown as {
  __learnityStoreCache?: GlobalStoreCache;
};

function getCache(): GlobalStoreCache {
  if (!globalForStore.__learnityStoreCache) {
    globalForStore.__learnityStoreCache = { store: null, mtimeMs: 0 };
  }
  return globalForStore.__learnityStoreCache;
}

export function getStore(): ServerStore {
  const cache = getCache();

  // In Convex production mode, Convex is the single durable source of truth:
  // never read or write `/tmp/learnity-v2-store.json` (ephemeral & unshared on serverless).
  // Keep `store` strictly as an in-memory cache/adapter hydrated from Convex.
  if (isConvexConfigured()) {
    if (!cache.store) {
      cache.store = hydrateStoreMigrations(buildInitialStore());
      cache.mtimeMs = Date.now();
    } else {
      ensurePlansHydrated(cache.store);
      pruneOrphanedCourseArtifacts(cache.store);
    }
    return cache.store;
  }

  try {
    if (fs.existsSync(STORE_PATH)) {
      const stat = fs.statSync(STORE_PATH);
      if (cache.store && cache.mtimeMs >= stat.mtimeMs) {
        // A long-lived process can keep a store cached from before plans were
        // seeded: hydrate it in place so admin/gestion?tab=offres never renders
        // an empty catalog.
        const plansSeeded = ensurePlansHydrated(cache.store);
        if (pruneOrphanedCourseArtifacts(cache.store) || plansSeeded) {
          saveStore(cache.store);
        }
        return cache.store;
      }
      const raw = fs.readFileSync(STORE_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as ServerStore;
      const beforeQuizzes = parsed.quizzes?.length ?? 0;
      const beforeDrafts = parsed.aiQuizDrafts?.length ?? 0;
      const beforeReviews = parsed.reviews?.length ?? 0;
      const beforeQuestions = parsed.lessonQuestions?.length ?? 0;
      const beforePayments = parsed.payments?.length ?? 0;
      const beforeAudits = parsed.auditLogs?.length ?? 0;
      const needsPlanSeed = !Array.isArray(parsed.plans) || parsed.plans.length === 0;
      const hydrated = hydrateStoreMigrations(parsed);
      cache.store = hydrated;
      cache.mtimeMs = stat.mtimeMs;
      if (
        needsPlanSeed ||
        hydrated.quizzes.length !== beforeQuizzes ||
        hydrated.aiQuizDrafts.length !== beforeDrafts ||
        hydrated.reviews.length !== beforeReviews ||
        hydrated.lessonQuestions.length !== beforeQuestions ||
        hydrated.payments.length !== beforePayments ||
        hydrated.auditLogs.length !== beforeAudits
      ) {
        saveStore(hydrated);
      }
      return cache.store;
    }
  } catch {
    if (cache.store) return cache.store;
  }
  if (cache.store) return cache.store;
  const initial = hydrateStoreMigrations(buildInitialStore());
  saveStore(initial);
  return initial;
}

export function saveStore(store: ServerStore): void {
  const cache = getCache();
  cache.store = store;
  if (isConvexConfigured()) {
    cache.mtimeMs = Date.now();
    return;
  }
  try {
    fs.writeFileSync(STORE_PATH, JSON.stringify(store), 'utf-8');
    cache.mtimeMs = fs.statSync(STORE_PATH).mtimeMs;
  } catch {
    cache.mtimeMs = Date.now();
  }
}

export async function loadStoreAsync(): Promise<ServerStore> {
  return getStore();
}

export async function saveStoreAsync(store: ServerStore): Promise<void> {
  saveStore(store);
}

export function resetStore(): ServerStore {
  const fresh = hydrateStoreMigrations(buildInitialStore());
  saveStore(fresh);
  return fresh;
}
