import type { Chapter, Course, Lesson, QuizQuestion } from '@/lib/core/types';
import { callAiWithFailover, type AiUsageReport } from './ai-gateway';

export class GeminiConfigError extends Error {
  status: number;
  constructor(message: string, status = 503) {
    super(message);
    this.name = 'GeminiConfigError';
    this.status = status;
  }
}

export function isGeminiConfigured(): boolean {
  const gKey = process.env.GEMINI_API_KEY?.trim();
  const groqKey = process.env.GROQ_API_KEY?.trim();
  return Boolean(
    (gKey && gKey !== 'MY_GEMINI_API_KEY') ||
    (groqKey && groqKey !== 'MY_GROQ_API_KEY')
  );
}

export function buildCourseQuizContext(course: Course, chapterId?: string): {
  targetChapter: Chapter | null;
  contextText: string;
} {
  const targetChapter = chapterId
    ? course.chapters.find((ch) => ch.id === chapterId) ?? null
    : null;

  const chaptersToUse = targetChapter ? [targetChapter] : course.chapters;
  const sections = chaptersToUse.map((ch) => {
    const lessonLines = ch.lessons
      .filter((l) => l.type !== 'Quiz')
      .map((l) => {
        const parts = [`- Leçon "${l.title}" (${l.type}) : ${l.summary}`];
        if (l.keyTakeaway) parts.push(`  À retenir : ${l.keyTakeaway}`);
        if (l.codeSnippet) {
          parts.push(`  Code (${l.codeLanguage ?? 'Code'}) :\n${l.codeSnippet.slice(0, 500)}`);
        }
        if (l.exercise) parts.push(`  Exercice : ${l.exercise.prompt}`);
        return parts.join('\n');
      });

    return `Chapitre ${ch.order} : ${ch.title}\n${lessonLines.join('\n') || '- Contenu introductif'}`;
  });

  const contextText = [
    `Formation : ${course.title}`,
    `Technologie : ${course.technology} · Niveau : ${course.level} · Domaine : ${course.domain}`,
    `Description : ${course.subtitle}`,
    course.objectives.length > 0 ? `Objectifs : ${course.objectives.join(' ; ')}` : '',
    targetChapter
      ? `Périmètre ciblé : UNIQUEMENT le chapitre "${targetChapter.title}"`
      : 'Périmètre ciblé : Ensemble du cours (Test final)',
    '',
    'Contenu pédagogique réel du cours :',
    sections.join('\n\n'),
  ]
    .filter(Boolean)
    .join('\n');

  return { targetChapter, contextText };
}

interface RawGeneratedQuestion {
  prompt: string;
  code?: string;
  choices: string[];
  correctIndex: number;
  explanation: string;
  hint: string;
  chapterTitle?: string;
}

export async function generateQuizQuestionsWithAi(params: {
  course: Course;
  chapterId?: string;
  count: number;
  focus?: string;
  maxOutputTokens?: number;
  onUsage?: (usage: AiUsageReport) => void;
}): Promise<{ questions: QuizQuestion[]; chapterTitle?: string }> {
  const safeCount = Math.min(8, Math.max(1, Math.round(params.count) || 3));
  const { targetChapter, contextText } = buildCourseQuizContext(params.course, params.chapterId);

  const schema = {
    type: 'object',
    properties: {
      questions: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            prompt: { type: 'string' },
            code: { type: 'string' },
            choices: {
              type: 'array',
              items: { type: 'string' },
            },
            correctIndex: { type: 'integer' },
            explanation: { type: 'string' },
            hint: { type: 'string' },
            chapterTitle: { type: 'string' },
          },
          required: ['prompt', 'choices', 'correctIndex', 'explanation', 'hint'],
        },
      },
    },
    required: ['questions'],
  };

  const focusLine = params.focus?.trim()
    ? `Consigne pédagogique prioritaire de l'instructeur : ${params.focus.trim()}`
    : '';

  const userPrompt = [
    `Génère exactement ${safeCount} question(s) QCM de qualité pédagogique en français pour vérifier la compréhension réelle de ce cours.`,
    focusLine,
    '',
    contextText,
  ]
    .filter(Boolean)
    .join('\n');

  const systemInstruction = [
    'Tu es un concepteur pédagogique senior pour Learnity (plateforme tech francophone au Sénégal).',
    'Règles strictes :',
    '1. Chaque question doit être directement ancrée dans les notions, exemples de code et leçons fournis dans le contexte du cours (pas de hors-sujet).',
    '2. Fournis exactement 4 choix de réponse courts et plausibles par question, avec une seule bonne réponse (correctIndex de 0 à 3).',
    '3. Le champ hint doit guider la réflexion en 1 phrase sans jamais nommer la lettre ni copier mot pour mot la bonne réponse.',
    '4. Le champ explanation doit expliquer clairement en 1 à 2 phrases pourquoi la bonne réponse est juste.',
    '5. Laisse code vide ("") si la question ne nécessite pas d’extrait de code.',
    'Réponds STRICTEMENT en JSON valide selon le schéma requis.',
  ].join('\n');

  const rawText = await callAiWithFailover({
    systemInstruction,
    userPrompt,
    jsonSchema: schema,
    maxOutputTokens: params.maxOutputTokens,
    onUsage: params.onUsage,
  });

  if (!rawText) {
    throw new Error("Réponse vide reçue lors de la génération du quiz.");
  }

  let parsed: any;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error("Format JSON invalide reçu de l'IA.");
  }

  const rawQuestions = Array.isArray(parsed.questions) ? parsed.questions : [];
  if (rawQuestions.length === 0) {
    throw new Error("Aucune question exploitable n'a été générée.");
  }

  const labels = ['A', 'B', 'C', 'D'];
  const stamp = Date.now();
  const normalizedQuestions: QuizQuestion[] = rawQuestions
    .slice(0, safeCount)
    .map((item: any, qIdx: number) => {
      const cleanOptions = (Array.isArray(item.choices) ? item.choices : [])
        .map((c: any) => String(c).trim())
        .filter(Boolean)
        .slice(0, 4);
      while (cleanOptions.length < 2) {
        cleanOptions.push(cleanOptions.length === 0 ? 'Option A' : 'Option B');
      }
      const choices = cleanOptions.map((text: string, idx: number) => ({
        id: labels[idx].toLowerCase(),
        label: labels[idx],
        text,
      }));
      const safeIndex =
        Number.isInteger(item.correctIndex) &&
        item.correctIndex >= 0 &&
        item.correctIndex < choices.length
          ? item.correctIndex
          : 0;

      return {
        id: `q_ai_${stamp}_${qIdx}`,
        prompt: String(item.prompt ?? '').trim() || 'Question générée',
        code: item.code && String(item.code).trim() ? String(item.code).trim() : undefined,
        type: 'single',
        choices,
        correctChoiceIds: [choices[safeIndex].id],
        explanation:
          String(item.explanation ?? '').trim() ||
          'Bonne réponse liée aux notions clés du chapitre.',
        hint: String(item.hint ?? '').trim() || undefined,
        chapterTitle:
          targetChapter?.title ??
          (item.chapterTitle && String(item.chapterTitle).trim()) ??
          params.course.chapters[0]?.title,
      };
    });

  return {
    questions: normalizedQuestions,
    chapterTitle: targetChapter?.title ?? (params.chapterId ? undefined : 'Tous les chapitres'),
  };
}

export async function generateQuizHintWithAi(params: {
  course: Course;
  chapterId?: string;
  question: QuizQuestion;
  maxOutputTokens?: number;
  onUsage?: (usage: AiUsageReport) => void;
}): Promise<string> {
  const { contextText } = buildCourseQuizContext(params.course, params.chapterId);

  const choicesText = params.question.choices
    .map((c) => `${c.label}. ${c.text}`)
    .join('\n');

  const userPrompt = [
    `Question posée à l'apprenant : ${params.question.prompt}`,
    params.question.code ? `Code associé :\n${params.question.code}` : '',
    `Options proposées :\n${choicesText}`,
    params.question.hint ? `Indice auteur disponible : ${params.question.hint}` : '',
    '',
    'Contexte du cours :',
    contextText.slice(0, 3500),
  ]
    .filter(Boolean)
    .join('\n');

  const systemInstruction = [
    'Tu es le tuteur pédagogique Learnity. Donne un indice bref (1 à 2 phrases en français) qui aide l’apprenant à retrouver la notion dans son cours.',
    'INTERDICTION ABSOLUE : Ne révèle JAMAIS la lettre (A, B, C ou D), ni le texte exact de la bonne réponse, ni ne dis "la réponse est...".',
    'Rappelle simplement le principe clé ou la leçon du chapitre concerné.',
  ].join('\n');

  const hint = await callAiWithFailover({
    systemInstruction,
    userPrompt,
    maxOutputTokens: params.maxOutputTokens,
    onUsage: params.onUsage,
  });
  if (!hint) {
    throw new Error("Impossible d'obtenir un indice pour le moment.");
  }
  return hint;
}

export async function generateQuizCorrectionWithAi(params: {
  course: Course;
  chapterId?: string;
  question: QuizQuestion;
  selectedChoiceIds: string[];
  isCorrect: boolean;
  maxOutputTokens?: number;
  onUsage?: (usage: AiUsageReport) => void;
}): Promise<{ explanation: string; lessonToReview?: { title: string; href: string } }> {
  const { targetChapter, contextText } = buildCourseQuizContext(params.course, params.chapterId);

  const selectedTexts = params.question.choices
    .filter((c) => params.selectedChoiceIds.includes(c.id))
    .map((c) => `${c.label}. ${c.text}`)
    .join(', ');
  const correctTexts = params.question.choices
    .filter((c) => params.question.correctChoiceIds.includes(c.id))
    .map((c) => `${c.label}. ${c.text}`)
    .join(', ');

  const normalizedChapter = (params.question.chapterTitle ?? '').trim().toLowerCase();
  const matchedChapter =
    targetChapter ??
    params.course.chapters.find(
      (ch) =>
        normalizedChapter &&
        (ch.title.toLowerCase() === normalizedChapter ||
          ch.title.toLowerCase().includes(normalizedChapter) ||
          normalizedChapter.includes(ch.title.toLowerCase()))
    ) ??
    params.course.chapters[0];
  const candidateLesson =
    matchedChapter?.lessons.find((l) => l.type !== 'Quiz') ?? matchedChapter?.lessons[0];

  const userPrompt = [
    `Question : ${params.question.prompt}`,
    params.question.code ? `Code :\n${params.question.code}` : '',
    `Réponse choisie par l'apprenant : ${selectedTexts || 'Aucune'}`,
    `Bonne réponse : ${correctTexts}`,
    `Statut : ${params.isCorrect ? 'Réponse correcte' : 'Réponse incorrecte'}`,
    `Explication de base : ${params.question.explanation}`,
    candidateLesson ? `Leçon liée à revoir : "${candidateLesson.title}"` : '',
    '',
    'Contexte du cours :',
    contextText.slice(0, 3500),
  ]
    .filter(Boolean)
    .join('\n');

  const systemInstruction = [
    'Tu es un mentor bienveillant sur Learnity. Réponds en 2 à 3 phrases claires en français.',
    'Si l’apprenant s’est trompé, explique brièvement pourquoi son choix prête à confusion et clarifie le concept réel enseigné dans ce cours.',
    'Si l’apprenant a juste, confirme son raisonnement et ajoute un réflexe pratique issu du cours.',
  ].join('\n');

  const explanation = await callAiWithFailover({
    systemInstruction,
    userPrompt,
    maxOutputTokens: params.maxOutputTokens,
    onUsage: params.onUsage,
  });
  if (!explanation) {
    throw new Error("Impossible de générer la correction personnalisée.");
  }

  return {
    explanation,
    lessonToReview:
      !params.isCorrect && candidateLesson
        ? {
            title: candidateLesson.title,
            href: `/cours/${params.course.slug}/lecons/${candidateLesson.id}`,
          }
        : undefined,
  };
}

export async function generateExerciseHintWithAi(params: {
  course: Course;
  chapterId?: string;
  chapterTitle: string;
  lesson: Lesson;
  action: 'hint' | 'explain';
  learnerAttempt?: string;
  maxOutputTokens?: number;
  onUsage?: (usage: AiUsageReport) => void;
}): Promise<string> {
  const exercise = params.lesson.exercise;
  if (!exercise) {
    throw new Error('Aucun exercice sur cette leçon.');
  }

  const systemInstruction =
    params.action === 'hint'
      ? [
          'Tu es un tuteur Learnity. Donne un indice court (1 à 2 phrases en français) pour aider l’apprenant à réussir l’exercice.',
          'INTERDICTION : Ne donne jamais le code complet de la solution.',
        ].join('\n')
      : [
          'Tu es un tuteur Learnity. Explique clairement en 2 à 3 phrases en français la logique de la solution ou comment corriger l’essai de l’apprenant par rapport au concept de la leçon.',
        ].join('\n');

  const userPrompt = [
    `Formation : ${params.course.title} · Chapitre : ${params.chapterTitle} · Leçon : ${params.lesson.title}`,
    `Résumé de la leçon : ${params.lesson.summary}`,
    params.lesson.keyTakeaway ? `À retenir : ${params.lesson.keyTakeaway}` : '',
    params.lesson.codeSnippet ? `Exemple vu en cours :\n${params.lesson.codeSnippet}` : '',
    `Consigne de l'exercice : ${exercise.prompt}`,
    exercise.hint ? `Indice de base : ${exercise.hint}` : '',
    params.action === 'explain' ? `Solution de référence :\n${exercise.solutionCode}` : '',
    params.learnerAttempt?.trim() ? `Essai de l'apprenant :\n${params.learnerAttempt.trim()}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const text = await callAiWithFailover({
    systemInstruction,
    userPrompt,
    maxOutputTokens: params.maxOutputTokens,
    onUsage: params.onUsage,
  });
  if (!text) {
    throw new Error("Réponse IA indisponible pour cet exercice.");
  }
  return text;
}
