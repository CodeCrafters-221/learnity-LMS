import { NextRequest, NextResponse } from 'next/server';
import { estimateTokens } from '@/lib/core/ai-quota';
import type { LabItemKind } from '@/lib/core/lab-health';
import {
  normalizeRawLabItem,
  type GeneratedLabCandidate,
  type LabCertificationReport,
  type LabUpsertPayload,
} from '@/lib/core/lab-import';
import type { CodeLanguage, LabDifficulty } from '@/lib/core/lab-types';
import { isStaffRole } from '@/lib/core/rbac';
import { callAiWithFailover, type AiUsageReport } from '@/lib/server/ai-gateway';
import { acquireAiQuotaLease } from '@/lib/server/ai-quota-guard';
import { executeInIsolatedSandbox } from '@/lib/server/code-sandbox';
import { syncAuditLogToConvex } from '@/lib/server/convex-sync';
import { buildCourseQuizContext, GeminiConfigError } from '@/lib/server/gemini-quiz';
import { verifySameOriginRequest } from '@/lib/server/security';
import { getSessionUser } from '@/lib/server/session';
import { loadStoreAsync, saveStoreAsync } from '@/lib/server/store';

function getLanguageForDraft(draft: LabUpsertPayload): CodeLanguage {
  if (draft.kind === 'project') {
    if (draft.data.solutionFiles.ts.trim()) return 'typescript';
    if (draft.data.solutionFiles.js.trim() && !draft.data.solutionFiles.html.trim()) {
      return 'javascript';
    }
    return 'html';
  }
  return draft.data.primaryLanguage;
}

async function certifyDraftInSandbox(
  draft: LabUpsertPayload
): Promise<LabCertificationReport | null> {
  if (!draft.data.tests || draft.data.tests.length === 0) return null;
  const language = getLanguageForDraft(draft);
  const [starterResult, solutionResult] = await Promise.all([
    executeInIsolatedSandbox({
      language,
      files: draft.data.starterFiles,
      tests: draft.data.tests,
    }),
    executeInIsolatedSandbox({
      language,
      files: draft.data.solutionFiles,
      tests: draft.data.tests,
    }),
  ]);
  const redPassed = !starterResult.allPassed;
  const greenPassed = solutionResult.allPassed;
  return {
    certified: redPassed && greenPassed,
    redPassed,
    greenPassed,
    starterResult,
    solutionResult,
  };
}

const LAB_ITEM_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    tagline: { type: 'string' },
    description: { type: 'string' },
    category: { type: 'string' },
    primaryLanguage: { type: 'string' },
    difficulty: { type: 'string' },
    durationMinutes: { type: 'integer' },
    estimatedMinutes: { type: 'integer' },
    estimatedHours: { type: 'string' },
    xpReward: { type: 'integer' },
    tags: { type: 'array', items: { type: 'string' } },
    skills: { type: 'array', items: { type: 'string' } },
    accentVariant: { type: 'string' },
    objectives: { type: 'array', items: { type: 'string' } },
    instructions: { type: 'array', items: { type: 'string' } },
    validationCriteria: { type: 'array', items: { type: 'string' } },
    starterFiles: {
      type: 'object',
      properties: {
        html: { type: 'string' },
        css: { type: 'string' },
        js: { type: 'string' },
        ts: { type: 'string' },
      },
      required: ['html', 'css', 'js', 'ts'],
    },
    solutionFiles: {
      type: 'object',
      properties: {
        html: { type: 'string' },
        css: { type: 'string' },
        js: { type: 'string' },
        ts: { type: 'string' },
      },
      required: ['html', 'css', 'js', 'ts'],
    },
    solutionExplanation: { type: 'string' },
    tests: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          label: { type: 'string' },
          kind: { type: 'string' },
          assertionCode: { type: 'string' },
          expectedPattern: { type: 'string' },
          hint: { type: 'string' },
        },
        required: ['id', 'label', 'kind'],
      },
    },
  },
  required: [
    'title',
    'description',
    'objectives',
    'instructions',
    'starterFiles',
    'solutionFiles',
    'solutionExplanation',
    'tests',
  ],
};

const SYSTEM_RULES = [
  'Tu es un ingénieur pédagogique senior pour Learnity (plateforme francophone d’apprentissage du code).',
  'Tu génères des exercices, défis ou projets pratiques complets, directement exécutables dans un sandbox isolé sans réseau ni DOM (sauf vérifications statiques HTML/CSS).',
  'RÈGLES CRITIQUES POUR LES TESTS AUTOMATISÉS (certification Red/Green) :',
  '1. Le code de départ (starterFiles) DOIT être syntaxiquement valide MAIS ÉCHOUER à au moins un test (ne pas résoudre le problème d’avance).',
  '2. Le code solution (solutionFiles) DOIT RÉUSSIR 100% des tests sans aucune erreur.',
  '3. Types de tests autorisés dans `tests[].kind` :',
  '   - `js_eval` : `assertionCode` est une expression JS booléenne pure évaluée après le code utilisateur (ex: `typeof doubler === "function" && doubler(4) === 8`). N’utilise JAMAIS `document`, `window`, `require`, `fetch` ou `import/export` dans `js_eval`, `starterFiles.js`, `solutionFiles.js`, `starterFiles.ts`, `solutionFiles.ts`. Déclare des fonctions/constantes globales simples.',
  '   - `html_contains` : `expectedPattern` est une sous-chaîne exacte recherchée dans `html` (ex: `<header`, `class="card"`).',
  '   - `css_contains` : `expectedPattern` est une sous-chaîne exacte recherchée dans `css` (ex: `display: flex`, `border-radius`).',
  '   - `console_includes` : `expectedPattern` est une sous-chaîne attendue dans `console.log(...)`.',
  '4. Si `primaryLanguage` est `javascript`, mets le code dans `js` (et laisse `ts` vide). Si `typescript`, mets le code dans `ts` (sans `export`/`import`, et laisse `js` vide). Si `html` ou `css` (ou projet web), remplis `html` et `css` et utilise principalement `html_contains` / `css_contains` (plus `js_eval` si du JS pur est aussi demandé).',
  '5. Fournis 2 à 4 tests clairs avec un `hint` pédagogique court pour chaque test.',
  '6. Rédige tout en français naturel, clair et concret.',
  'Réponds STRICTEMENT en JSON valide selon le schéma demandé.',
].join('\n');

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
      { error: 'Accès réservé à l’équipe pédagogique.' },
      { status: actor ? 403 : 401 }
    );
  }

  const mode = String(body.mode ?? 'generate').trim();
  const rawKind = String(body.kind ?? 'exercise').trim();
  const kind: LabItemKind =
    rawKind === 'challenge' || rawKind === 'project' ? rawKind : 'exercise';

  // Existing slugs to avoid collisions
  const existingSlugs = new Set<string>([
    ...store.codingExercises.map((e) => e.slug),
    ...store.codingChallenges.map((c) => c.slug),
    ...store.guidedProjects.map((p) => p.slug),
  ]);

  const quotaAcquire = await acquireAiQuotaLease({
    store,
    user: actor,
    feature: 'admin_lab',
    promptChars: 600,
    estimatedInputTokens: 900,
  });
  if (!quotaAcquire.ok) {
    return quotaAcquire.response;
  }
  const lease = quotaAcquire.lease;

  try {
    let capturedUsage: AiUsageReport | null = null;
    // ── MODE 1: AUTO-REPAIR A CANDIDATE WHOSE RED/GREEN CERTIFICATION FAILED ──
    if (mode === 'repair') {
      const draftInput = body.draft;
      const certificationInput = body.certification as LabCertificationReport | undefined;
      if (!draftInput || typeof draftInput !== 'object') {
        await lease.release();
        return NextResponse.json({ error: 'Brouillon requis pour la réparation.' }, { status: 400 });
      }

      const diagnosticLines: string[] = [];
      if (certificationInput) {
        if (!certificationInput.redPassed) {
          diagnosticLines.push(
            '- PROBLÈME RED : Le code de départ (starterFiles) passe déjà tous les tests ! Modifie starterFiles pour qu’il soit incomplet (ex: retourne une valeur vide/0 ou un squelette TODO) afin qu’il échoue au moins un test.'
          );
        }
        if (!certificationInput.greenPassed) {
          const failedTests = certificationInput.solutionResult.testResults
            .filter((t) => !t.passed)
            .map((t) => `  * [${t.id}] ${t.label} -> ${t.message}`)
            .join('\n');
          diagnosticLines.push(
            `- PROBLÈME GREEN : La solution échoue aux tests suivants :\n${failedTests || certificationInput.solutionResult.errorMessage || 'Erreur inconnue'}`
          );
        }
      }

      const rawText = await callAiWithFailover({
        systemInstruction: SYSTEM_RULES,
        userPrompt: [
          `Répare cet élément de type "${kind}" pour que la certification Red/Green soit 100% VERTE.`,
          'Diagnostic du sandbox :',
          diagnosticLines.join('\n') || 'Vérifie la cohérence entre starterFiles, solutionFiles et tests.',
          '',
          'Élément actuel (JSON) :',
          JSON.stringify(draftInput, null, 2).slice(0, 7000),
          '',
          'Retourne l’objet complet réparé au même format JSON.',
        ].join('\n'),
        jsonSchema: LAB_ITEM_SCHEMA,
        temperature: 0.3,
        maxOutputTokens: lease.maxOutputTokens,
        onUsage: (u) => {
          capturedUsage = u;
        },
      });

      const parsed = JSON.parse(rawText);
      const normalized = normalizeRawLabItem(parsed, kind, {
        forceDraft: true,
      });
      if (!normalized.ok) {
        await lease.reconcile({
          usage: capturedUsage,
          fallbackInputTokens: 600,
          fallbackOutputTokens: estimateTokens(rawText),
          status: 'error',
        });
        return NextResponse.json({ error: normalized.error }, { status: 422 });
      }

      const certification = await certifyDraftInSandbox(normalized.draft);
      await lease.reconcile({
        usage: capturedUsage,
        fallbackInputTokens: 600,
        fallbackOutputTokens: estimateTokens(rawText),
        status: 'ok',
      });
      await saveStoreAsync(store);

      const candidate: GeneratedLabCandidate = {
        tempId: String(body.tempId ?? `ai_${Date.now()}`),
        kind: normalized.draft.kind,
        data: normalized.draft.data,
        certification,
      };
      return NextResponse.json({ candidate }, { headers: lease.rateLimitHeaders });
    }

    // ── MODE 2: COMPLETE EXISTING STUDIO DRAFT (TITLE / INSTRUCTIONS -> CODE + TESTS) ──
    if (mode === 'complete') {
      const title = String(body.title ?? '').trim();
      const description = String(body.description ?? '').trim();
      const instructions = Array.isArray(body.instructions)
        ? body.instructions.map((s) => String(s)).filter(Boolean)
        : [];
      const language = String(body.primaryLanguage ?? 'javascript') as CodeLanguage;
      const difficulty = String(body.difficulty ?? 'Débutant') as LabDifficulty;

      if (!title && !description && instructions.length === 0) {
        await lease.release();
        return NextResponse.json(
          { error: 'Saisis au moins un titre ou une consigne avant de compléter avec l’IA.' },
          { status: 400 }
        );
      }

      const rawText = await callAiWithFailover({
        systemInstruction: SYSTEM_RULES,
        userPrompt: [
          `Complète cet élément de type "${kind}" (langage principal: ${language}, difficulté: ${difficulty}).`,
          title ? `Titre : ${title}` : '',
          description ? `Description : ${description}` : '',
          instructions.length > 0 ? `Consignes existantes :\n- ${instructions.join('\n- ')}` : '',
          '',
          'Génère un objet complet avec starterFiles, solutionFiles, solutionExplanation, objectives, instructions détaillées, validationCriteria et 2 à 4 tests automatisés qui passent la certification Red/Green.',
        ]
          .filter(Boolean)
          .join('\n'),
        jsonSchema: LAB_ITEM_SCHEMA,
        temperature: 0.5,
        maxOutputTokens: lease.maxOutputTokens,
        onUsage: (u) => {
          capturedUsage = u;
        },
      });

      const parsed = JSON.parse(rawText);
      const normalized = normalizeRawLabItem(
        {
          ...parsed,
          title: title || parsed.title,
          primaryLanguage: language,
          difficulty,
        },
        kind,
        { forceDraft: true }
      );
      if (!normalized.ok) {
        await lease.reconcile({
          usage: capturedUsage,
          fallbackInputTokens: 500,
          fallbackOutputTokens: estimateTokens(rawText),
          status: 'error',
        });
        return NextResponse.json({ error: normalized.error }, { status: 422 });
      }

      const certification = await certifyDraftInSandbox(normalized.draft);
      await lease.reconcile({
        usage: capturedUsage,
        fallbackInputTokens: 500,
        fallbackOutputTokens: estimateTokens(rawText),
        status: 'ok',
      });
      await saveStoreAsync(store);

      const candidate: GeneratedLabCandidate = {
        tempId: `ai_complete_${Date.now()}`,
        kind: normalized.draft.kind,
        data: normalized.draft.data,
        certification,
      };
      return NextResponse.json({ candidate }, { headers: lease.rateLimitHeaders });
    }

    // ── MODE 3: GENERATE 1..5 NEW ITEMS (FROM COURSE/CHAPTER AND/OR FREE PROMPT) ──
    const courseId = String(body.courseId ?? '').trim();
    const rawChapterId = String(body.chapterId ?? '').trim();
    const chapterId = rawChapterId && rawChapterId !== '__all__' ? rawChapterId : undefined;
    const prompt = String(body.prompt ?? '').trim().slice(0, 1200);
    const difficulty = String(body.difficulty ?? 'Débutant') as LabDifficulty;
    const primaryLanguage = String(
      body.primaryLanguage ?? (kind === 'project' ? 'html' : 'javascript')
    ) as CodeLanguage;
    const count = Math.min(5, Math.max(1, Number(body.count ?? 1) || 1));

    const allCourses = [...store.courses, ...store.renforcementCourses];
    const course = courseId ? allCourses.find((c) => c.id === courseId) : undefined;

    if (!course && !prompt) {
      await lease.release();
      return NextResponse.json(
        { error: 'Choisis une formation ou saisis un sujet/prompt pour lancer la génération.' },
        { status: 400 }
      );
    }

    const courseContextBlock = course
      ? buildCourseQuizContext(course, chapterId).contextText.slice(0, 4500)
      : '';

    const kindFrench =
      kind === 'challenge'
        ? 'défi(s) de code algorithmique/logique'
        : kind === 'project'
          ? 'projet(s) guidé(s) concret(s)'
          : 'exercice(s) pratique(s) progressif(s)';

    const batchSchema = {
      type: 'object',
      properties: {
        items: {
          type: 'array',
          items: LAB_ITEM_SCHEMA,
        },
      },
      required: ['items'],
    };

    const userPrompt = [
      `Génère exactement ${count} ${kindFrench} pour Learnity.`,
      `Paramètres imposés :`,
      `- Type (kind) : ${kind}`,
      `- Langage principal (primaryLanguage) : ${kind === 'challenge' && primaryLanguage !== 'typescript' ? 'javascript' : primaryLanguage}`,
      `- Difficulté : ${difficulty}`,
      course ? `- Cours associé : ${course.title} (slug: ${course.slug})` : '',
      prompt ? `- Consigne de l’instructeur : ${prompt}` : '',
      count > 1 ? '- Assure une progression pédagogique croissante entre les éléments générés, sans doublons.' : '',
      '',
      courseContextBlock ? `Contenu du cours de référence :\n${courseContextBlock}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const rawText = await callAiWithFailover({
      systemInstruction: SYSTEM_RULES,
      userPrompt,
      jsonSchema: batchSchema,
      temperature: 0.6,
      maxOutputTokens: lease.maxOutputTokens,
      onUsage: (u) => {
        capturedUsage = u;
      },
    });

    let parsed: { items?: unknown[] };
    try {
      parsed = JSON.parse(rawText) as { items?: unknown[] };
    } catch {
      await lease.reconcile({
        usage: capturedUsage,
        fallbackInputTokens: estimateTokens(userPrompt) + 250,
        fallbackOutputTokens: estimateTokens(rawText),
        status: 'error',
      });
      return NextResponse.json(
        { error: 'Format JSON invalide retourné par le modèle IA.' },
        { status: 502 }
      );
    }

    const rawItems = Array.isArray(parsed.items)
      ? parsed.items
      : Array.isArray(parsed)
        ? (parsed as unknown[])
        : [];

    if (rawItems.length === 0) {
      await lease.reconcile({
        usage: capturedUsage,
        fallbackInputTokens: estimateTokens(userPrompt) + 250,
        fallbackOutputTokens: estimateTokens(rawText),
        status: 'error',
      });
      return NextResponse.json(
        { error: 'Aucun élément pratique exploitable n’a été généré.' },
        { status: 502 }
      );
    }

    const candidates: GeneratedLabCandidate[] = [];
    const stamp = Date.now();

    for (let i = 0; i < Math.min(rawItems.length, count); i += 1) {
      const normalized = normalizeRawLabItem(rawItems[i], kind, {
        existingSlugs,
        forceDraft: true,
        defaultCourseSlug: course?.slug,
      });
      if (!normalized.ok) continue;

      const certification = await certifyDraftInSandbox(normalized.draft);
      candidates.push({
        tempId: `ai_${stamp}_${i}`,
        kind: normalized.draft.kind,
        data: normalized.draft.data,
        certification,
      });
    }

    if (candidates.length === 0) {
      await lease.reconcile({
        usage: capturedUsage,
        fallbackInputTokens: estimateTokens(userPrompt) + 250,
        fallbackOutputTokens: estimateTokens(rawText),
        status: 'error',
      });
      return NextResponse.json(
        { error: 'Les éléments générés n’ont pas passé la validation structurelle.' },
        { status: 422 }
      );
    }

    store.auditLogs.unshift({
      id: `audit_${stamp}`,
      actor: actor.name,
      action: 'Génération pratique IA',
      target: `${kind} · ${candidates.length} brouillon(s)`,
      date: "Aujourd'hui",
    });
    await Promise.all([
      lease.reconcile({
        usage: capturedUsage,
        fallbackInputTokens: estimateTokens(userPrompt) + 250,
        fallbackOutputTokens: estimateTokens(rawText),
        status: 'ok',
      }),
      syncAuditLogToConvex({
        actor: actor.name,
        action: 'Génération pratique IA',
        target: `${kind} · ${candidates.length} brouillon(s)`,
      }),
    ]);
    await saveStoreAsync(store);

    return NextResponse.json(
      {
        candidates,
        count: candidates.length,
      },
      { headers: lease.rateLimitHeaders }
    );
  } catch (err) {
    await lease.release();
    if (err instanceof GeminiConfigError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    const message =
      err instanceof Error ? err.message : 'Erreur lors de la génération IA.';
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
