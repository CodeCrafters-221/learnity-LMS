import { getAccess } from './access';
import { isAdminRole } from './rbac';
import type { Course, Entitlement, Quiz, QuizQuestion, User } from './types';

export interface QuestionEvaluation {
  questionId: string;
  selectedChoiceIds: string[];
  correctChoiceIds: string[];
  isCorrect: boolean;
  explanation: string;
  chapterTitle?: string;
}

export interface QuizSubmissionResult {
  quizId: string;
  totalQuestions: number;
  correctCount: number;
  scorePercent: number;
  passed: boolean;
  isPerfect: boolean;
  evaluations: QuestionEvaluation[];
  weakChapters: string[];
}

export function canAccessQuizForCourse(
  user: User | null,
  entitlements: Entitlement[],
  course: Course | undefined,
  quiz: Pick<Quiz, 'id' | 'courseId'>,
  now: Date = new Date()
): boolean {
  if (!course) {
    return Boolean(user && isAdminRole(user.role));
  }
  const access = getAccess(user, entitlements, course, now);
  if (access.canAccessQuiz) return true;

  // Check if any Quiz lesson in the course referencing this quiz is unlocked as a preview
  for (const ch of course.chapters) {
    for (const lesson of ch.lessons) {
      if (lesson.type === 'Quiz' && lesson.quizId === quiz.id && access.canAccessLesson(lesson)) {
        return true;
      }
    }
  }
  return false;
}

export function evaluateQuestion(
  question: QuizQuestion,
  selectedChoiceIds: string[]
): QuestionEvaluation {
  const selected = [...new Set(selectedChoiceIds)].sort();
  const expected = [...new Set(question.correctChoiceIds)].sort();

  const isCorrect =
    selected.length === expected.length &&
    selected.every((id, index) => id === expected[index]);

  return {
    questionId: question.id,
    selectedChoiceIds: selected,
    correctChoiceIds: expected,
    isCorrect,
    explanation: question.explanation,
    chapterTitle: question.chapterTitle,
  };
}

/**
 * BR-10, QZ-02, REN-07:
 * Server-side grading for quizzes & mock exams.
 */
export function gradeQuiz(
  quiz: Quiz,
  answersByQuestionId: Record<string, string[]>
): QuizSubmissionResult {
  const evaluations = quiz.questions.map((q) =>
    evaluateQuestion(q, answersByQuestionId[q.id] ?? [])
  );

  const totalQuestions = quiz.questions.length;
  const correctCount = evaluations.filter((e) => e.isCorrect).length;
  const scorePercent =
    totalQuestions === 0 ? 0 : Math.round((correctCount / totalQuestions) * 100);
  const passed = scorePercent >= quiz.passScorePercent;
  const isPerfect = totalQuestions > 0 && correctCount === totalQuestions;

  const weakChaptersSet = new Set<string>();
  for (const ev of evaluations) {
    if (!ev.isCorrect && ev.chapterTitle) {
      weakChaptersSet.add(ev.chapterTitle);
    }
  }

  return {
    quizId: quiz.id,
    totalQuestions,
    correctCount,
    scorePercent,
    passed,
    isPerfect,
    evaluations,
    weakChapters: Array.from(weakChaptersSet),
  };
}

/**
 * Strips correctChoiceIds and explanation from quiz questions sent before submission (QZ-02 / REN-07).
 */
export function sanitizeQuizForClient(quiz: Quiz) {
  return {
    id: quiz.id,
    courseId: quiz.courseId,
    chapterId: quiz.chapterId,
    chapterTitle: quiz.chapterTitle,
    title: quiz.title,
    courseLabel: quiz.courseLabel,
    durationSeconds: quiz.durationSeconds,
    passScorePercent: quiz.passScorePercent,
    xpReward: quiz.xpReward,
    isFinalTest: quiz.isFinalTest,
    questions: quiz.questions.map((q) => ({
      id: q.id,
      prompt: q.prompt,
      code: q.code,
      type: q.type,
      choices: q.choices,
      chapterTitle: q.chapterTitle,
      hasHint: Boolean(q.hint),
    })),
  };
}
