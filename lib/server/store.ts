import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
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
  PLANS,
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
  // Explicit tombstones so migrations never resurrect admin-deleted seeded entities
  deletedCourseIds?: string[];
  deletedQuizIds?: string[];
}

const STORE_PATH = path.join(os.tmpdir(), 'learnity-v1-store.json');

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
  if (!Array.isArray(store.filieres)) {
    store.filieres = FILIERES;
  }
  if (!store.prepaChecklistIds || typeof store.prepaChecklistIds !== 'object') {
    store.prepaChecklistIds = { user_aminata: ['INF351:c1', 'INF351:c2'] };
  }
  if (!Array.isArray(store.contactMessages)) {
    store.contactMessages = [];
  }
  const LEGACY_SEED_REVIEW_IDS = new Set(['rev_1', 'rev_2', 'rev_3']);
  const LEGACY_SEED_QUESTION_IDS = new Set(['lq_1']);
  const LEGACY_SEED_PAYMENT_IDS = new Set(['pay_pending_admin']);
  const LEGACY_SEED_AUDIT_IDS = new Set(['audit_1']);
  if (Array.isArray(store.reviews)) {
    store.reviews = store.reviews.filter((r) => !LEGACY_SEED_REVIEW_IDS.has(r.id));
  }
  if (Array.isArray(store.lessonQuestions)) {
    store.lessonQuestions = store.lessonQuestions.filter(
      (q) => !LEGACY_SEED_QUESTION_IDS.has(q.id)
    );
  }
  if (Array.isArray(store.payments)) {
    store.payments = store.payments.filter((p) => !LEGACY_SEED_PAYMENT_IDS.has(p.id));
  }
  if (Array.isArray(store.auditLogs)) {
    store.auditLogs = store.auditLogs.filter((a) => !LEGACY_SEED_AUDIT_IDS.has(a.id));
  }
  if (!Array.isArray(store.deletedCourseIds)) {
    store.deletedCourseIds = [];
  }
  if (!Array.isArray(store.deletedQuizIds)) {
    store.deletedQuizIds = [];
  }
  const deletedCourseSet = new Set(store.deletedCourseIds);
  const deletedQuizSet = new Set(store.deletedQuizIds);

  if (!store.courses.some((c) => c.id === 'course_ecommerce') && !deletedCourseSet.has('course_ecommerce')) {
    const ecom = COURSES.find((c) => c.id === 'course_ecommerce');
    if (ecom) store.courses.push(ecom);
  }
  const aiSeed = COURSES.find((c) => c.id === 'course_ai');
  const aiCurrent = store.courses.find((c) => c.id === 'course_ai');
  if (aiSeed && aiCurrent && aiCurrent.chapters.length === 0) {
    Object.assign(aiCurrent, aiSeed);
  }
  const figmaSeed = COURSES.find((c) => c.id === 'course_figma');
  const figmaCurrent = store.courses.find((c) => c.id === 'course_figma');
  if (figmaSeed && figmaCurrent && figmaCurrent.chapters.length === 0) {
    Object.assign(figmaCurrent, figmaSeed);
  }
  const demoRenfo = store.entitlements.find(
    (e) => e.id === 'ent_renfo_1' && e.endsAt === '2026-11-23T23:59:59.000Z'
  );
  if (demoRenfo) {
    demoRenfo.endsAt = new Date(Date.now() + 180 * 24 * 60 * 60 * 1000).toISOString();
  }

  const validCourseIds = new Set(
    [...(store.courses ?? []), ...(store.renforcementCourses ?? [])].map((c) => c.id)
  );

  // Backfill dedicated course/chapter quizzes (only when parent course still exists and quiz was not deleted)
  for (const seedQuiz of QUIZZES) {
    if (!validCourseIds.has(seedQuiz.courseId) || deletedQuizSet.has(seedQuiz.id)) {
      continue;
    }
    const existing = store.quizzes.find((q) => q.id === seedQuiz.id);
    if (!existing) {
      store.quizzes.push(seedQuiz);
    } else {
      if (!existing.chapterId && seedQuiz.chapterId) existing.chapterId = seedQuiz.chapterId;
      if (!existing.chapterTitle && seedQuiz.chapterTitle) existing.chapterTitle = seedQuiz.chapterTitle;
      for (const sq of seedQuiz.questions) {
        const eq = existing.questions.find((q) => q.id === sq.id);
        if (eq && !eq.hint && sq.hint) eq.hint = sq.hint;
        if (eq && !eq.code && sq.code) eq.code = sq.code;
      }
    }
  }

  const lessonQuizRepairs: Record<string, { oldIds: string[]; nextId: string }> = {
    hc_l3: { oldIds: ['quiz_js_basics'], nextId: 'quiz_html_bases' },
    react_l4: { oldIds: ['quiz_react_hooks'], nextId: 'quiz_react_bases' },
    react_l11: { oldIds: ['quiz_react_hooks'], nextId: 'quiz_react_api' },
    ai_l4: { oldIds: ['quiz_js_basics'], nextId: 'quiz_ai_practices' },
    fg_l4: { oldIds: ['quiz_react_hooks'], nextId: 'quiz_figma_design' },
    ec_l4: { oldIds: ['quiz_js_basics'], nextId: 'quiz_ecom_gestion' },
  };
  for (const course of store.courses) {
    for (const ch of course.chapters) {
      for (const lesson of ch.lessons) {
        const repair = lessonQuizRepairs[lesson.id];
        if (repair && lesson.quizId && repair.oldIds.includes(lesson.quizId)) {
          lesson.quizId = repair.nextId;
        }
      }
    }
  }

  if (!Array.isArray(store.codingExercises) || store.codingExercises.length === 0) {
    store.codingExercises = CODING_EXERCISES;
  } else {
    const seedExBySlug = new Map(CODING_EXERCISES.map((e) => [e.slug, e]));
    store.codingExercises = store.codingExercises.map((ex) => {
      const seedEx = seedExBySlug.get(ex.slug);
      if (!seedEx) return ex;
      const courseSlug =
        seedEx.courseSlug &&
        (!ex.courseSlug || ex.courseSlug === 'javascript-moderne-es2024')
          ? seedEx.courseSlug
          : ex.courseSlug;
      return {
        ...ex,
        courseSlug,
        chapterId: ex.chapterId ?? seedEx.chapterId,
        lessonId: ex.lessonId ?? seedEx.lessonId,
        unlockAfterPercent: ex.unlockAfterPercent ?? seedEx.unlockAfterPercent,
      };
    });
  }
  if (!Array.isArray(store.codingChallenges) || store.codingChallenges.length === 0) {
    store.codingChallenges = CODING_CHALLENGES;
  }
  if (!Array.isArray(store.guidedProjects) || store.guidedProjects.length === 0) {
    store.guidedProjects = GUIDED_PROJECTS;
  } else {
    const seedProjBySlug = new Map(GUIDED_PROJECTS.map((p) => [p.slug, p]));
    store.guidedProjects = store.guidedProjects.map((proj) => {
      const seedProj = seedProjBySlug.get(proj.slug);
      if (!seedProj) return proj;
      return {
        ...proj,
        courseSlug: proj.courseSlug ?? seedProj.courseSlug,
        chapterId: proj.chapterId ?? seedProj.chapterId,
        lessonId: proj.lessonId ?? seedProj.lessonId,
        unlockAfterPercent: proj.unlockAfterPercent ?? seedProj.unlockAfterPercent,
      };
    });
  }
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
    store.portfolioProfiles = { user_aminata: DEFAULT_PORTFOLIO_PROFILE };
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

  // Prune any orphaned quizzes, AI quiz drafts, reviews, or lesson questions referencing deleted courses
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
  const adminUser: User = {
    ...DEFAULT_USER,
    id: 'user_admin',
    name: 'Équipe Learnity',
    initials: 'EL',
    email: 'admin@learnity.sn',
    role: 'admin',
    goal: 'Administrer Learnity',
  };

  return {
    users: [DEFAULT_USER, adminUser],
    passwordHashes: {},
    passwordResetTokens: [],
    adminAccessHash: null,
    currentUserId: null,
    entitlements: createDefaultEntitlements(),
    plans: PLANS,
    categories: CATEGORIES,
    courses: COURSES,
    renforcementCourses: RENFORCEMENT_COURSES,
    filieres: FILIERES,
    ueDirectory: UE_DIRECTORY,
    quizzes: QUIZZES,
    quizAttempts: INITIAL_QUIZ_ATTEMPTS,
    xpEvents: INITIAL_XP_EVENTS,
    completedLessonIds: {
      user_aminata: ['react_l1', 'react_l2', 'react_l3', 'react_l4', 'react_l5'],
    },
    completedExerciseIds: {
      user_aminata: [],
    },
    favoriteCourseIds: {
      user_aminata: ['course_react', 'course_js'],
    },
    knownQuestionIds: {
      user_aminata: [],
    },
    reviewQuestionIds: {
      user_aminata: [],
    },
    prepaChecklistIds: {
      user_aminata: ['INF351:c1', 'INF351:c2'],
    },
    payments: INITIAL_PAYMENTS,
    reviews: INITIAL_REVIEWS,
    lessonQuestions: INITIAL_LESSON_QUESTIONS,
    blogPosts: BLOG_POSTS,
    liveSessions: LIVE_SESSIONS,
    probableQuestions: PROBABLE_QUESTIONS,
    flashcards: FLASHCARDS,
    newsletterEmails: [],
    contactMessages: [],
    auditLogs: [],
    leaderboardPeers: LEADERBOARD_PEERS,
    codingExercises: CODING_EXERCISES,
    codingChallenges: CODING_CHALLENGES,
    guidedProjects: GUIDED_PROJECTS,
    exerciseSubmissions: [],
    labDrafts: {},
    courseWorkspaces: {},
    projectSubmissions: [],
    portfolioProfiles: {
      user_aminata: DEFAULT_PORTFOLIO_PROFILE,
    },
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
  try {
    if (fs.existsSync(STORE_PATH)) {
      const stat = fs.statSync(STORE_PATH);
      if (cache.store && cache.mtimeMs >= stat.mtimeMs) {
        if (pruneOrphanedCourseArtifacts(cache.store)) {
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
      const hydrated = hydrateStoreMigrations(parsed);
      cache.store = hydrated;
      cache.mtimeMs = stat.mtimeMs;
      if (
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
  const initial = buildInitialStore();
  saveStore(initial);
  return initial;
}

export function saveStore(store: ServerStore): void {
  const cache = getCache();
  cache.store = store;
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
  const fresh = buildInitialStore();
  saveStore(fresh);
  return fresh;
}
