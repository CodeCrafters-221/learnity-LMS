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
  projectSubmissions: ProjectSubmission[];
  portfolioProfiles: Record<string, StudentPortfolioProfile>;
  // Phase 3 AI Pedagogical Ecosystem
  aiPreferences: Record<string, AiPreferences>;
  aiConversations: AiConversation[];
  aiLearningPaths: Record<string, AiLearningPath>;
  aiQuizDrafts: AiQuizDraft[];
  aiStudentAnalyses: Record<string, AiStudentAnalysis>;
  aiUsageQuotas: StoredAiUsageEntry[];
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
  if (!store.courses.some((c) => c.id === 'course_ecommerce')) {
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

  // Backfill dedicated course/chapter quizzes and repair cross-course seed links
  for (const seedQuiz of QUIZZES) {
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
  }
  if (!Array.isArray(store.codingChallenges) || store.codingChallenges.length === 0) {
    store.codingChallenges = CODING_CHALLENGES;
  }
  if (!Array.isArray(store.guidedProjects) || store.guidedProjects.length === 0) {
    store.guidedProjects = GUIDED_PROJECTS;
  }
  if (!Array.isArray(store.exerciseSubmissions)) {
    store.exerciseSubmissions = [];
  }
  if (!store.labDrafts || typeof store.labDrafts !== 'object') {
    store.labDrafts = {};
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

  return store;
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
    auditLogs: [
      {
        id: 'audit_1',
        actor: 'Équipe Learnity',
        action: 'Publication cours',
        target: 'React : de zéro à ta première app',
        date: '18 nov. 2026',
      },
    ],
    leaderboardPeers: LEADERBOARD_PEERS,
    codingExercises: CODING_EXERCISES,
    codingChallenges: CODING_CHALLENGES,
    guidedProjects: GUIDED_PROJECTS,
    exerciseSubmissions: [],
    labDrafts: {},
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
  };
}

let memoryStore: ServerStore | null = null;

export function getStore(): ServerStore {
  if (memoryStore) return memoryStore;
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf-8');
      memoryStore = hydrateStoreMigrations(JSON.parse(raw) as ServerStore);
      return memoryStore;
    }
  } catch {
    // Fallback to fresh seed
  }
  memoryStore = buildInitialStore();
  saveStore(memoryStore);
  return memoryStore;
}

export function saveStore(store: ServerStore): void {
  memoryStore = store;
  try {
    fs.writeFileSync(STORE_PATH, JSON.stringify(store), 'utf-8');
  } catch {
    // Ignore fs write failure in read-only environments
  }
}

export async function loadStoreAsync(): Promise<ServerStore> {
  return getStore();
}

export async function saveStoreAsync(store: ServerStore): Promise<void> {
  saveStore(store);
}

export function resetStore(): ServerStore {
  memoryStore = buildInitialStore();
  saveStore(memoryStore);
  return memoryStore;
}
