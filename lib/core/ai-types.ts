import type { CodeLanguage } from './lab-types';
import type { CourseLevel, QuizQuestion } from './types';

export type AiModuleName =
  | 'aiTutor'
  | 'aiConversations'
  | 'aiLearningPaths'
  | 'aiCodeAssistant'
  | 'aiQuizGenerator'
  | 'aiRecommendations'
  | 'aiStudentAnalysis';

export type AiSubscriptionTier = 'free' | 'premium' | 'staff';

export type AiTutorMode = 'explain' | 'simplify' | 'example' | 'exercise' | 'socratic';

export type AiCodeAction =
  | 'explain_error'
  | 'explain_code'
  | 'improve_code'
  | 'bad_practices'
  | 'hint';

export type AiTutorTone = 'bienveillant' | 'concis' | 'socratique';

export interface AiPreferences {
  userId: string;
  tutorTone: AiTutorTone;
  defaultHintLevel: 1 | 2 | 3;
  preferredLanguage: 'fr';
  neverRevealFullSolutionFirst: boolean;
  updatedAt: string;
}

export interface AiQuotaSummary {
  userId: string;
  tier: AiSubscriptionTier;
  dateKey: string;
  requestsUsedToday: number;
  requestsLimitToday: number;
  tokensUsedToday: number;
  tokensLimitToday: number;
  remainingRequests: number;
  remainingTokens: number;
  model: 'gemini-3.5-flash-lite' | 'gemini-4-hydrogen' | (string & {});
}

export interface AiMessage {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant';
  content: string;
  mode?: AiTutorMode;
  hintLevel?: 1 | 2 | 3;
  tokensEstimated: number;
  createdAt: string;
}

export interface AiConversation {
  id: string;
  userId: string;
  module: 'aiTutor' | 'aiCodeAssistant';
  title: string;
  courseId?: string;
  courseTitle?: string;
  lessonId?: string;
  lessonTitle?: string;
  exerciseSlug?: string;
  mode: AiTutorMode;
  archived: boolean;
  messages: AiMessage[];
  createdAt: string;
  updatedAt: string;
}

export interface AiLearningPathStep {
  id: string;
  order: number;
  kind: 'course' | 'lesson' | 'quiz' | 'exercise' | 'project';
  targetId: string;
  targetSlug?: string;
  title: string;
  reason: string;
  estimatedMinutes: number;
  priority: 'critique' | 'recommandé' | 'consolidation';
  status: 'todo' | 'in_progress' | 'done';
  href: string;
}

export interface AiLearningPath {
  id: string;
  userId: string;
  goal: string;
  currentLevel: CourseLevel;
  summary: string;
  focusSkills: string[];
  steps: AiLearningPathStep[];
  generatedBy: 'ai_gemini' | 'adaptive_engine';
  createdAt: string;
  updatedAt: string;
}

export interface AiDraftQuizQuestion extends QuizQuestion {
  verified: boolean;
  verifiedBy?: string;
  verifiedAt?: string;
  reviewNote?: string;
}

export interface AiQuizDraft {
  id: string;
  courseId: string;
  courseTitle: string;
  chapterId?: string;
  chapterTitle?: string;
  title: string;
  focus?: string;
  targetQuizId?: string;
  status: 'pending_review' | 'verified' | 'published';
  createdBy: string;
  approvedBy?: string;
  publishedQuizId?: string;
  questions: AiDraftQuizQuestion[];
  createdAt: string;
  updatedAt: string;
}

export interface AiRecommendationItem {
  id: string;
  kind: 'course' | 'lesson' | 'quiz' | 'exercise' | 'challenge' | 'project';
  title: string;
  subtitle: string;
  reason: string;
  impactXp: number;
  priorityScore: number;
  href: string;
}

export type DropoutRiskLevel = 'low' | 'medium' | 'high';

export interface AiStudentAnalysis {
  userId: string;
  userName: string;
  computedAt: string;
  masteredSkills: string[];
  recurringDifficulties: {
    topic: string;
    evidence: string;
    severity: 'moderate' | 'high';
  }[];
  uncomprehendedLessons: {
    courseId: string;
    courseTitle: string;
    lessonId: string;
    lessonTitle: string;
    reason: string;
    href: string;
  }[];
  dropoutRisk: {
    level: DropoutRiskLevel;
    score: number;
    signals: string[];
  };
  nextRecommendedSteps: string[];
  metrics: {
    completedLessons: number;
    totalPublishedLessons: number;
    passedQuizzes: number;
    averageQuizScore: number;
    passedExercises: number;
    streakDays: number;
  };
  pedagogicalSummary?: string;
}

export interface AiCodeAssistantRequest {
  action: AiCodeAction;
  language: CodeLanguage;
  targetSlug?: string;
  targetTitle?: string;
  code: string;
  errorMessage?: string;
  hintLevel?: 1 | 2 | 3;
}
