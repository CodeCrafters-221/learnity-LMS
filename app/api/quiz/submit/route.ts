import { NextRequest, NextResponse } from 'next/server';
import { getAccess } from '@/lib/core/access';
import { canAccessQuizForCourse, evaluateQuestion, gradeQuiz } from '@/lib/core/quiz';
import { awardXpEvent } from '@/lib/core/xp';
import { isStaffRole } from '@/lib/core/rbac';
import { hydrateStoreCoursesFromConvex } from '@/lib/server/course-catalog-sync';
import { loadStoreAsync, saveStoreAsync } from '@/lib/server/store';
import {
  syncPrepaChecklistToConvex,
  syncQuizAttemptToConvex,
} from '@/lib/server/convex-sync';
import { verifySameOriginRequest } from '@/lib/server/security';
import {
  getSessionUser,
  serializeClientState,
} from '@/lib/server/session';

export async function POST(req: NextRequest) {
  if (!verifySameOriginRequest(req)) {
    return NextResponse.json({ error: 'Origine de requête non autorisée.' }, { status: 403 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Requête JSON invalide.' }, { status: 400 });
  }

  const store = await loadStoreAsync();
  const user = await getSessionUser(store);
  await hydrateStoreCoursesFromConvex(store, {
    isStaff: isStaffRole(user?.role),
  });

  const action = String(body.action ?? '');
  const quizId = String(body.quizId ?? '');
  const quiz = store.quizzes.find((q) => q.id === quizId);
  if (!quiz) {
    return NextResponse.json({ error: 'Quiz introuvable.' }, { status: 404 });
  }

  const allCourses = [...store.courses, ...store.renforcementCourses];
  const course = allCourses.find((c) => c.id === quiz.courseId);

  if (!canAccessQuizForCourse(user, store.entitlements, course, quiz)) {
    return NextResponse.json(
      {
        error: user
          ? "Ce quiz appartient à une formation verrouillée. Débloque le cours ou passe Premium pour y accéder."
          : "Connecte-toi ou active Premium pour accéder à ce quiz.",
      },
      { status: 403 }
    );
  }

  // QZ-02: Validate a single question server-side without sending all answers ahead of time
  if (action === 'check_question') {
    const questionId = String(body.questionId ?? '');
    const selectedChoiceIds = Array.isArray(body.selectedChoiceIds)
      ? body.selectedChoiceIds.map(String)
      : [];
    const question = quiz.questions.find((q) => q.id === questionId);
    if (!question) {
      return NextResponse.json(
        { error: 'Question introuvable.' },
        { status: 404 }
      );
    }
    const evaluation = evaluateQuestion(question, selectedChoiceIds);
    return NextResponse.json({ evaluation });
  }

  const answers = (body.answers ?? {}) as Record<string, string[]>;
  const result = gradeQuiz(quiz, answers);

  const access =
    course && user
      ? getAccess(user, store.entitlements, course)
      : { hasPaidEntitlement: false };

  let totalXpEarned = 0;

  if (user && course) {
    if (result.passed) {
      const reason = quiz.isFinalTest ? 'final_test' : 'quiz_pass';
      const passXp = awardXpEvent(store.xpEvents, {
        userId: user.id,
        reason,
        targetId: quiz.id,
        courseId: course.id,
        hasPaidEntitlement: access.hasPaidEntitlement,
        customAmount: quiz.xpReward,
      });
      if (passXp.added && passXp.event) {
        store.xpEvents.push(passXp.event);
        totalXpEarned += passXp.event.amount;
      }

      if (result.isPerfect) {
        const perfXp = awardXpEvent(store.xpEvents, {
          userId: user.id,
          reason: 'quiz_perfect',
          targetId: quiz.id,
          courseId: course.id,
          hasPaidEntitlement: access.hasPaidEntitlement,
        });
        if (perfXp.added && perfXp.event) {
          store.xpEvents.push(perfXp.event);
          totalXpEarned += perfXp.event.amount;
        }
      }

      if (course.ueCode && (quiz.isFinalTest || course.kind === 'reinforcement')) {
        store.prepaChecklistIds = store.prepaChecklistIds ?? {};
        const key = `${course.ueCode.toUpperCase()}:c4`;
        const current = store.prepaChecklistIds[user.id] ?? [];
        if (!current.includes(key)) {
          store.prepaChecklistIds[user.id] = [...current, key];
        }
      }
    }

    store.quizAttempts.unshift({
      id: `qa_${Date.now()}`,
      userId: user.id,
      quizId: quiz.id,
      quizTitle: quiz.title,
      courseTitle: quiz.courseLabel,
      scorePercent: result.scorePercent,
      passed: result.passed,
      xpEarned: totalXpEarned,
      date: "Aujourd'hui",
    });
    await saveStoreAsync(store);
    if (course) {
      await syncQuizAttemptToConvex({
        courseSlug: course.slug,
        legacyQuizId: quiz.id,
        quizTitle: quiz.title,
        courseTitle: quiz.courseLabel,
        scorePercent: result.scorePercent,
        correctCount: result.correctCount,
        totalQuestions: quiz.questions.length,
        passed: result.passed,
        isPerfect: result.isPerfect,
        xpEarned: totalXpEarned,
        weakChapters: result.weakChapters,
        answersJson: JSON.stringify(answers),
      });
      if (
        result.passed &&
        course.ueCode &&
        (quiz.isFinalTest || course.kind === 'reinforcement')
      ) {
        await syncPrepaChecklistToConvex({
          ueCode: course.ueCode.toUpperCase(),
          itemId: 'c4',
        });
      }
    }
  }

  // Build targeted remediation links for any weak chapters
  const recommendedLessons = course
    ? result.weakChapters
        .map((chapterName) => {
          const normalized = chapterName.trim().toLowerCase();
          const matchedCh =
            course.chapters.find(
              (ch) =>
                ch.title.trim().toLowerCase() === normalized ||
                normalized.includes(ch.title.trim().toLowerCase()) ||
                ch.title.trim().toLowerCase().includes(normalized)
            ) ?? course.chapters.find((ch) => ch.id === quiz.chapterId);
          const firstNonQuiz =
            matchedCh?.lessons.find((l) => l.type !== 'Quiz') ?? matchedCh?.lessons[0];
          if (!matchedCh || !firstNonQuiz) return null;
          return {
            chapterTitle: matchedCh.title,
            lessonTitle: firstNonQuiz.title,
            href: `/cours/${course.slug}/lecons/${firstNonQuiz.id}`,
          };
        })
        .filter((x): x is { chapterTitle: string; lessonTitle: string; href: string } => Boolean(x))
    : [];

  return NextResponse.json({
    result,
    xpEarned: totalXpEarned,
    recommendedLessons,
    state: serializeClientState(store, user),
  });
}
