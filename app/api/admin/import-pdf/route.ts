import fs from 'node:fs';
import { NextRequest, NextResponse } from 'next/server';
import { recomputeCourseCounts, slugifyCourseTitle } from '@/lib/core/admin';
import type { PdfCoursePlan } from '@/lib/core/lesson-blocks';
import { isStaffRole } from '@/lib/core/rbac';
import type {
  Chapter,
  Course,
  CourseKind,
  CourseLevel,
  Lesson,
  LessonResource,
  Quiz,
} from '@/lib/core/types';
import { GeminiConfigError } from '@/lib/server/gemini-quiz';
import {
  analyzePdfCoursePlan,
  extractPdfCourseContent,
  type PdfSplitMode,
} from '@/lib/server/pdf-course-importer';
import {
  detectResourceFormat,
  resolveLocalResourceFile,
  saveUploadedResource,
} from '@/lib/server/resource-storage';
import {
  persistCatalogEntityToConvex,
  persistCourseToConvex,
} from '@/lib/server/course-catalog-sync';
import { verifySameOriginRequest } from '@/lib/server/security';
import { getSessionUser, serializeClientState } from '@/lib/server/session';
import { loadStoreAsync, saveStoreAsync } from '@/lib/server/store';

export const runtime = 'nodejs';
export const maxDuration = 120;

const MAX_PDF_IMPORT_BYTES = 25 * 1024 * 1024; // 25 MB

function pickAccentVariant(domain: string): Course['accentVariant'] {
  if (domain === 'IA' || domain === 'Data & IA') return 'dark';
  if (domain === 'Web design') return 'yellow';
  if (domain === 'E-commerce') return 'peach';
  if (domain === 'Bases de données' || domain === 'Réseaux') return 'cream';
  return 'orange';
}

function pickIconText(technology: string, domain: string): string {
  const tech = technology.trim().toLowerCase();
  if (tech.includes('html') || tech.includes('css')) return '</>';
  if (tech.includes('javascript') || tech.includes('js')) return 'JS';
  if (tech.includes('typescript') || tech.includes('ts')) return 'TS';
  if (tech.includes('python')) return 'Py';
  if (tech.includes('sql')) return 'SQL';
  if (tech.includes('react') || tech.includes('next')) return 'Rx';
  if (domain === 'IA' || domain === 'Data & IA') return 'AI';
  return technology.trim().slice(0, 3).toUpperCase() || 'PDF';
}

export async function POST(req: NextRequest) {
  if (!verifySameOriginRequest(req)) {
    return NextResponse.json({ error: 'Origine de requête non autorisée.' }, { status: 403 });
  }

  const store = await loadStoreAsync();
  const sessionUser = await getSessionUser(store);

  if (!sessionUser || !isStaffRole(sessionUser.role)) {
    return NextResponse.json(
      { error: 'Accès réservé à l’équipe pédagogique et aux administrateurs.' },
      { status: sessionUser ? 403 : 401 }
    );
  }

  const contentType = req.headers.get('content-type') ?? '';

  /* ------------------------------------------------------------------
   * MODE 1: multipart/form-data -> Upload PDF + Analyze Course Plan
   * ------------------------------------------------------------------ */
  if (contentType.includes('multipart/form-data')) {
    try {
      const formData = await req.formData();
      const file = formData.get('file');
      if (!file || !(file instanceof File)) {
        return NextResponse.json(
          { error: 'Veuillez sélectionner un fichier PDF à importer.' },
          { status: 400 }
        );
      }

      if (file.size === 0) {
        return NextResponse.json({ error: 'Le fichier PDF est vide.' }, { status: 400 });
      }

      if (file.size > MAX_PDF_IMPORT_BYTES) {
        return NextResponse.json(
          { error: 'Le fichier PDF dépasse la limite maximale de 25 Mo.' },
          { status: 413 }
        );
      }

      const arrayBuffer = await file.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);

      const detected = detectResourceFormat(buffer, file.name, file.type);
      if (!detected || detected.type !== 'pdf') {
        return NextResponse.json(
          { error: 'Le fichier doit être un document PDF valide (%PDF).' },
          { status: 400 }
        );
      }

      const saved = await saveUploadedResource({
        buffer,
        originalName: file.name,
        mimeType: file.type || 'application/pdf',
      });

      const storedFileName = saved.fileUrl.split('/').pop() ?? '';
      const { plan, modelUsed } = await analyzePdfCoursePlan({
        pdfBuffer: buffer,
        originalFileName: file.name,
      });

      return NextResponse.json({
        plan,
        modelUsed,
        uploadedResource: {
          storedFileName,
          fileUrl: saved.fileUrl,
          fileName: saved.fileName,
          sizeLabel: saved.sizeLabel,
          sizeBytes: saved.sizeBytes,
        },
      });
    } catch (err) {
      if (err instanceof GeminiConfigError) {
        return NextResponse.json({ error: err.message }, { status: err.status });
      }
      return NextResponse.json(
        {
          error:
            err instanceof Error
              ? err.message
              : "Impossible d'analyser la structure du PDF.",
        },
        { status: 500 }
      );
    }
  }

  /* ------------------------------------------------------------------
   * MODE 2: application/json -> Full Extraction & Course Creation
   * ------------------------------------------------------------------ */
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Corps JSON invalide.' }, { status: 400 });
  }

  const storedFileName = String(body.storedFileName ?? '').trim();
  const fileUrl = String(body.fileUrl ?? '').trim();
  const fileName = String(body.fileName ?? 'support-cours.pdf').trim();
  const sizeLabel = String(body.sizeLabel ?? '1 Mo').trim();
  const plan = body.plan as PdfCoursePlan | undefined;
  const kind: CourseKind = body.kind === 'reinforcement' ? 'reinforcement' : 'training';
  const splitMode: PdfSplitMode = body.splitMode === 'one_lesson' ? 'one_lesson' : 'two_lessons';
  const targetCourseId =
    typeof body.targetCourseId === 'string' && body.targetCourseId.trim()
      ? body.targetCourseId.trim()
      : undefined;
  const lifetimePriceFcfa = Math.max(
    0,
    Number(body.lifetimePriceFcfa ?? (kind === 'reinforcement' ? 0 : 15000)) || 0
  );
  const ueCode =
    typeof body.ueCode === 'string' && body.ueCode.trim() ? body.ueCode.trim().toUpperCase() : undefined;
  const semester =
    typeof body.semester === 'string' && body.semester.trim() ? body.semester.trim() : undefined;

  if (!storedFileName || !plan || !Array.isArray(plan.chapters) || plan.chapters.length === 0) {
    return NextResponse.json(
      { error: 'Plan de cours ou fichier PDF manquant pour lancer l’importation.' },
      { status: 400 }
    );
  }

  const existingCourse = targetCourseId
    ? [...store.courses, ...store.renforcementCourses].find((c) => c.id === targetCourseId)
    : undefined;

  if (targetCourseId && !existingCourse) {
    return NextResponse.json(
      { error: 'Le cours cible sélectionné est introuvable.' },
      { status: 404 }
    );
  }

  const resolved = await resolveLocalResourceFile(storedFileName);
  if (!resolved) {
    return NextResponse.json(
      { error: 'Le fichier PDF temporaire est introuvable. Veuillez le sélectionner à nouveau.' },
      { status: 404 }
    );
  }

  try {
    const pdfBuffer = await fs.promises.readFile(resolved.filePath);
    const extracted = await extractPdfCourseContent({
      pdfBuffer,
      plan,
      splitMode,
    });

    const nowTs = Date.now();
    const courseId = existingCourse
      ? existingCourse.id
      : kind === 'reinforcement'
        ? `renfo_pdf_${nowTs}`
        : `course_pdf_${nowTs}`;
    const slug = existingCourse
      ? existingCourse.slug
      : `${slugifyCourseTitle(plan.title) || 'cours-pdf'}-${nowTs.toString().slice(-4)}`;
    const level: CourseLevel =
      plan.level === 'Avancé' || plan.level === 'Intermédiaire' ? plan.level : 'Débutant';

    const originalPdfResource: LessonResource = {
      id: `res_pdf_${nowTs}`,
      title: `Support complet PDF — ${plan.title}`,
      fileName,
      type: 'pdf',
      size: sizeLabel,
      fileUrl: fileUrl || `/api/resources/files/${storedFileName}`,
      sourceType: 'upload',
    };

    const chapterOrderOffset = existingCourse ? existingCourse.chapters.length : 0;
    const existingLessonCount = existingCourse
      ? existingCourse.chapters.reduce((sum, ch) => sum + ch.lessons.length, 0)
      : 0;
    const courseTitleForQuiz = existingCourse ? existingCourse.title : plan.title;

    const createdQuizzes: Quiz[] = [];
    const chapters: Chapter[] = [];
    let globalLessonRank = existingLessonCount;
    let attachedPdf = false;

    for (let chIdx = 0; chIdx < extracted.chapters.length; chIdx++) {
      const extCh = extracted.chapters[chIdx];
      const chapterOrder = chapterOrderOffset + chIdx + 1;
      const chapterId = `ch_pdf_${nowTs}_${chapterOrder}`;
      const lessons: Lesson[] = [];

      for (let lIdx = 0; lIdx < extCh.lessons.length; lIdx++) {
        const extLesson = extCh.lessons[lIdx];
        globalLessonRank += 1;
        const lessonId = `les_pdf_${nowTs}_${chapterOrder}_${lIdx + 1}`;

        const lesson: Lesson = {
          id: lessonId,
          chapterId,
          title: extLesson.title,
          type: 'Texte',
          duration: extLesson.duration || '12 min',
          previewRank: !existingCourse && globalLessonRank <= 2 ? globalLessonRank : null,
          xpReward: extLesson.exercise ? 35 : 25,
          summary: extLesson.summary,
          contentMarkdown: extLesson.contentMarkdown,
          contentBlocks:
            extLesson.contentBlocks.length > 0 ? extLesson.contentBlocks : undefined,
          codeLanguage: extLesson.codeLanguage,
          codeSnippet: extLesson.codeSnippet,
          keyTakeaway: extLesson.keyTakeaway,
          exercise: extLesson.exercise,
          resources: !attachedPdf ? [originalPdfResource] : undefined,
        };
        if (!attachedPdf) attachedPdf = true;
        lessons.push(lesson);
      }

      if (extCh.quizQuestions && extCh.quizQuestions.length > 0) {
        const quizId = `quiz_pdf_${nowTs}_${chapterOrder}`;
        const isLastChapter = chIdx === extracted.chapters.length - 1;
        const quiz: Quiz = {
          id: quizId,
          courseId,
          chapterId,
          chapterTitle: extCh.title,
          title: extCh.quizTitle || `Quiz — ${extCh.title}`,
          courseLabel: courseTitleForQuiz,
          durationSeconds: Math.max(300, extCh.quizQuestions.length * 90),
          passScorePercent: 70,
          xpReward: isLastChapter ? 100 : 60,
          isFinalTest: isLastChapter,
          questions: extCh.quizQuestions.map((q, qIdx) => ({
            id: `q_pdf_${nowTs}_${chapterOrder}_${qIdx + 1}`,
            prompt: q.prompt,
            code: q.code,
            type: q.type,
            choices: q.choices,
            correctChoiceIds: q.correctChoiceIds,
            explanation: q.explanation,
            hint: q.hint,
            chapterTitle: q.chapterTitle || extCh.title,
          })),
        };
        createdQuizzes.push(quiz);

        globalLessonRank += 1;
        lessons.push({
          id: `les_pdf_quiz_${nowTs}_${chapterOrder}`,
          chapterId,
          title: quiz.title,
          type: 'Quiz',
          duration: `${Math.ceil(quiz.durationSeconds / 60)} min`,
          previewRank: null,
          xpReward: quiz.xpReward,
          summary: `Vérifie tes acquis avec ${quiz.questions.length} questions issues du support PDF.`,
          quizId,
          questionCount: quiz.questions.length,
        });
      }

      chapters.push({
        id: chapterId,
        courseId,
        order: chapterOrder,
        title: extCh.title,
        description: extCh.description || undefined,
        lessons,
      });
    }

    const addedLessonsCount = chapters.reduce((sum, ch) => sum + ch.lessons.length, 0);

    if (existingCourse) {
      // If the new tome brings a new final quiz, demote older final tests on this course
      if (createdQuizzes.some((q) => q.isFinalTest)) {
        for (const existingQuiz of store.quizzes) {
          if (existingQuiz.courseId === existingCourse.id && existingQuiz.isFinalTest) {
            existingQuiz.isFinalTest = false;
          }
        }
      }

      existingCourse.chapters.push(...chapters);
      existingCourse.objectives = Array.from(
        new Set([...existingCourse.objectives, ...plan.objectives])
      ).slice(0, 12);
      existingCourse.tags = Array.from(
        new Set([...existingCourse.tags, ...plan.tags])
      ).slice(0, 12);

      const counts = recomputeCourseCounts(existingCourse);
      existingCourse.lessonCount = counts.lessonCount;
      existingCourse.quizCount = counts.quizCount;
      existingCourse.hasFinalTest = counts.hasFinalTest;
      existingCourse.format = counts.primaryFormat;
      if (counts.totalDurationSeconds > 0) {
        existingCourse.totalDuration = counts.totalDuration;
      }

      for (const quiz of createdQuizzes) {
        store.quizzes.push(quiz);
      }

      store.auditLogs.unshift({
        id: `audit_${nowTs}`,
        actor: sessionUser.name,
        action: 'Ajout tome PDF dans un cours existant (IA)',
        target: `${existingCourse.title} (+${chapters.length} chapitres, +${addedLessonsCount} leçons, +${createdQuizzes.length} quiz)`,
        date: "Aujourd'hui",
      });

      await saveStoreAsync(store);
      const [convexSync] = await Promise.all([
        persistCourseToConvex(existingCourse),
        ...createdQuizzes.map((q) => persistCatalogEntityToConvex('quiz', q.id, q)),
      ]);

      return NextResponse.json({
        createdCourseId: existingCourse.id,
        courseSlug: existingCourse.slug,
        convexSynced: convexSync.ok,
        appendedToExisting: true,
        summary: {
          chaptersCount: chapters.length,
          lessonsCount: addedLessonsCount,
          quizzesCount: createdQuizzes.length,
          modelUsed: extracted.modelUsed,
        },
        state: serializeClientState(store, sessionUser),
      });
    }

    const newCourse: Course = {
      id: courseId,
      slug,
      kind,
      title: plan.title.trim(),
      subtitle: plan.subtitle.trim(),
      domain: plan.domain.trim() || 'Développement web',
      technology: plan.technology.trim() || 'HTML & CSS',
      level,
      format: 'Texte',
      status: 'Brouillon',
      isNew: true,
      lessonCount: 0,
      quizCount: 0,
      hasFinalTest: false,
      totalDuration: plan.totalDuration || '2 h 30',
      lifetimePriceFcfa,
      accentVariant: pickAccentVariant(plan.domain),
      iconText: pickIconText(plan.technology, plan.domain),
      prerequisites: plan.prerequisites || 'Aucun prérequis particulier.',
      objectives:
        plan.objectives.length > 0
          ? plan.objectives
          : ['Maîtriser les notions clés du support PDF importé.'],
      tags: plan.tags.length > 0 ? plan.tags : [plan.technology, 'PDF'],
      ownerId: sessionUser.id,
      ueCode: kind === 'reinforcement' ? ueCode : undefined,
      semester: kind === 'reinforcement' ? semester : undefined,
      credits: kind === 'reinforcement' ? 4 : undefined,
      examPrepReady: kind === 'reinforcement' ? true : undefined,
      chapters,
    };

    const counts = recomputeCourseCounts(newCourse);
    newCourse.lessonCount = counts.lessonCount;
    newCourse.quizCount = counts.quizCount;
    newCourse.hasFinalTest = counts.hasFinalTest;
    newCourse.format = counts.primaryFormat;
    if (counts.totalDurationSeconds > 0) {
      newCourse.totalDuration = counts.totalDuration;
    }

    if (kind === 'reinforcement') {
      store.renforcementCourses.unshift(newCourse);
    } else {
      store.courses.unshift(newCourse);
    }

    for (const quiz of createdQuizzes) {
      store.quizzes.push(quiz);
    }

    store.auditLogs.unshift({
      id: `audit_${nowTs}`,
      actor: sessionUser.name,
      action: 'Import cours depuis PDF (IA)',
      target: `${newCourse.title} (${chapters.length} chapitres, ${newCourse.lessonCount} leçons, ${createdQuizzes.length} quiz)`,
      date: "Aujourd'hui",
    });

    await saveStoreAsync(store);
    const [convexSync] = await Promise.all([
      persistCourseToConvex(newCourse),
      ...createdQuizzes.map((q) => persistCatalogEntityToConvex('quiz', q.id, q)),
    ]);

    return NextResponse.json({
      createdCourseId: newCourse.id,
      courseSlug: newCourse.slug,
      convexSynced: convexSync.ok,
      appendedToExisting: false,
      summary: {
        chaptersCount: chapters.length,
        lessonsCount: newCourse.lessonCount,
        quizzesCount: createdQuizzes.length,
        modelUsed: extracted.modelUsed,
      },
      state: serializeClientState(store, sessionUser),
    });
  } catch (err) {
    if (err instanceof GeminiConfigError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Erreur lors de l'extraction et la structuration du cours PDF.",
      },
      { status: 500 }
    );
  }
}
