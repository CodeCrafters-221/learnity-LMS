import { NextResponse } from 'next/server';
import {
  deleteCatalogEntityFromConvex,
  hydrateStoreCoursesFromConvex,
  persistCatalogEntityToConvex,
} from '@/lib/server/course-catalog-sync';
import { serializeClientState } from '@/lib/server/session';
import { saveStoreAsync } from '@/lib/server/store';
import type { AdminActionContext } from './billing-users';

function sanitizeBatchQuestions(rawList: unknown[], fallbackChapterTitle?: string) {
  const labels = ['A', 'B', 'C', 'D'];
  return rawList
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .slice(0, 12)
    .map((item, idx) => {
      const rawChoices = Array.isArray(item.choices) ? item.choices : [];
      const choices = rawChoices.slice(0, 4).map((c, cIdx) => {
        const obj = (c && typeof c === 'object' ? c : {}) as Record<string, unknown>;
        return {
          id: labels[cIdx].toLowerCase(),
          label: labels[cIdx],
          text: String(obj.text ?? c ?? '').trim() || `Option ${labels[cIdx]}`,
        };
      });
      if (choices.length < 2) return null;
      const rawCorrect = Array.isArray(item.correctChoiceIds)
        ? item.correctChoiceIds.map(String)
        : ['a'];
      const validCorrect = rawCorrect.filter((id) => choices.some((ch) => ch.id === id));
      return {
        id: `q_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
        prompt: String(item.prompt ?? '').trim() || 'Question',
        code: typeof item.code === 'string' && item.code.trim() ? item.code.trim() : undefined,
        type: 'single' as const,
        choices,
        correctChoiceIds: validCorrect.length > 0 ? validCorrect : [choices[0].id],
        explanation:
          String(item.explanation ?? '').trim() || 'Bonne réponse validée par Learnity.',
        hint: typeof item.hint === 'string' && item.hint.trim() ? item.hint.trim() : undefined,
        chapterTitle:
          typeof item.chapterTitle === 'string' && item.chapterTitle.trim()
            ? item.chapterTitle.trim()
            : fallbackChapterTitle,
      };
    })
    .filter((q): q is NonNullable<typeof q> => Boolean(q));
}

/**
 * Handles all admin CRUD actions for quizzes and quiz questions.
 */
export async function handleAdminQuizAction(
  ctx: AdminActionContext
): Promise<NextResponse | null> {
  const { action, body, store, actor, logAudit } = ctx;

  if (action === 'create_quiz') {
    const title = String(body.title ?? '').trim();
    const courseId = String(body.courseId ?? store.courses[0]?.id ?? 'course_react');
    const rawChapterId = body.chapterId ? String(body.chapterId).trim() : '';
    const isFinalTest = Boolean(body.isFinalTest) || rawChapterId === '__all__';
    const passScorePercent = Math.min(100, Math.max(10, Number(body.passScorePercent ?? 60) || 60));
    const xpReward = Math.max(10, Number(body.xpReward ?? 50) || 50);
    const durationSeconds = Math.max(60, Number(body.durationSeconds ?? 600) || 600);
    const course = [...store.courses, ...store.renforcementCourses].find((c) => c.id === courseId);
    if (!course) {
      return NextResponse.json({ error: 'Cours associé introuvable.' }, { status: 400 });
    }
    if (!title) {
      return NextResponse.json({ error: 'Titre du quiz requis.' }, { status: 400 });
    }
    const chapter =
      !isFinalTest && rawChapterId
        ? course.chapters.find((ch) => ch.id === rawChapterId)
        : undefined;

    const defaultChapterTitle = isFinalTest ? 'Tous les chapitres' : chapter?.title;
    const initialQuestions = Array.isArray(body.questions)
      ? sanitizeBatchQuestions(body.questions, defaultChapterTitle)
      : [];

    const newQuiz = {
      id: `quiz_${Date.now()}`,
      courseId: course.id,
      chapterId: isFinalTest ? undefined : chapter?.id,
      chapterTitle: defaultChapterTitle,
      title,
      courseLabel: course.ueCode ? `${course.ueCode} · ${course.title}` : course.title,
      durationSeconds,
      passScorePercent,
      xpReward,
      isFinalTest,
      questions: initialQuestions,
    };
    store.quizzes.push(newQuiz);
    logAudit('Création quiz', `${newQuiz.courseLabel} · ${title}`);
    const convexRes = await persistCatalogEntityToConvex('quiz', newQuiz.id, newQuiz);
    if (convexRes.ok && convexRes.id) {
      await hydrateStoreCoursesFromConvex(store, { isStaff: true, force: true });
    }
    await saveStoreAsync(store);
    return NextResponse.json({
      createdQuizId: convexRes.id ?? newQuiz.id,
      state: serializeClientState(store, actor),
    });
  }

  if (action === 'append_quiz_questions') {
    const quizId = String(body.quizId ?? '');
    const quiz = store.quizzes.find((q) => q.id === quizId);
    if (!quiz) {
      return NextResponse.json({ error: 'Quiz introuvable.' }, { status: 404 });
    }
    const rawList = Array.isArray(body.questions) ? body.questions : [];
    const added = sanitizeBatchQuestions(rawList, quiz.chapterTitle);
    if (added.length === 0) {
      return NextResponse.json({ error: 'Aucune question valide à ajouter.' }, { status: 400 });
    }
    quiz.questions.push(...added);
    logAudit('Ajout lot questions quiz', `${quiz.title} (+${added.length})`);
    await saveStoreAsync(store);
    await persistCatalogEntityToConvex('quiz', quiz.id, quiz);
    return NextResponse.json({ state: serializeClientState(store, actor) });
  }

  if (action === 'update_quiz') {
    const quizId = String(body.quizId ?? '');
    const quiz = store.quizzes.find((q) => q.id === quizId);
    if (!quiz) {
      return NextResponse.json({ error: 'Quiz introuvable.' }, { status: 404 });
    }
    if (body.courseId !== undefined && String(body.courseId).trim()) {
      const nextCourse = [...store.courses, ...store.renforcementCourses].find(
        (c) => c.id === String(body.courseId).trim()
      );
      if (!nextCourse) {
        return NextResponse.json({ error: 'Cours associé introuvable.' }, { status: 400 });
      }
      quiz.courseId = nextCourse.id;
      quiz.courseLabel = nextCourse.ueCode
        ? `${nextCourse.ueCode} · ${nextCourse.title}`
        : nextCourse.title;
      if (quiz.chapterId && !nextCourse.chapters.some((ch) => ch.id === quiz.chapterId)) {
        quiz.chapterId = undefined;
        quiz.chapterTitle = undefined;
      }
    }
    if (body.chapterId !== undefined) {
      const rawCh = String(body.chapterId ?? '').trim();
      const parentCourse = [...store.courses, ...store.renforcementCourses].find(
        (c) => c.id === quiz.courseId
      );
      if (!rawCh || rawCh === '__all__') {
        quiz.chapterId = undefined;
        quiz.isFinalTest = rawCh === '__all__' || Boolean(body.isFinalTest);
        quiz.chapterTitle = quiz.isFinalTest ? 'Tous les chapitres' : undefined;
      } else {
        const ch = parentCourse?.chapters.find((c) => c.id === rawCh);
        quiz.chapterId = ch?.id;
        quiz.chapterTitle = ch?.title;
        quiz.isFinalTest = false;
      }
    } else if (body.isFinalTest !== undefined) {
      quiz.isFinalTest = Boolean(body.isFinalTest);
      if (quiz.isFinalTest) {
        quiz.chapterId = undefined;
        quiz.chapterTitle = 'Tous les chapitres';
      }
    }
    if (body.title !== undefined && String(body.title).trim()) {
      quiz.title = String(body.title).trim();
    }
    if (body.passScorePercent !== undefined) {
      quiz.passScorePercent = Math.min(100, Math.max(10, Number(body.passScorePercent) || 60));
    }
    if (body.xpReward !== undefined) {
      quiz.xpReward = Math.max(0, Number(body.xpReward) || 50);
    }
    if (body.durationSeconds !== undefined) {
      quiz.durationSeconds = Math.max(60, Number(body.durationSeconds) || 600);
    }
    logAudit('Modification quiz', quiz.title);
    await saveStoreAsync(store);
    await persistCatalogEntityToConvex('quiz', quiz.id, quiz);
    return NextResponse.json({ state: serializeClientState(store, actor) });
  }

  if (action === 'add_question') {
    const quizId = String(body.quizId ?? '');
    const prompt = String(body.prompt ?? '').trim();
    const options: string[] = Array.isArray(body.options) ? body.options.map(String) : [];
    const correctIndex = Number(body.correctIndex ?? 1);
    const explanation = String(body.explanation ?? '').trim();
    const hint = String(body.hint ?? '').trim();
    const code = String(body.code ?? '').trim();

    if (!prompt || options.filter((o) => o.trim()).length < 2) {
      return NextResponse.json(
        { error: 'Énoncé et au moins 2 réponses requis.' },
        { status: 400 }
      );
    }

    const quiz = store.quizzes.find((q) => q.id === quizId);
    if (!quiz) {
      return NextResponse.json({ error: 'Quiz cible introuvable.' }, { status: 404 });
    }
    const labels = ['A', 'B', 'C', 'D'];
    const choices = options
      .filter((t) => t.trim().length > 0)
      .slice(0, 4)
      .map((text, idx) => ({
        id: labels[idx].toLowerCase(),
        label: labels[idx],
        text,
      }));
    const correctChoice = choices[correctIndex] ?? choices[0];

    quiz.questions.push({
      id: `q_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      prompt,
      code: code || undefined,
      type: 'single',
      choices,
      correctChoiceIds: [correctChoice.id],
      explanation: explanation || 'Bonne réponse validée par l’équipe Learnity.',
      hint: hint || undefined,
      chapterTitle: String(body.chapterTitle ?? '').trim() || quiz.chapterTitle,
    });
    logAudit('Ajout question quiz', quiz.title);
    await saveStoreAsync(store);
    await persistCatalogEntityToConvex('quiz', quiz.id, quiz);
    return NextResponse.json({ state: serializeClientState(store, actor) });
  }

  if (action === 'update_question') {
    const quizId = String(body.quizId ?? '');
    const questionId = String(body.questionId ?? '');
    const prompt = String(body.prompt ?? '').trim();
    const options: string[] = Array.isArray(body.options) ? body.options.map(String) : [];
    const correctIndex = Number(body.correctIndex ?? 0);
    const explanation = String(body.explanation ?? '').trim();
    const hint = body.hint !== undefined ? String(body.hint).trim() : undefined;

    const quiz = store.quizzes.find((q) => q.id === quizId);
    const question = quiz?.questions.find((q) => q.id === questionId);
    if (!quiz || !question || !prompt) {
      return NextResponse.json({ error: 'Question introuvable ou énoncé vide.' }, { status: 400 });
    }
    const labels = ['A', 'B', 'C', 'D'];
    const filtered = options.filter((t) => t.trim().length > 0).slice(0, 4);
    if (filtered.length >= 2) {
      question.choices = filtered.map((text, idx) => ({
        id: labels[idx].toLowerCase(),
        label: labels[idx],
        text,
      }));
      const correctChoice = question.choices[correctIndex] ?? question.choices[0];
      question.correctChoiceIds = [correctChoice.id];
    }
    question.prompt = prompt;
    if (explanation) question.explanation = explanation;
    if (hint !== undefined) question.hint = hint || undefined;

    logAudit('Modification question quiz', quiz.title);
    await saveStoreAsync(store);
    await persistCatalogEntityToConvex('quiz', quiz.id, quiz);
    return NextResponse.json({ state: serializeClientState(store, actor) });
  }

  if (action === 'delete_question') {
    const quizId = String(body.quizId ?? '');
    const questionId = String(body.questionId ?? '');
    const quiz = store.quizzes.find((q) => q.id === quizId);
    if (!quiz) {
      return NextResponse.json({ error: 'Quiz introuvable.' }, { status: 404 });
    }
    quiz.questions = quiz.questions.filter((q) => q.id !== questionId);
    logAudit('Suppression question quiz', quiz.title);
    await saveStoreAsync(store);
    await persistCatalogEntityToConvex('quiz', quiz.id, quiz);
    return NextResponse.json({ state: serializeClientState(store, actor) });
  }

  if (action === 'delete_quiz') {
    const quizId = String(body.quizId ?? '');
    const idx = store.quizzes.findIndex((q) => q.id === quizId);
    if (idx === -1) {
      return NextResponse.json({ error: 'Quiz introuvable.' }, { status: 404 });
    }
    const [removed] = store.quizzes.splice(idx, 1);
    if (!Array.isArray(store.deletedQuizIds)) {
      store.deletedQuizIds = [];
    }
    if (!store.deletedQuizIds.includes(quizId)) {
      store.deletedQuizIds.push(quizId);
    }
    for (const draft of store.aiQuizDrafts ?? []) {
      if (draft.targetQuizId === quizId) {
        draft.targetQuizId = undefined;
      }
    }
    for (const c of [...store.courses, ...store.renforcementCourses]) {
      for (const ch of c.chapters) {
        for (const l of ch.lessons) {
          if (l.quizId === quizId) l.quizId = undefined;
        }
      }
    }
    logAudit('Suppression quiz', removed.title);
    await saveStoreAsync(store);
    await deleteCatalogEntityFromConvex('quiz', quizId);
    return NextResponse.json({ state: serializeClientState(store, actor) });
  }

  return null;
}
