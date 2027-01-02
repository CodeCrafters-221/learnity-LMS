import { NextRequest, NextResponse } from 'next/server';
import { estimateTokens } from '@/lib/core/ai-quota';
import { BLOG_CATEGORIES } from '@/lib/core/blog-ai-stream';
import { isStaffRole } from '@/lib/core/rbac';
import type { Course } from '@/lib/core/types';
import {
  callAiWithFailover,
  streamAiWithFailover,
  type AiUsageReport,
} from '@/lib/server/ai-gateway';
import { acquireAiQuotaLease, type ActiveAiQuotaLease } from '@/lib/server/ai-quota-guard';
import { hydrateStoreCoursesFromConvex } from '@/lib/server/course-catalog-sync';
import { buildCourseQuizContext, GeminiConfigError } from '@/lib/server/gemini-quiz';
import { verifySameOriginRequest } from '@/lib/server/security';
import { getSessionUser } from '@/lib/server/session';
import { loadStoreAsync, saveStoreAsync } from '@/lib/server/store';

type Mode = 'generate_article' | 'section_assist' | 'autocomplete' | 'generate_metadata';
type SectionAction = 'continue' | 'expand' | 'rewrite' | 'add_code' | 'add_callout' | 'custom';

interface SectionPayload {
  heading?: string;
  body?: string;
  codeLanguage?: string;
  code?: string;
  calloutTitle?: string;
  calloutBody?: string;
}

const LEARNITY_VOICE = [
  'Tu es le rédacteur en chef du blog Learnity, une plateforme africaine francophone (Sénégal, UNCHK) qui forme aux métiers du développement web et mobile.',
  'Style : français clair, chaleureux et concret ; tutoiement ; phrases courtes ; exemples ancrés dans le quotidien (FCFA, Wave, Orange Money, Dakar) quand c’est pertinent.',
  'Pédagogie : une idée par paragraphe, du concret avant l’abstrait, pas de jargon non expliqué, jamais de remplissage.',
].join('\n');

const TONE_LABELS: Record<string, string> = {
  pedagogique: 'pédagogique et progressif (tutoriel pour débutants)',
  pratique: 'pratique et orienté projet (pas-à-pas avec code)',
  carriere: 'inspirant et orienté carrière (conseils, retours d’expérience)',
};

function clampText(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function sseResponse(
  generator: AsyncGenerator<string>,
  signal: AbortSignal,
  lease: ActiveAiQuotaLease,
  fallbackInputTokens: number,
  getCapturedUsage: () => AiUsageReport | null,
  onPersistStore?: () => Promise<void>
): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const send = (payload: Record<string, unknown>) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
        } catch {
          closed = true;
        }
      };

      let fullText = '';
      let hadError = false;
      try {
        for await (const delta of generator) {
          if (signal.aborted) break;
          fullText += delta;
          send({ type: 'delta', text: delta });
        }
        send({ type: 'done' });
      } catch (err) {
        hadError = true;
        if (!signal.aborted) {
          const message =
            err instanceof Error ? err.message : 'Erreur inattendue du moteur IA.';
          send({ type: 'error', message });
        }
      } finally {
        if (fullText.trim()) {
          await lease
            .reconcile({
              usage: getCapturedUsage(),
              fallbackInputTokens,
              fallbackOutputTokens: estimateTokens(fullText),
              status: signal.aborted ? 'aborted' : hadError ? 'error' : 'ok',
            })
            .catch(() => undefined);
          if (onPersistStore) {
            await onPersistStore().catch(() => undefined);
          }
        } else {
          await lease.release().catch(() => undefined);
        }
        if (!closed) {
          closed = true;
          try {
            controller.close();
          } catch {
            // flux déjà fermé par le client
          }
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
      ...lease.rateLimitHeaders,
    },
  });
}

function buildArticlePrompt(params: {
  sourceType: string;
  prompt: string;
  sectionCount: number;
  includeCode: boolean;
  tone: string;
  courseContext?: string;
}): { system: string; user: string } {
  const system = [
    LEARNITY_VOICE,
    '',
    'Tu rédiges un article de blog complet, prêt à publier, en respectant STRICTEMENT le format balisé ci-dessous.',
    'Chaque marqueur commence en début de ligne. N’utilise JAMAIS de Markdown (pas de #, pas de **, pas de ```).',
    '',
    'FORMAT :',
    '@@TITLE: <titre accrocheur, 50 à 70 caractères>',
    `@@CATEGORY: <une valeur parmi : ${BLOG_CATEGORIES.join(', ')}>`,
    '@@ICON: <1 à 3 caractères évocateurs, ex. </>, JS, ⚛, {}>',
    '@@EXCERPT: <résumé de 1 à 2 phrases, 140 à 200 caractères>',
    '@@TAGS: <3 à 5 tags séparés par des virgules>',
    '@@SEO_TITLE: <titre SEO, 60 caractères max>',
    '@@SEO_DESC: <meta description engageante, 150 caractères max>',
    '@@SEO_KEYWORDS: <4 à 6 mots-clés séparés par des virgules>',
    'Puis, pour chaque section :',
    '@@SECTION: <titre de section numéroté, ex. 1. Comprendre le problème>',
    '@@BODY:',
    '<2 à 3 paragraphes séparés par une ligne vide>',
    params.includeCode
      ? '@@CODE: <langage, ex. js, tsx, html, css>\n<extrait de code court et exécutable>\n@@END_CODE   (dans 1 à 3 sections pertinentes uniquement)'
      : 'N’inclus AUCUN bloc de code.',
    '@@CALLOUT: <titre court en majuscules, ex. MÉTHODE LEARNITY>\n<conseil clé à retenir en 1 à 2 phrases>\n@@END_CALLOUT   (dans 1 ou 2 sections maximum)',
  ].join('\n');

  const sourceLabel =
    params.sourceType === 'course'
      ? 'Article ancré dans une formation Learnity existante (à promouvoir subtilement en conclusion).'
      : params.sourceType === 'notes'
        ? 'Transforme les notes brutes ci-dessous en article structuré, sans inventer de faits contradictoires.'
        : 'Article à partir d’un sujet libre.';

  const user = [
    sourceLabel,
    `Ton : ${TONE_LABELS[params.tone] ?? TONE_LABELS.pedagogique}.`,
    `Nombre de sections : exactement ${params.sectionCount}.`,
    params.prompt ? `\nSujet / consigne / notes :\n${params.prompt}` : '',
    params.courseContext ? `\nContexte pédagogique réel :\n${params.courseContext}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  return { system, user };
}

function buildSectionPrompt(params: {
  action: SectionAction;
  customInstruction: string;
  articleTitle: string;
  category: string;
  section: SectionPayload;
  previousSectionsSummary: string;
}): { system: string; user: string } {
  const { section } = params;
  const context = [
    `Article : « ${params.articleTitle || 'Sans titre'} » (catégorie ${params.category || 'Tutoriels'}).`,
    params.previousSectionsSummary ? `Sections précédentes (résumé) :\n${params.previousSectionsSummary}` : '',
    `Section ciblée : « ${section.heading || 'Sans titre'} »`,
    section.body ? `Texte actuel de la section :\n${section.body}` : 'La section est encore vide.',
  ]
    .filter(Boolean)
    .join('\n\n');

  const plainRule =
    'Réponds UNIQUEMENT avec le texte demandé, sans préambule, sans guillemets, sans Markdown (pas de #, **, ```). Paragraphes séparés par une ligne vide.';

  const instructions: Record<SectionAction, string> = {
    continue: `Écris la suite naturelle de cette section (1 à 2 paragraphes) en reprenant exactement là où le texte s’arrête. Ne répète pas le texte existant. ${plainRule}`,
    expand: `Réécris cette section en l’approfondissant : ajoute une explication plus précise, un exemple concret et une transition. 3 paragraphes maximum. ${plainRule}`,
    rewrite: `Réécris cette section pour qu’elle soit plus claire, plus fluide et fidèle au ton Learnity, en gardant les mêmes idées et une longueur similaire. ${plainRule}`,
    custom: `Réécris cette section en appliquant la consigne suivante : « ${params.customInstruction} ». ${plainRule}`,
    add_code:
      'Propose un extrait de code court, exécutable et commenté en français qui illustre cette section. Format STRICT : première ligne « @@LANG: <langage> », puis le code brut sans balises ```. Rien d’autre.',
    add_callout:
      'Rédige un encadré pédagogique (astuce, piège à éviter ou méthode) qui résume l’essentiel de cette section. Format STRICT : première ligne « @@TITLE: <titre court en majuscules> », puis 1 à 2 phrases. Rien d’autre.',
  };

  return {
    system: `${LEARNITY_VOICE}\n\nTu es l’assistant d’écriture en temps réel du Studio Blog Learnity.`,
    user: `${context}\n\nTâche : ${instructions[params.action]}`,
  };
}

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
  const actor = await getSessionUser(store);
  if (!actor || !isStaffRole(actor.role)) {
    return NextResponse.json(
      { error: 'Accès réservé à l’équipe éditoriale.' },
      { status: actor ? 403 : 401 }
    );
  }

  const mode = body.mode as Mode;
  const signal = req.signal;

  // ── Autocomplétion ghost-text : protégée par rate-limit distribué + budget tokens ──
  if (mode === 'autocomplete') {
    const textBeforeCursor = clampText(body.textBeforeCursor, 4000).slice(-600);
    if (textBeforeCursor.length < 20) {
      return NextResponse.json({ error: 'Texte trop court.' }, { status: 400 });
    }
    const quotaAcquire = await acquireAiQuotaLease({
      store,
      user: actor,
      feature: 'admin_autocomplete',
      promptChars: textBeforeCursor.length,
      estimatedInputTokens: estimateTokens(textBeforeCursor) + 80,
      maxOutputTokensOverride: 60,
    });
    if (!quotaAcquire.ok) return quotaAcquire.response;
    const lease = quotaAcquire.lease;

    let capturedUsage: AiUsageReport | null = null;
    const userPrompt = [
      `Article : ${clampText(body.articleTitle, 200) || 'Sans titre'}`,
      body.sectionHeading ? `Section : ${clampText(body.sectionHeading, 200)}` : '',
      `Texte (continue exactement après le dernier caractère) :\n${textBeforeCursor}`,
    ]
      .filter(Boolean)
      .join('\n');
    const generator = streamAiWithFailover({
      systemInstruction: [
        'Tu es un moteur d’autocomplétion pour un rédacteur francophone du blog tech Learnity.',
        'Tu renvoies UNIQUEMENT la suite immédiate du texte (fin de phrase ou prochaine idée courte, 25 mots maximum).',
        'Ne répète jamais la fin du texte fourni. Aucun préambule, aucun guillemet, aucun Markdown, pas de retour à la ligne.',
      ].join('\n'),
      userPrompt,
      temperature: 0.3,
      maxOutputTokens: Math.min(60, lease.maxOutputTokens),
      abortSignal: signal,
      onUsage: (u) => {
        capturedUsage = u;
      },
    });
    return sseResponse(
      generator,
      signal,
      lease,
      estimateTokens(userPrompt) + 80,
      () => capturedUsage
    );
  }

  try {
    if (mode === 'generate_article') {
      const sourceType = ['topic', 'course', 'notes'].includes(String(body.sourceType))
        ? String(body.sourceType)
        : 'topic';
      const prompt = clampText(body.prompt, 6000);
      const sectionCount = Math.min(6, Math.max(2, Math.round(Number(body.sectionCount) || 4)));
      const includeCode = body.includeCode !== false;
      const tone = clampText(body.tone, 30) || 'pedagogique';

      let courseContext: string | undefined;
      if (sourceType === 'course') {
        const courseId = clampText(body.courseId, 200);
        await hydrateStoreCoursesFromConvex(store, { isStaff: true });
        const course: Course | undefined = [...store.courses, ...store.renforcementCourses].find(
          (c) => c.id === courseId || c.slug === courseId
        );
        if (!course) {
          return NextResponse.json({ error: 'Formation introuvable.' }, { status: 404 });
        }
        const rawChapterId = clampText(body.chapterId, 200);
        const chapterId = rawChapterId && rawChapterId !== '__all__' ? rawChapterId : undefined;
        courseContext = buildCourseQuizContext(course, chapterId).contextText.slice(0, 6000);
      } else if (!prompt) {
        return NextResponse.json(
          { error: 'Indique un sujet ou colle tes notes pour lancer la rédaction.' },
          { status: 400 }
        );
      }

      const { system, user } = buildArticlePrompt({
        sourceType,
        prompt,
        sectionCount,
        includeCode,
        tone,
        courseContext,
      });
      const quotaAcquire = await acquireAiQuotaLease({
        store,
        user: actor,
        feature: 'admin_blog',
        promptChars: prompt.length,
        estimatedInputTokens: estimateTokens(system + user),
      });
      if (!quotaAcquire.ok) return quotaAcquire.response;
      const lease = quotaAcquire.lease;

      let capturedUsage: AiUsageReport | null = null;
      const generator = streamAiWithFailover({
        systemInstruction: system,
        userPrompt: user,
        temperature: 0.7,
        maxOutputTokens: lease.maxOutputTokens,
        abortSignal: signal,
        onUsage: (u) => {
          capturedUsage = u;
        },
      });
      return sseResponse(
        generator,
        signal,
        lease,
        estimateTokens(system + user),
        () => capturedUsage,
        () => saveStoreAsync(store)
      );
    }

    if (mode === 'section_assist') {
      const allowed: SectionAction[] = ['continue', 'expand', 'rewrite', 'add_code', 'add_callout', 'custom'];
      const action = allowed.includes(body.action as SectionAction)
        ? (body.action as SectionAction)
        : 'continue';
      const customInstruction = clampText(body.customInstruction, 500);
      if (action === 'custom' && !customInstruction) {
        return NextResponse.json({ error: 'Consigne IA manquante.' }, { status: 400 });
      }
      const rawSection = (body.section ?? {}) as SectionPayload;
      const section: SectionPayload = {
        heading: clampText(rawSection.heading, 300),
        body: clampText(rawSection.body, 6000),
      };
      const { system, user } = buildSectionPrompt({
        action,
        customInstruction,
        articleTitle: clampText(body.articleTitle, 300),
        category: clampText(body.category, 60),
        section,
        previousSectionsSummary: clampText(body.previousSectionsSummary, 2000),
      });
      const quotaAcquire = await acquireAiQuotaLease({
        store,
        user: actor,
        feature: 'admin_blog',
        promptChars: (section.body ?? '').length + customInstruction.length,
        estimatedInputTokens: estimateTokens(system + user),
      });
      if (!quotaAcquire.ok) return quotaAcquire.response;
      const lease = quotaAcquire.lease;

      let capturedUsage: AiUsageReport | null = null;
      const generator = streamAiWithFailover({
        systemInstruction: system,
        userPrompt: user,
        temperature: action === 'add_code' ? 0.4 : 0.7,
        maxOutputTokens: lease.maxOutputTokens,
        abortSignal: signal,
        onUsage: (u) => {
          capturedUsage = u;
        },
      });
      return sseResponse(
        generator,
        signal,
        lease,
        estimateTokens(system + user),
        () => capturedUsage,
        () => saveStoreAsync(store)
      );
    }

    if (mode === 'generate_metadata') {
      const title = clampText(body.title, 300);
      const sections = Array.isArray(body.sections) ? (body.sections as SectionPayload[]) : [];
      const articleText = sections
        .map((s) => `${s.heading ? `## ${s.heading}\n` : ''}${s.body ?? ''}`)
        .join('\n\n')
        .slice(0, 8000);
      if (!title && articleText.trim().length < 80) {
        return NextResponse.json(
          { error: 'Rédige au moins un titre ou une section avant de générer les métadonnées.' },
          { status: 400 }
        );
      }

      await hydrateStoreCoursesFromConvex(store, { isStaff: true });
      const courses = store.courses
        .filter((c) => c.status === 'Publié')
        .map((c) => ({ slug: c.slug, title: c.title }));

      const userPrompt = [
        `Titre : ${title || '(à proposer)'}`,
        `Catégorie actuelle : ${clampText(body.category, 60) || 'Tutoriels'}`,
        `Formations Learnity disponibles (slug — titre) :\n${courses.map((c) => `${c.slug} — ${c.title}`).join('\n') || '(aucune)'}`,
        `Article :\n${articleText}`,
      ].join('\n\n');

      const quotaAcquire = await acquireAiQuotaLease({
        store,
        user: actor,
        feature: 'admin_blog',
        promptChars: Math.min(articleText.length, 8000),
        estimatedInputTokens: estimateTokens(userPrompt) + 150,
        maxOutputTokensOverride: 800,
      });
      if (!quotaAcquire.ok) return quotaAcquire.response;
      const lease = quotaAcquire.lease;

      let raw: string;
      let capturedUsage: AiUsageReport | null = null;
      try {
        raw = await callAiWithFailover({
          systemInstruction: [
            LEARNITY_VOICE,
            'Génère les métadonnées éditoriales et SEO de cet article en JSON.',
            `category doit être une valeur parmi : ${BLOG_CATEGORIES.join(', ')}.`,
            'suggestedCourseSlug doit être un slug EXACT de la liste fournie, ou une chaîne vide si aucune formation ne correspond.',
            'excerpt : 140 à 200 caractères. metaTitle : 60 caractères max. metaDescription : 155 caractères max. 3 à 5 tags, 4 à 6 mots-clés.',
          ].join('\n'),
          userPrompt,
          temperature: 0.4,
          maxOutputTokens: lease.maxOutputTokens,
          onUsage: (u) => {
            capturedUsage = u;
          },
          jsonSchema: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              category: { type: 'string' },
              excerpt: { type: 'string' },
              tags: { type: 'array', items: { type: 'string' } },
              iconText: { type: 'string' },
              suggestedCourseSlug: { type: 'string' },
              metaTitle: { type: 'string' },
              metaDescription: { type: 'string' },
              keywords: { type: 'array', items: { type: 'string' } },
            },
            required: ['excerpt', 'tags', 'metaTitle', 'metaDescription', 'keywords'],
          },
        });
      } catch (err) {
        await lease.release();
        throw err;
      }

      const parsed = JSON.parse(raw || '{}') as {
        title?: string;
        category?: string;
        excerpt?: string;
        tags?: string[];
        iconText?: string;
        suggestedCourseSlug?: string;
        metaTitle?: string;
        metaDescription?: string;
        keywords?: string[];
      };
      const validSlugs = new Set(courses.map((c) => c.slug));
      await lease.reconcile({
        usage: capturedUsage,
        fallbackInputTokens: estimateTokens(userPrompt) + 150,
        fallbackOutputTokens: estimateTokens(raw),
        status: 'ok',
      });
      await saveStoreAsync(store);

      return NextResponse.json(
        {
          title: parsed.title?.trim() ?? '',
          category: (BLOG_CATEGORIES as readonly string[]).includes(parsed.category ?? '')
            ? parsed.category
            : undefined,
          excerpt: parsed.excerpt?.trim() ?? '',
          tags: (parsed.tags ?? []).map((t) => t.trim()).filter(Boolean).slice(0, 6),
          iconText: parsed.iconText?.trim().slice(0, 8) ?? '',
          suggestedCourseSlug:
            parsed.suggestedCourseSlug && validSlugs.has(parsed.suggestedCourseSlug)
              ? parsed.suggestedCourseSlug
              : '',
          seo: {
            metaTitle: parsed.metaTitle?.trim().slice(0, 70) ?? '',
            metaDescription: parsed.metaDescription?.trim().slice(0, 170) ?? '',
            keywords: (parsed.keywords ?? []).map((k) => k.trim()).filter(Boolean).slice(0, 8),
          },
        },
        { headers: lease.rateLimitHeaders }
      );
    }

    return NextResponse.json({ error: 'Mode IA inconnu.' }, { status: 400 });
  } catch (err) {
    if (err instanceof GeminiConfigError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    const message = err instanceof Error ? err.message : 'Erreur du moteur IA.';
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
