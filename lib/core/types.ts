import type { PlatformRole } from './rbac';
import type { LessonContentBlock } from './lesson-blocks';
export type {
  LessonContentBlock,
  PdfCoursePlan,
  PdfPlanChapter,
} from './lesson-blocks';
import type {
  ConvexCourse,
  ConvexChapter,
  ConvexLesson,
  ConvexUser,
  ConvexEnrollment,
  ConvexProgress,
  ConvexQuiz,
  ConvexQuestion,
  ConvexQuizAttempt,
  ConvexSubscription,
  ConvexPayment,
  ConvexReview,
  ConvexNotification,
  ConvexCodingExercise,
  ConvexCodingChallenge,
  ConvexExerciseSubmission,
  ConvexProject,
  ConvexProjectSubmission,
  ConvexStudentPortfolio,
  ConvexAiPreferences,
  ConvexAiConversation,
  ConvexAiMessage,
  ConvexAiLearningPath,
  ConvexAiQuizDraft,
  ConvexAiRecommendation,
  ConvexAiStudentAnalysis,
  ConvexAiUsageQuota,
  ConvexXpTransaction,
  ConvexBadge,
  ConvexAchievement,
  ConvexCertificate,
  ConvexDiscussion,
  ConvexDiscussionReply,
  CourseId,
  ChapterId,
  LessonId,
  UserId,
  EnrollmentId,
  ProgressId,
  QuizId,
  QuestionId,
  QuizAttemptId,
  SubscriptionId,
  PaymentId,
  ReviewId,
  NotificationId,
  CodingExerciseId,
  CodingChallengeId,
  ExerciseSubmissionId,
  ProjectId,
  ProjectSubmissionId,
  StudentPortfolioId,
  AiPreferencesId,
  AiConversationId,
  AiMessageId,
  AiLearningPathId,
  AiQuizDraftId,
  AiRecommendationId,
  AiStudentAnalysisId,
  AiUsageQuotaId,
  XpTransactionId,
  BadgeId,
  AchievementId,
  CertificateId,
  DiscussionId,
  DiscussionReplyId,
} from '@/lib/convex/types';

export type UserRole = 'learner' | 'admin' | PlatformRole;

export type CourseKind = 'training' | 'reinforcement';
export type CourseFormat = 'Vidéo' | 'Texte';
export type CourseLevel = 'Débutant' | 'Intermédiaire' | 'Avancé';
export type CourseStatus = 'Publié' | 'Brouillon' | 'Bientôt' | 'Archivé';

export type EntitlementScope = 'all_courses' | 'reinforcement' | 'course';
export type SubscriptionStatus = 'active' | 'grace' | 'expired' | 'free';
export type PaymentMethod = 'paydunya' | 'wave' | 'orange_money' | 'visa' | 'whatsapp';
export type PaymentStatus = 'paid' | 'pending' | 'expired' | 'failed' | 'refunded';

export type PlanId =
  | 'free'
  | 'premium_monthly'
  | 'premium_annual'
  | 'renfo_monthly'
  | 'renfo_annual'
  | 'premium_renfo';

export interface Plan {
  id: PlanId;
  name: string;
  priceFcfa: number;
  originalPriceFcfa?: number;
  discountBadge?: string;
  durationDays: number;
  periodLabel: string;
  monthlyEquivalent?: string;
  description: string;
  features: string[];
  scopes: ('all_courses' | 'reinforcement')[];
  displayOn: 'public' | 'reinforcement';
  highlighted?: boolean;
}

export interface AcademicProfile {
  isStudent: boolean;
  university: string;
  filiere: string;
  level: 'L1' | 'L2' | 'L3';
  semester: 'S1' | 'S2' | 'S3' | 'S4' | 'S5';
}

export interface NotificationPrefs {
  emailReminders: boolean;
  liveSessionAlerts: boolean;
  weeklyTip: boolean;
  questionReplies: boolean;
}

export interface User {
  id: string;
  name: string;
  initials: string;
  avatarColor?: string;
  avatarUrl?: string;
  email: string;
  emailVerified: boolean;
  role: UserRole;
  goal: string;
  level: CourseLevel;
  technologies: string[];
  academic: AcademicProfile;
  streakDays: number;
  notifications: NotificationPrefs;
  onboardingCompleted?: boolean;
}

export interface Entitlement {
  id: string;
  userId: string;
  scope: EntitlementScope;
  courseId?: string;
  planId?: PlanId;
  startsAt: string;
  endsAt: string | null; // null = lifetime
  source: 'payment' | 'admin_grant';
  active: boolean;
}

export interface LessonResource {
  id: string;
  title: string;
  fileName: string;
  type: 'pdf' | 'zip' | 'code';
  size: string;
  fileUrl?: string;
  storageId?: string;
  sourceType?: 'upload' | 'url';
}

export interface LessonExercise {
  prompt: string;
  hint: string;
  solutionCode: string;
}

export interface LessonQuestionReply {
  id: string;
  author: string;
  role: 'team' | 'learner';
  date: string;
  content: string;
}

export interface LessonQuestion {
  id: string;
  lessonId: string;
  author: string;
  date: string;
  content: string;
  status: 'En attente' | 'Répondu';
  replies: LessonQuestionReply[];
}

export interface Lesson {
  id: string;
  chapterId: string;
  title: string;
  type: 'Vidéo' | 'Texte' | 'Quiz';
  duration: string;
  previewRank: number | null; // 1 = public preview, 2 or 3 = free account preview, null = paid
  xpReward: number;
  videoFileName?: string;
  videoUrl?: string;
  videoSourceType?: 'upload' | 'url';
  videoHeadline?: string;
  summary: string;
  contentMarkdown?: string;
  contentBlocks?: LessonContentBlock[];
  codeLanguage?: string;
  codeSnippet?: string;
  sandboxUrl?: string;
  keyTakeaway?: string;
  exercise?: LessonExercise;
  resources?: LessonResource[];
  quizId?: string;
  questionCount?: number;
}

export interface Chapter {
  id: string;
  courseId: string;
  order: number;
  title: string;
  description?: string;
  lessons: Lesson[];
}

export interface Course {
  id: string;
  slug: string;
  kind: CourseKind;
  title: string;
  subtitle: string;
  domain: string;
  technology: string;
  level: CourseLevel;
  format: CourseFormat;
  status: CourseStatus;
  /** Whether learners can currently enroll in / access this course. Defaults to true. */
  isAvailable?: boolean;
  /** Whether this course is shown in the featured section of the public landing page. */
  showOnLanding?: boolean;
  isNew?: boolean;
  lessonCount: number;
  quizCount: number;
  hasFinalTest?: boolean;
  totalDuration: string;
  lifetimePriceFcfa: number;
  accentVariant: 'dark' | 'orange' | 'cream' | 'yellow' | 'peach';
  iconText: string;
  /** Optional custom hex background color (e.g. "#2563EB") overriding accentVariant on cards. */
  coverColor?: string;
  /** Optional cover image URL overriding the color background on course cards. */
  coverImageUrl?: string;
  /** Optional Convex _storage ID when coverImageUrl was uploaded to Convex Storage. */
  coverImageStorageId?: string;
  prerequisites: string;
  prerequisiteCourseSlug?: string;
  objectives: string[];
  tags: string[];
  ownerId: string;
  ueCode?: string;
  semester?: string;
  credits?: number;
  examPrepReady?: boolean;
  chapters: Chapter[];
}

export interface QuizChoice {
  id: string;
  label: string;
  text: string;
}

export interface QuizQuestion {
  id: string;
  prompt: string;
  code?: string;
  type: 'single' | 'multiple' | 'boolean';
  choices: QuizChoice[];
  correctChoiceIds: string[];
  explanation: string;
  hint?: string;
  chapterTitle?: string;
}

export interface Quiz {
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
  questions: QuizQuestion[];
}

export interface QuizAttempt {
  id: string;
  userId?: string;
  quizId: string;
  quizTitle: string;
  courseTitle: string;
  scorePercent: number;
  passed: boolean;
  xpEarned: number;
  date: string;
}

export interface ContactMessage {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  date: string;
  status: 'Nouveau' | 'Traité';
}

export interface XpEvent {
  id: string;
  userId: string;
  reason: 'lesson_complete' | 'quiz_pass' | 'quiz_perfect' | 'final_test' | 'exercise_done' | 'course_complete' | 'mock_exam';
  targetId: string;
  courseId: string;
  amount: number;
  createdAt: string;
}

export interface PaymentRecord {
  id: string;
  reference: string;
  userId: string;
  userName: string;
  planId?: PlanId;
  courseId?: string;
  label: string;
  method: PaymentMethod;
  amountFcfa: number;
  status: PaymentStatus;
  date: string;
  phoneOrLast4?: string;
  rawWebhookPayload?: string;
  /** Manual WhatsApp validation audit trail. */
  validatedBy?: string;
  validatedAt?: string;
}

export interface CourseReview {
  id: string;
  courseId: string;
  author: string;
  rating: number;
  comment: string;
  date: string;
  status: 'Publié' | 'En attente' | 'Masqué';
}

export interface BlogPost {
  id: string;
  slug: string;
  title: string;
  category: string;
  excerpt: string;
  readTime: string;
  publishedAt: string;
  featured?: boolean;
  accentVariant: 'orange' | 'yellow' | 'cream' | 'dark' | 'peach';
  iconText: string;
  associatedCourseSlug: string;
  tags: string[];
  sections: {
    heading?: string;
    body: string;
    codeLanguage?: string;
    code?: string;
    calloutTitle?: string;
    calloutBody?: string;
  }[];
}

export interface LiveSession {
  id: string;
  ueCode: string;
  ueTitle: string;
  title: string;
  dateLabel: string;
  timeLabel: string;
  startsAt?: string;
  endsAt?: string;
  durationMinutes?: number;
  platform: 'Google Meet';
  meetUrl: string;
  googleEventId?: string;
  googleCalendarLink?: string;
  syncSource?: 'google_calendar' | 'manual';
  replayUrl?: string;
  replayDuration?: string;
  status: 'upcoming' | 'replay';
}

export interface ProbableQuestion {
  id: string;
  ueCode: string;
  question: string;
  modelAnswer: string;
}

export interface Flashcard {
  id: string;
  ueCode: string;
  front: string;
  back: string;
  hint?: string;
}

export interface UeDirectoryItem {
  code: string;
  title: string;
  university: string;
  filiere: string;
  level: 'L1' | 'L2' | 'L3';
  semester: 'S1' | 'S2' | 'S3' | 'S4' | 'S5';
  credits: number;
  academicYear: string;
  status: 'Publiée' | 'Brouillon';
  examPrepReady: boolean;
  courseSlug: string;
}

export interface CategoryNode {
  id: string;
  domain: string;
  technologies: string[];
}

export interface FiliereItem {
  id: string;
  code: string;
  name: string;
  university: string;
  status: 'Ouverte' | 'Bientôt';
  semesters: string[];
}

export interface AccessResult {
  canViewMeta: boolean;
  canAccessLesson: (lesson: Pick<Lesson, 'id' | 'previewRank'>) => boolean;
  canAccessQuiz: boolean;
  canDownloadResources: boolean;
  canEarnXp: boolean;
  canAskQuestion: boolean;
  hasPaidEntitlement: boolean;
  reason: 'paid' | 'free_preview' | 'public_preview' | 'locked_auth' | 'locked_paywall';
}

export interface EnrollmentRecord {
  id: string;
  userId: string;
  courseId: string;
  status: 'active' | 'completed' | 'revoked';
  accessSource: 'free' | 'subscription' | 'lifetime_purchase' | 'admin_grant';
  enrolledAt: string;
  lastAccessedAt: string;
  lastLessonId?: string;
}

export interface NotificationRecord {
  id: string;
  userId: string;
  type: 'enrollment' | 'payment' | 'quiz' | 'course_update' | 'subscription' | 'system';
  title: string;
  message: string;
  linkUrl?: string;
  read: boolean;
  createdAt: string;
}

export interface CourseProgressSummary {
  courseId: string;
  completedLessons: number;
  totalLessons: number;
  progressPercent: number;
  lastLessonId?: string;
}

/**
 * Convex-linked type aliases.
 *
 * These aliases bind the frontend view interfaces to the Convex `Doc<>` types
 * generated from `convex/schema.ts`. Any schema change propagates automatically
 * through `Doc<>` and `Id<>`.
 */
export type CourseDoc = ConvexCourse;
export type ChapterDoc = ConvexChapter;
export type LessonDoc = ConvexLesson;
export type UserDoc = ConvexUser;
export type EnrollmentDoc = ConvexEnrollment;
export type ProgressDoc = ConvexProgress;
export type QuizDoc = ConvexQuiz;
export type QuestionDoc = ConvexQuestion;
export type QuizAttemptDoc = ConvexQuizAttempt;
export type SubscriptionDoc = ConvexSubscription;
export type PaymentDoc = ConvexPayment;
export type ReviewDoc = ConvexReview;
export type NotificationDoc = ConvexNotification;
export type CodingExerciseDoc = ConvexCodingExercise;
export type CodingChallengeDoc = ConvexCodingChallenge;
export type ExerciseSubmissionDoc = ConvexExerciseSubmission;
export type ProjectDoc = ConvexProject;
export type ProjectSubmissionDoc = ConvexProjectSubmission;
export type StudentPortfolioDoc = ConvexStudentPortfolio;
export type AiPreferencesDoc = ConvexAiPreferences;
export type AiConversationDoc = ConvexAiConversation;
export type AiMessageDoc = ConvexAiMessage;
export type AiLearningPathDoc = ConvexAiLearningPath;
export type AiQuizDraftDoc = ConvexAiQuizDraft;
export type AiRecommendationDoc = ConvexAiRecommendation;
export type AiStudentAnalysisDoc = ConvexAiStudentAnalysis;
export type AiUsageQuotaDoc = ConvexAiUsageQuota;
export type XpTransactionDoc = ConvexXpTransaction;
export type BadgeDoc = ConvexBadge;
export type AchievementDoc = ConvexAchievement;
export type CertificateDoc = ConvexCertificate;
export type DiscussionDoc = ConvexDiscussion;
export type DiscussionReplyDoc = ConvexDiscussionReply;

