'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { LiveIllustratorRoot } from '@/components/live-coach/LiveIllustratorRoot';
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
  QuizAttempt,
  UeDirectoryItem,
  User,
} from '@/lib/core/types';
import type {
  AiConversation,
  AiLearningPath,
  AiPreferences,
  AiQuizDraft,
  AiQuotaSummary,
  AiRecommendationItem,
  AiStudentAnalysis,
} from '@/lib/core/ai-types';
import type {
  CodingChallenge,
  CodingExercise,
  CourseProjectWorkspace,
  ExerciseSubmission,
  GuidedProject,
  LabWorkspaceDraft,
  PortfolioAchievement,
  ProjectSubmission,
  StudentPortfolioProfile,
} from '@/lib/core/lab-types';
import type { LeaderboardEntry } from '@/lib/core/xp';
import type { CertificateRecord, DiscussionPost } from '@/lib/core/gamification-types';

export interface SanitizedCourse extends Course {
  accessInfo: {
    hasPaidEntitlement: boolean;
    canAccessQuiz: boolean;
    canDownloadResources: boolean;
    canEarnXp: boolean;
    canAskQuestion: boolean;
    reason: string;
  };
}

export interface ClientQuiz {
  id: string;
  courseId: string;
  chapterId?: string;
  chapterTitle?: string;
  title: string;
  courseLabel: string;
  durationSeconds: number;
  passScorePercent: number;
  xpReward: number;
  isFinalTest?: boolean;
  questions: {
    id: string;
    prompt: string;
    code?: string;
    type: 'single' | 'multiple' | 'boolean';
    choices: { id: string; label: string; text: string }[];
    chapterTitle?: string;
    hasHint?: boolean;
  }[];
}

export interface SubStatusSummary {
  status: 'active' | 'grace' | 'expired' | 'free';
  daysRemaining: number;
  graceDaysRemaining: number;
  needsReminderJ3: boolean;
  inGraceBanner: boolean;
}

export interface AppNotification {
  id: string;
  userId: string;
  type: 'enrollment' | 'payment' | 'quiz' | 'course_update' | 'subscription' | 'system';
  title: string;
  message: string;
  linkUrl?: string;
  read: boolean;
  createdAt: string;
  readAt?: string;
}

export interface RoleDefinitionItem {
  id?: string;
  name: 'Student' | 'Instructor' | 'Admin' | 'SuperAdmin';
  label: string;
  description: string;
  permissions: string[];
  rank: number;
  isSystem: boolean;
  updatedAt: number;
}

export interface CourseLastLessonEntry {
  lessonKey: string;
  updatedAt: number;
  scrollPercent?: number;
  videoTimeSec?: number;
}

export interface AppState {
  user: User | null;
  totalXp: number;
  courseXpByCourseId?: Record<string, number>;
  lastLessonsByCourse?: Record<string, CourseLastLessonEntry>;
  entitlements: Entitlement[];
  trainingSubStatus: SubStatusSummary;
  renfoSubStatus: SubStatusSummary;
  plans: Plan[];
  categories: CategoryNode[];
  courses: SanitizedCourse[];
  renforcementCourses: SanitizedCourse[];
  filieres: FiliereItem[];
  ueDirectory: UeDirectoryItem[];
  quizzes: ClientQuiz[];
  quizAttempts: QuizAttempt[];
  completedLessonIds: string[];
  completedExerciseIds: string[];
  favoriteCourseIds: string[];
  knownQuestionIds: string[];
  reviewQuestionIds: string[];
  prepaChecklistIds?: string[];
  payments: PaymentRecord[];
  reviews: CourseReview[];
  allReviews: CourseReview[];
  lessonQuestions: LessonQuestion[];
  blogPosts: BlogPost[];
  liveSessions: LiveSession[];
  probableQuestions: ProbableQuestion[];
  flashcards: Flashcard[];
  leaderboard: LeaderboardEntry[];
  auditLogs: { id: string; actor: string; action: string; target: string; date: string }[];
  contactMessages?: ContactMessage[];
  allUsers: User[];
  allEntitlements: Entitlement[];
  adminSetupRequired?: boolean;
  adminPasscodeConfigured?: boolean;
  // Phase 2 Interactive Lab & Portfolio
  codingExercises?: CodingExercise[];
  codingChallenges?: CodingChallenge[];
  guidedProjects?: GuidedProject[];
  exerciseSubmissions?: ExerciseSubmission[];
  labDrafts?: LabWorkspaceDraft[];
  courseWorkspaces?: CourseProjectWorkspace[];
  projectSubmissions?: ProjectSubmission[];
  portfolioProfile?: StudentPortfolioProfile | null;
  portfolioAchievements?: PortfolioAchievement[];
  // Phase 3 AI Ecosystem
  aiQuota?: AiQuotaSummary;
  aiPreferences?: AiPreferences | null;
  aiConversations?: AiConversation[];
  aiLearningPath?: AiLearningPath | null;
  aiRecommendations?: AiRecommendationItem[];
  aiStudentAnalysis?: AiStudentAnalysis | null;
  aiQuizDrafts?: AiQuizDraft[];
  // Phase 4 Gamification & Community
  certificates?: CertificateRecord[];
  discussions?: DiscussionPost[];
  notifications?: AppNotification[];
  roles?: RoleDefinitionItem[];
}

interface AppContextValue {
  state: AppState | null;
  loading: boolean;
  baseVersion: number;
  refreshState: (options?: { force?: boolean }) => Promise<void>;
  setStateDirect: (next: AppState) => void;
  updateState: (updater: (prev: AppState | null) => AppState | null) => void;
}

const AppContext = createContext<AppContextValue>({
  state: null,
  loading: true,
  baseVersion: 0,
  refreshState: async () => {},
  setStateDirect: () => {},
  updateState: () => {},
});

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AppState | null>(null);
  const [loading, setLoading] = useState(true);
  const [baseVersion, setBaseVersion] = useState(0);
  const inFlightRefreshRef = useRef<Promise<void> | null>(null);
  const lastFetchedAtRef = useRef<number>(0);

  const refreshState = useCallback(async (options?: { force?: boolean }) => {
    const force = Boolean(options?.force);

    // Deduplicate concurrent non-forced refreshes and coalesce rapid bursts (< 1.5s)
    // to prevent redundant /api/state refetch storms while always honoring force=true.
    if (!force) {
      if (inFlightRefreshRef.current) {
        return inFlightRefreshRef.current;
      }
      if (lastFetchedAtRef.current > 0 && Date.now() - lastFetchedAtRef.current < 1500) {
        return;
      }
    }

    const request = (async () => {
      try {
        const url = force ? '/api/state?force=1' : '/api/state';
        const res = await fetch(url, { cache: 'no-store' });
        if (res.ok) {
          const data = (await res.json()) as AppState;
          lastFetchedAtRef.current = Date.now();
          setState((prev) => {
            const sameUser =
              Boolean(prev?.user?.id) &&
              Boolean(data.user?.id) &&
              prev!.user!.id === data.user!.id;
            if (!sameUser || !prev) return data;
            // Preserve live Convex-synced XP & learning progress across /api/state
            // refreshes to avoid flashing or wiping back to legacy /tmp values.
            return {
              ...data,
              totalXp: prev.totalXp,
              courseXpByCourseId: prev.courseXpByCourseId ?? data.courseXpByCourseId,
              completedLessonIds: prev.completedLessonIds,
              completedExerciseIds: prev.completedExerciseIds,
              knownQuestionIds: prev.knownQuestionIds,
              reviewQuestionIds: prev.reviewQuestionIds,
              prepaChecklistIds: prev.prepaChecklistIds ?? data.prepaChecklistIds,
              lastLessonsByCourse: prev.lastLessonsByCourse ?? data.lastLessonsByCourse,
            };
          });
          setBaseVersion((v) => v + 1);
        }
      } finally {
        setLoading(false);
      }
    })();

    inFlightRefreshRef.current = request;
    void request.finally(() => {
      if (inFlightRefreshRef.current === request) {
        inFlightRefreshRef.current = null;
      }
    });
    return request;
  }, []);

  useEffect(() => {
    void refreshState();
  }, [refreshState]);

  const setStateDirect = useCallback((next: AppState) => {
    setState((prev) => {
      const sameUser =
        Boolean(prev?.user?.id) &&
        Boolean(next.user?.id) &&
        prev!.user!.id === next.user!.id;
      if (!sameUser || !prev) return next;
      return {
        ...next,
        totalXp: Math.max(prev.totalXp, next.totalXp),
        courseXpByCourseId: prev.courseXpByCourseId ?? next.courseXpByCourseId,
        completedLessonIds:
          prev.completedLessonIds.length >= next.completedLessonIds.length
            ? prev.completedLessonIds
            : next.completedLessonIds,
        lastLessonsByCourse: prev.lastLessonsByCourse ?? next.lastLessonsByCourse,
      };
    });
    setBaseVersion((v) => v + 1);
  }, []);

  const updateState = useCallback((updater: (prev: AppState | null) => AppState | null) => {
    setState((prev) => updater(prev));
  }, []);

  const contextValue = useMemo(
    () => ({ state, loading, baseVersion, refreshState, setStateDirect, updateState }),
    [state, loading, baseVersion, refreshState, setStateDirect, updateState]
  );

  return (
    <AppContext.Provider value={contextValue}>
      {children}
      <LiveIllustratorRoot />
    </AppContext.Provider>
  );
}

export function useAppState() {
  return useContext(AppContext);
}
