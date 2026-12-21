import fs from 'node:fs';
import { NextRequest, NextResponse } from 'next/server';
import { recomputeCourseCounts, slugifyCourseTitle } from '@/lib/core/admin';
import type { ImageContentBlock, LessonContentBlock, PdfCoursePlan } from '@/lib/core/lesson-blocks';
import { isStaffRole } from '@/lib/core/rbac';
import type {
  Chapter,
  Course,
  CourseKind,
  CourseLevel,
  Lesson,
  LessonExercise,
  LessonResource,
  Quiz,
} from '@/lib/core/types';
import { GeminiConfigError } from '@/lib/server/gemini-quiz';
import {
  analyzePdfCoursePlan,
  extractPdfCourseContent,
  type ExtractedChapterPayload,
  type ExtractedLessonPayload,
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
  uploadPdfToConvexStorage,
} from '@/lib/server/course-catalog-sync';
import { verifySameOriginRequest } from '@/lib/server/security';
import { getSessionUser, serializeClientState } from '@/lib/server/session';
import { loadStoreAsync, saveStoreAsync } from '@/lib/server/store';

export const runtime = 'nodejs';
export const maxDuration = 120;

const MAX_PDF_IMPORT_BYTES = 25 * 1024 * 1024; // 25 MB

function isAllowedConvexStorageUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return host.endsWith('.convex.cloud') || host.endsWith('.convex.site');
  } catch {
    return false;
  }
}

async function fetchStoredPdfBuffer(
  rawUrl: string,
  fileName: string
): Promise<{ buffer: Buffer; isConvex: boolean }> {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error('URL du PDF stocké manquante.');
  }

  // Case 1: Stored on Convex _storage (HTTPS *.convex.cloud / *.convex.site)
  if (isAllowedConvexStorageUrl(trimmed)) {
    const res = await fetch(trimmed);
    if (!res.ok) {
      throw new Error(`Impossible de télécharger le PDF depuis Convex (${res.status}).`);
    }
    const arrayBuffer = await res.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    if (buffer.length === 0) {
      throw new Error('Le fichier PDF stocké dans Convex est vide.');
    }
    if (buffer.length > MAX_PDF_IMPORT_BYTES) {
      throw new Error('Le fichier PDF dépasse la limite maximale de 25 Mo.');
    }
    const detected = detectResourceFormat(buffer, fileName || 'support.pdf', 'application/pdf');
    if (!detected || detected.type !== 'pdf') {
      throw new Error('Le fichier stocké n’est pas un document PDF valide.');
    }
    return { buffer, isConvex: true };
  }

  // Case 2: Local fallback resource route (/api/resources/files/...)
  if (trimmed.startsWith('/api/resources/files/')) {
    const storedName = trimmed.split('/').pop() ?? '';
    const resolved = await resolveLocalResourceFile(storedName);
    if (!resolved) {
      throw new Error('Le fichier PDF local est introuvable sur cette instance serveur.');
    }
    const buffer = await fs.promises.readFile(resolved.filePath);
    if (buffer.length === 0) {
      throw new Error('Le fichier PDF local est vide.');
    }
    return { buffer, isConvex: false };
  }

  throw new Error('URL de PDF non autorisée (seul le stockage Convex ou local est accepté).');
}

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

interface ManualChapterInput {
  code?: string;
  title: string;
  description?: string;
  pageStart?: number;
  pageEnd?: number;
  contentMarkdown?: string;
  illustrationUrl?: string;
  illustrationCaption?: string;
  hasAtelier?: boolean;
  atelierTitle?: string;
  atelierContent?: string;
  hasAuditIa?: boolean;
  auditPrompt?: string;
  auditHint?: string;
  auditSolution?: string;
  duration?: string;
}

function buildChaptersFromManualInput(
  manualChapters: ManualChapterInput[],
  splitMode: PdfSplitMode
): ExtractedChapterPayload[] {
  return manualChapters
    .filter((ch) => ch && typeof ch.title === 'string' && ch.title.trim().length > 0)
    .map((ch, idx) => {
      const order = idx + 1;
      const title = ch.title.trim();
      const description = String(ch.description ?? '').trim();
      const markdown = String(ch.contentMarkdown ?? '').trim();
      const illustrationUrl = String(ch.illustrationUrl ?? '').trim();
      const illustrationCaption = String(ch.illustrationCaption ?? '').trim();
      const duration = String(ch.duration ?? '12 min').trim() || '12 min';

      const mainBlocks: LessonContentBlock[] = [];

      if (illustrationUrl) {
        const imgBlock: ImageContentBlock = {
          type: 'image',
          title: illustrationCaption ? undefined : `Illustration — ${title}`,
          url: illustrationUrl,
          alt: illustrationCaption || `Illustration du chapitre ${title}`,
          caption: illustrationCaption || undefined,
          layout: 'full',
        };
        mainBlocks.push(imgBlock);
      }

      if (markdown) {
        mainBlocks.push({
          type: 'markdown',
          content: markdown,
        });
      } else if (description) {
        mainBlocks.push({
          type: 'markdown',
          content: description,
        });
      }

      const exercise: LessonExercise | undefined =
        ch.hasAuditIa && ch.auditPrompt?.trim()
          ? {
              prompt: ch.auditPrompt.trim(),
              hint:
                ch.auditHint?.trim() ||
                'Relis attentivement les points clés du chapitre avant de vérifier le corrigé.',
              solutionCode: ch.auditSolution?.trim() || '',
            }
          : undefined;

      const hasPracticeSection = Boolean(
        (ch.hasAtelier && ch.atelierContent?.trim()) || exercise
      );

      const lessons: ExtractedLessonPayload[] = [];

      if (splitMode === 'two_lessons' && hasPracticeSection) {
        lessons.push({
          title: `${title} — Cours`,
          type: 'Texte',
          duration,
          summary: description || `Notions essentielles de ${title}.`,
          contentMarkdown: markdown || description || `Contenu du chapitre ${title}.`,
          contentBlocks:
            mainBlocks.length > 0
              ? mainBlocks
              : [{ type: 'markdown', content: description || `Contenu du chapitre ${title}.` }],
        });

        const practiceBlocks: LessonContentBlock[] = [];
        if (ch.hasAtelier && ch.atelierContent?.trim()) {
          practiceBlocks.push({
            type: 'live_coding_atelier',
            title: ch.atelierTitle?.trim() || `ATELIER LIVE-CODING · ${title}`,
            duration: '15 min',
            steps: [
              {
                number: 1,
                label: 'CONSIGNE PRATIQUE',
                tone: 'orange',
                content: ch.atelierContent.trim(),
              },
            ],
          });
        }

        lessons.push({
          title: `${title} — Atelier & Audit IA`,
          type: 'Texte',
          duration: '15 min',
          summary: `Mise en pratique et exercice d'audit IA pour ${title}.`,
          contentMarkdown: ch.atelierContent?.trim() || exercise?.prompt || `Atelier pratique de ${title}.`,
          contentBlocks: practiceBlocks,
          exercise,
        });
      } else {
        if (ch.hasAtelier && ch.atelierContent?.trim()) {
          mainBlocks.push({
            type: 'live_coding_atelier',
            title: ch.atelierTitle?.trim() || `ATELIER LIVE-CODING · ${title}`,
            duration: '15 min',
            steps: [
              {
                number: 1,
                label: 'CONSIGNE PRATIQUE',
                tone: 'orange',
                content: ch.atelierContent.trim(),
              },
            ],
          });
        }

        lessons.push({
          title,
          type: 'Texte',
          duration,
          summary: description || `Contenu complet du chapitre ${title}.`,
          contentMarkdown: markdown || description || `Contenu du chapitre ${title}.`,
          contentBlocks:
            mainBlocks.length > 0
              ? mainBlocks
              : [{ type: 'markdown', content: description || `Contenu du chapitre ${title}.` }],
          exercise,
        });
      }

      return {
        order,
        title,
        description,
        lessons,
      };
    });
}

async function commitImportedChapters(params: {
  store: Awaited<ReturnType<typeof loadStoreAsync>>;
  sessionUser: NonNullable<Awaited<ReturnType<typeof getSessionUser>>>;
  extractedChapters: ExtractedChapterPayload[];
  plan: PdfCoursePlan;
  kind: CourseKind;
  targetCourseId?: string;
  lifetimePriceFcfa: number;
  ueCode?: string;
  semester?: string;
  modelUsed: string;
  auditActionLabel: string;
  originalPdfResource?: LessonResource;
  pdfStoredInConvex?: boolean;
}): Promise<NextResponse> {
  const {
    store,
    sessionUser,
    extractedChapters,
    plan,
    kind,
    targetCourseId,
    lifetimePriceFcfa,
    ueCode,
    semester,
    modelUsed,
    auditActionLabel,
    originalPdfResource,
    pdfStoredInConvex,
  } = params;

  const existingCourse = targetCourseId
    ? [...store.courses, ...store.renforcementCourses].find((c) => c.id === targetCourseId)
    : undefined;

  if (targetCourseId && !existingCourse) {
    return NextResponse.json(
      { error: 'Le cours cible sélectionné est introuvable.' },
      { status: 404 }
    );
  }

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

  const chapterOrderOffset = existingCourse ? existingCourse.chapters.length : 0;
  const existingLessonCount = existingCourse
    ? existingCourse.chapters.reduce((sum, ch) => sum + ch.lessons.length, 0)
    : 0;
  const courseTitleForQuiz = existingCourse ? existingCourse.title : plan.title;

  const createdQuizzes: Quiz[] = [];
  const chapters: Chapter[] = [];
  let globalLessonRank = existingLessonCount;
  let attachedPdf = false;

  for (let chIdx = 0; chIdx < extractedChapters.length; chIdx++) {
    const extCh = extractedChapters[chIdx];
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
        resources: !attachedPdf && originalPdfResource ? [originalPdfResource] : undefined,
      };
      if (!attachedPdf && originalPdfResource) attachedPdf = true;
      lessons.push(lesson);
    }

    if (extCh.quizQuestions && extCh.quizQuestions.length > 0) {
      const quizId = `quiz_pdf_${nowTs}_${chapterOrder}`;
      const isLastChapter = chIdx === extractedChapters.length - 1;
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
    if (createdQuizzes.some((q) => q.isFinalTest)) {
      for (const existingQuiz of store.quizzes) {
        if (existingQuiz.courseId === existingCourse.id && existingQuiz.isFinalTest) {
          existingQuiz.isFinalTest = false;
        }
      }
    }

    existingCourse.chapters.push(...chapters);
    existingCourse.objectives = Array.from(
      new Set([...existingCourse.objectives, ...(plan.objectives ?? [])])
    ).slice(0, 12);
    existingCourse.tags = Array.from(
      new Set([...existingCourse.tags, ...(plan.tags ?? [])])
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
      action: auditActionLabel,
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
      convexError: convexSync.ok ? undefined : convexSync.error,
      pdfStoredInConvex: Boolean(pdfStoredInConvex),
      appendedToExisting: true,
      summary: {
        chaptersCount: chapters.length,
        lessonsCount: addedLessonsCount,
        quizzesCount: createdQuizzes.length,
        modelUsed,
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
      plan.objectives && plan.objectives.length > 0
        ? plan.objectives
        : ['Maîtriser les notions clés du support de cours.'],
    tags: plan.tags && plan.tags.length > 0 ? plan.tags : [plan.technology, 'Cours structuré'],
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
    action: auditActionLabel,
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
    convexError: convexSync.ok ? undefined : convexSync.error,
    pdfStoredInConvex: Boolean(pdfStoredInConvex),
    appendedToExisting: false,
    summary: {
      chaptersCount: chapters.length,
      lessonsCount: newCourse.lessonCount,
      quizzesCount: createdQuizzes.length,
      modelUsed,
    },
    state: serializeClientState(store, sessionUser),
  });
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
   * MODE 1 & STATELESS MODE 2: multipart/form-data
   * - mode='analyze' (default): Analyze PDF course plan
   * - mode='extract': Extract full content directly from uploaded PDF bytes
   *   (avoids relying on ephemeral /tmp across serverless invocations)
   * ------------------------------------------------------------------ */
  if (contentType.includes('multipart/form-data')) {
    try {
      const formData = await req.formData();
      const mode = String(formData.get('mode') ?? 'analyze').trim();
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

      // Stateless extract mode: browser re-sends PDF bytes + reviewed plan
      if (mode === 'extract') {
        const planRaw = String(formData.get('plan') ?? '').trim();
        let plan: PdfCoursePlan | undefined;
        try {
          plan = JSON.parse(planRaw) as PdfCoursePlan;
        } catch {
          return NextResponse.json({ error: 'Plan de cours JSON invalide.' }, { status: 400 });
        }

        if (!plan || !Array.isArray(plan.chapters) || plan.chapters.length === 0) {
          return NextResponse.json(
            { error: 'Le plan de cours doit contenir au moins un chapitre.' },
            { status: 400 }
          );
        }

        const kind: CourseKind =
          String(formData.get('kind') ?? 'training') === 'reinforcement'
            ? 'reinforcement'
            : 'training';
        const splitMode: PdfSplitMode =
          String(formData.get('splitMode') ?? 'two_lessons') === 'one_lesson'
            ? 'one_lesson'
            : 'two_lessons';
        const targetCourseIdRaw = String(formData.get('targetCourseId') ?? '').trim();
        const targetCourseId = targetCourseIdRaw || undefined;
        const lifetimePriceFcfa = Math.max(
          0,
          Number(formData.get('lifetimePriceFcfa') ?? (kind === 'reinforcement' ? 0 : 15000)) || 0
        );
        const ueCode = String(formData.get('ueCode') ?? '').trim().toUpperCase() || undefined;
        const semester = String(formData.get('semester') ?? '').trim() || undefined;

        const sizeLabel = `${(file.size / (1024 * 1024)).toFixed(2)} Mo`;
        let pdfFileUrl: string | null = null;
        let pdfFileName = file.name;
        let pdfSizeLabel = sizeLabel;
        let pdfStoredInConvex = false;

        // 1. Primary: Store PDF persistently in Convex _storage (works in serverless prod!)
        const convexUpload = await uploadPdfToConvexStorage(buffer, file.type || 'application/pdf');
        if (convexUpload.ok) {
          pdfFileUrl = convexUpload.fileUrl;
          pdfStoredInConvex = true;
        } else {
          // 2. Fallback: local disk (useful in local dev when Convex storage isn't pushed yet)
          try {
            const saved = await saveUploadedResource({
              buffer,
              originalName: file.name,
              mimeType: file.type || 'application/pdf',
            });
            pdfFileUrl = saved.fileUrl;
            pdfFileName = saved.fileName;
            pdfSizeLabel = saved.sizeLabel;
          } catch {
            // Non-fatal in read-only/serverless environments
          }
        }

        const extracted = await extractPdfCourseContent({
          pdfBuffer: buffer,
          plan,
          splitMode,
        });

        const originalPdfResource: LessonResource | undefined = pdfFileUrl
          ? {
              id: `res_pdf_${Date.now()}`,
              title: `Support complet PDF — ${plan.title}`,
              fileName: pdfFileName,
              type: 'pdf',
              size: pdfSizeLabel,
              fileUrl: pdfFileUrl,
              sourceType: 'upload',
            }
          : undefined;

        return commitImportedChapters({
          store,
          sessionUser,
          extractedChapters: extracted.chapters,
          plan,
          kind,
          targetCourseId,
          lifetimePriceFcfa,
          ueCode,
          semester,
          modelUsed: extracted.modelUsed,
          auditActionLabel: targetCourseId
            ? 'Ajout tome PDF dans un cours existant (IA)'
            : 'Import cours depuis PDF (IA)',
          originalPdfResource,
          pdfStoredInConvex,
        });
      }

      // Default mode='analyze': Analyze PDF structure & table of contents
      let savedResource: {
        storedFileName: string;
        fileUrl: string;
        fileName: string;
        sizeLabel: string;
        sizeBytes: number;
      } | null = null;
      try {
        const saved = await saveUploadedResource({
          buffer,
          originalName: file.name,
          mimeType: file.type || 'application/pdf',
        });
        savedResource = {
          storedFileName: saved.fileUrl.split('/').pop() ?? '',
          fileUrl: saved.fileUrl,
          fileName: saved.fileName,
          sizeLabel: saved.sizeLabel,
          sizeBytes: saved.sizeBytes,
        };
      } catch {
        // Non-fatal: browser keeps the file in memory for Step 2
      }

      const { plan, modelUsed } = await analyzePdfCoursePlan({
        pdfBuffer: buffer,
        originalFileName: file.name,
      });

      return NextResponse.json({
        plan,
        modelUsed,
        uploadedResource: savedResource ?? {
          storedFileName: '',
          fileUrl: '',
          fileName: file.name,
          sizeLabel: `${(file.size / (1024 * 1024)).toFixed(2)} Mo`,
          sizeBytes: file.size,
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
   * APPLICATION/JSON:
   * - manualMode: true -> Direct manual slicing (zero AI, zero /tmp!)
   * - otherwise -> Legacy Step 2 using storedFileName
   * ------------------------------------------------------------------ */
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Corps JSON invalide.' }, { status: 400 });
  }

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
    typeof body.ueCode === 'string' && body.ueCode.trim()
      ? body.ueCode.trim().toUpperCase()
      : undefined;
  const semester =
    typeof body.semester === 'string' && body.semester.trim() ? body.semester.trim() : undefined;

  if (body.sourceAction === 'analyze_url') {
    const sourcePdfUrl = String(body.sourcePdfUrl ?? '').trim();
    const sourcePdfName = String(body.sourcePdfName ?? 'support-cours.pdf').trim();
    const sourcePdfSizeLabel = String(body.sourcePdfSizeLabel ?? '').trim();

    try {
      const { buffer, isConvex } = await fetchStoredPdfBuffer(sourcePdfUrl, sourcePdfName);
      const { plan, modelUsed } = await analyzePdfCoursePlan({
        pdfBuffer: buffer,
        originalFileName: sourcePdfName,
      });

      return NextResponse.json({
        plan,
        modelUsed,
        sourcePdfUrl,
        sourcePdfName,
        sourcePdfSizeLabel:
          sourcePdfSizeLabel || `${(buffer.length / (1024 * 1024)).toFixed(2)} Mo`,
        pdfStoredInConvex: isConvex,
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
              : "Impossible d'analyser le PDF stocké.",
        },
        { status: 500 }
      );
    }
  }

  if (body.sourceAction === 'extract_url') {
    const sourcePdfUrl = String(body.sourcePdfUrl ?? '').trim();
    const sourcePdfName = String(body.sourcePdfName ?? 'support-cours.pdf').trim();
    const sourcePdfSizeLabel = String(body.sourcePdfSizeLabel ?? '1 Mo').trim();
    const plan = body.plan as PdfCoursePlan | undefined;

    if (!plan || !Array.isArray(plan.chapters) || plan.chapters.length === 0) {
      return NextResponse.json(
        { error: 'Plan de cours invalide ou sans chapitre.' },
        { status: 400 }
      );
    }

    try {
      const { buffer, isConvex } = await fetchStoredPdfBuffer(sourcePdfUrl, sourcePdfName);
      const extracted = await extractPdfCourseContent({
        pdfBuffer: buffer,
        plan,
        splitMode,
      });

      const originalPdfResource: LessonResource = {
        id: `res_pdf_${Date.now()}`,
        title: `Support complet PDF — ${plan.title}`,
        fileName: sourcePdfName,
        type: 'pdf',
        size: sourcePdfSizeLabel || `${(buffer.length / (1024 * 1024)).toFixed(2)} Mo`,
        fileUrl: sourcePdfUrl,
        sourceType: 'upload',
      };

      return commitImportedChapters({
        store,
        sessionUser,
        extractedChapters: extracted.chapters,
        plan,
        kind,
        targetCourseId,
        lifetimePriceFcfa,
        ueCode,
        semester,
        modelUsed: extracted.modelUsed,
        auditActionLabel: targetCourseId
          ? 'Ajout tome depuis PDF Convex (IA)'
          : 'Import cours depuis PDF Convex (IA)',
        originalPdfResource,
        pdfStoredInConvex: isConvex,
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
              : "Erreur lors de la génération du cours depuis le PDF stocké.",
        },
        { status: 500 }
      );
    }
  }

  if (body.manualMode === true) {
    const plan = body.plan as PdfCoursePlan | undefined;
    const rawChapters = Array.isArray(body.manualChapters)
      ? (body.manualChapters as ManualChapterInput[])
      : [];

    if (!plan || !plan.title?.trim() || rawChapters.length === 0) {
      return NextResponse.json(
        { error: 'Veuillez renseigner un titre et au moins un chapitre.' },
        { status: 400 }
      );
    }

    const extractedChapters = buildChaptersFromManualInput(rawChapters, splitMode);
    if (extractedChapters.length === 0) {
      return NextResponse.json(
        { error: 'Chaque chapitre doit contenir un titre valide.' },
        { status: 400 }
      );
    }

    return commitImportedChapters({
      store,
      sessionUser,
      extractedChapters,
      plan,
      kind,
      targetCourseId,
      lifetimePriceFcfa,
      ueCode,
      semester,
      modelUsed: 'manual',
      auditActionLabel: targetCourseId
        ? 'Ajout chapitres en découpage manuel'
        : 'Création cours par découpage manuel',
    });
  }

  const storedFileName = String(body.storedFileName ?? '').trim();
  const fileUrl = String(body.fileUrl ?? '').trim();
  const fileName = String(body.fileName ?? 'support-cours.pdf').trim();
  const sizeLabel = String(body.sizeLabel ?? '1 Mo').trim();
  const plan = body.plan as PdfCoursePlan | undefined;

  if (!storedFileName || !plan || !Array.isArray(plan.chapters) || plan.chapters.length === 0) {
    return NextResponse.json(
      { error: 'Plan de cours ou fichier PDF manquant pour lancer l’importation.' },
      { status: 400 }
    );
  }

  const resolved = await resolveLocalResourceFile(storedFileName);
  if (!resolved) {
    return NextResponse.json(
      {
        error:
          'Le fichier PDF temporaire est introuvable sur cette instance serveur. Réessayez l’import ou passez en découpage manuel.',
      },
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

    const originalPdfResource: LessonResource = {
      id: `res_pdf_${Date.now()}`,
      title: `Support complet PDF — ${plan.title}`,
      fileName,
      type: 'pdf',
      size: sizeLabel,
      fileUrl: fileUrl || `/api/resources/files/${storedFileName}`,
      sourceType: 'upload',
    };

    return commitImportedChapters({
      store,
      sessionUser,
      extractedChapters: extracted.chapters,
      plan,
      kind,
      targetCourseId,
      lifetimePriceFcfa,
      ueCode,
      semester,
      modelUsed: extracted.modelUsed,
      auditActionLabel: targetCourseId
        ? 'Ajout tome PDF dans un cours existant (IA)'
        : 'Import cours depuis PDF (IA)',
      originalPdfResource,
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
