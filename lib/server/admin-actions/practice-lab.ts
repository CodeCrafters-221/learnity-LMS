import { NextResponse } from 'next/server';
import { slugifyCourseTitle } from '@/lib/core/admin';
import type {
  AutomatedTestCase,
  CodeLanguage,
  CodingChallenge,
  CodingExercise,
  GuidedProject,
  LabDifficulty,
  ScrimCheckpoint,
  WorkspaceFiles,
  WorkspaceTabKey,
} from '@/lib/core/lab-types';
import {
  syncDeleteCodingChallengeToConvex,
  syncDeleteCodingExerciseToConvex,
  syncDeleteGuidedProjectToConvex,
} from '@/lib/server/convex-sync';
import { invalidateLabCatalogCache } from '@/lib/server/lab-catalog-sync';
import { serializeClientState } from '@/lib/server/session';
import { saveStoreAsync } from '@/lib/server/store';
import type { AdminActionContext } from './billing-users';

const sanitizeFiles = (raw: unknown): WorkspaceFiles => {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    html: typeof obj.html === 'string' ? obj.html.slice(0, 48_000) : '',
    css: typeof obj.css === 'string' ? obj.css.slice(0, 48_000) : '',
    js: typeof obj.js === 'string' ? obj.js.slice(0, 48_000) : '',
    ts: typeof obj.ts === 'string' ? obj.ts.slice(0, 48_000) : '',
  };
};

const sanitizeLines = (raw: unknown): string[] => {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => String(item ?? '').trim())
    .filter(Boolean)
    .slice(0, 30);
};

const sanitizeTests = (raw: unknown): AutomatedTestCase[] => {
  if (!Array.isArray(raw)) return [];
  const allowedKinds = new Set(['js_eval', 'html_contains', 'css_contains', 'console_includes']);
  return raw
    .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === 'object'))
    .map((t, idx) => {
      const rawKind = String(t.kind ?? 'js_eval');
      const kind = (allowedKinds.has(rawKind) ? rawKind : 'js_eval') as AutomatedTestCase['kind'];
      return {
        id: String(t.id ?? `t_${idx + 1}`).trim() || `t_${idx + 1}`,
        label: String(t.label ?? `Test ${idx + 1}`).trim() || `Test ${idx + 1}`,
        kind,
        assertionCode:
          typeof t.assertionCode === 'string' && t.assertionCode.trim()
            ? t.assertionCode.trim()
            : undefined,
        expectedPattern:
          typeof t.expectedPattern === 'string' && t.expectedPattern.trim()
            ? t.expectedPattern.trim()
            : undefined,
        regexPattern:
          typeof t.regexPattern === 'string' && t.regexPattern.trim()
            ? t.regexPattern.trim()
            : undefined,
        hint: typeof t.hint === 'string' && t.hint.trim() ? t.hint.trim() : undefined,
      };
    })
    .slice(0, 25);
};

const sanitizeDifficulty = (raw: unknown): LabDifficulty => {
  if (raw === 'Intermédiaire' || raw === 'Avancé') return raw;
  return 'Débutant';
};

const sanitizeLanguage = (raw: unknown): CodeLanguage => {
  if (raw === 'html' || raw === 'css' || raw === 'typescript') return raw;
  return 'javascript';
};

const sanitizeScrimSteps = (raw: unknown): ScrimCheckpoint[] | undefined => {
  if (!Array.isArray(raw)) return undefined;
  const allowedKinds = new Set(['start', 'step', 'solution']);
  const allowedFocus = new Set(['html', 'css', 'js', 'ts']);
  const cleaned = raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item, idx): ScrimCheckpoint => {
      const rawKind = String(item.kind ?? 'step');
      const kind = (allowedKinds.has(rawKind) ? rawKind : 'step') as ScrimCheckpoint['kind'];
      const rawFocus = typeof item.focusFile === 'string' ? item.focusFile : '';
      const rawAudioUrl = typeof item.audioUrl === 'string' ? item.audioUrl.trim() : '';
      const safeAudioUrl =
        rawAudioUrl.startsWith('/api/lab/audio/') ||
        rawAudioUrl.startsWith('https://') ||
        rawAudioUrl.startsWith('http://')
          ? rawAudioUrl.slice(0, 500)
          : undefined;
      const durationNum = Number(item.audioDurationSec);
      return {
        id: String(item.id ?? `step_${idx + 1}`).trim() || `step_${idx + 1}`,
        order: Number.isFinite(Number(item.order)) ? Number(item.order) : idx,
        label: String(item.label ?? `Étape ${idx + 1}`).trim().slice(0, 80) || `Étape ${idx + 1}`,
        note: String(item.note ?? '').trim().slice(0, 400),
        kind,
        files: sanitizeFiles(item.files),
        audioUrl: safeAudioUrl,
        audioDurationSec:
          Number.isFinite(durationNum) && durationNum > 0
            ? Math.round(durationNum * 10) / 10
            : undefined,
        focusFile: allowedFocus.has(rawFocus) ? (rawFocus as WorkspaceTabKey) : undefined,
      };
    })
    .slice(0, 20)
    .sort((a, b) => a.order - b.order)
    .map((step, idx) => ({ ...step, order: idx }));
  return cleaned.length > 0 ? cleaned : undefined;
};

/**
 * Handles all admin CRUD actions for Practice Lab exercises, coding challenges, and guided projects.
 */
export async function handleAdminPracticeLabAction(
  ctx: AdminActionContext
): Promise<NextResponse | null> {
  const { action, body, store, actor, logAudit } = ctx;

  if (action === 'upsert_coding_exercise') {
    const title = String(body.title ?? '').trim();
    if (!title) {
      return NextResponse.json({ error: 'Le titre de l’exercice est requis.' }, { status: 400 });
    }
    const rawSlug = String(body.slug ?? '').trim();
    const slug = slugifyCourseTitle(rawSlug || title);
    if (!slug) {
      return NextResponse.json({ error: 'Slug invalide.' }, { status: 400 });
    }
    const rawCategory = String(body.category ?? 'JavaScript');
    const category: CodingExercise['category'] =
      rawCategory === 'HTML/CSS' ||
      rawCategory === 'JavaScript' ||
      rawCategory === 'TypeScript' ||
      rawCategory === 'DOM' ||
      rawCategory === 'React' ||
      rawCategory === 'Next.js'
        ? rawCategory
        : 'JavaScript';

    const courseSlug = String(body.courseSlug ?? '').trim() || undefined;
    const payload: CodingExercise = {
      id: String(body.id ?? '').trim() || `ex_${slug.replace(/-/g, '_')}`,
      slug,
      title,
      description: String(body.description ?? '').trim() || title,
      category,
      primaryLanguage: sanitizeLanguage(body.primaryLanguage),
      difficulty: sanitizeDifficulty(body.difficulty),
      durationMinutes: Math.max(5, Math.min(240, Number(body.durationMinutes ?? 15) || 15)),
      xpReward: Math.max(10, Math.min(500, Number(body.xpReward ?? 40) || 40)),
      courseSlug,
      objectives: sanitizeLines(body.objectives),
      instructions: sanitizeLines(body.instructions),
      validationCriteria: sanitizeLines(body.validationCriteria),
      starterFiles: sanitizeFiles(body.starterFiles),
      tests: sanitizeTests(body.tests),
      solutionFiles: sanitizeFiles(body.solutionFiles),
      solutionExplanation: String(body.solutionExplanation ?? '').trim(),
      sandboxUrl:
        typeof body.sandboxUrl === 'string' && /^https:\/\//i.test(body.sandboxUrl.trim())
          ? body.sandboxUrl.trim().slice(0, 320)
          : undefined,
      scrimSteps: sanitizeScrimSteps(body.scrimSteps),
      isPublished: body.isPublished !== false,
    };

    const existingIdx = store.codingExercises.findIndex(
      (e) => e.slug === slug || (body.originalSlug && e.slug === String(body.originalSlug))
    );
    if (existingIdx >= 0) {
      payload.id = store.codingExercises[existingIdx].id;
      store.codingExercises[existingIdx] = payload;
      logAudit('Modification exercice de code', `${payload.title} (${payload.slug})`);
    } else {
      store.codingExercises.unshift(payload);
      logAudit('Création exercice de code', `${payload.title} (${payload.slug})`);
    }

    invalidateLabCatalogCache();
    await saveStoreAsync(store);
    return NextResponse.json({ exercise: payload, state: serializeClientState(store, actor) });
  }

  if (action === 'delete_coding_exercise') {
    const slug = String(body.slug ?? '').trim();
    if (!slug) {
      return NextResponse.json({ error: 'Slug requis.' }, { status: 400 });
    }
    store.codingExercises = store.codingExercises.filter((e) => e.slug !== slug);
    logAudit('Suppression exercice de code', slug);
    invalidateLabCatalogCache();
    await saveStoreAsync(store);
    void syncDeleteCodingExerciseToConvex(slug);
    return NextResponse.json({ state: serializeClientState(store, actor) });
  }

  if (action === 'upsert_coding_challenge') {
    const title = String(body.title ?? '').trim();
    if (!title) {
      return NextResponse.json({ error: 'Le titre du défi est requis.' }, { status: 400 });
    }
    const rawSlug = String(body.slug ?? '').trim();
    const slug = slugifyCourseTitle(rawSlug || title);
    if (!slug) {
      return NextResponse.json({ error: 'Slug invalide.' }, { status: 400 });
    }
    const primaryLanguage: CodingChallenge['primaryLanguage'] =
      body.primaryLanguage === 'typescript' ? 'typescript' : 'javascript';

    const payload: CodingChallenge = {
      id: String(body.id ?? '').trim() || `ch_${slug.replace(/-/g, '_')}`,
      slug,
      title,
      description: String(body.description ?? '').trim() || title,
      primaryLanguage,
      difficulty: sanitizeDifficulty(body.difficulty),
      estimatedMinutes: Math.max(5, Math.min(240, Number(body.estimatedMinutes ?? 20) || 20)),
      xpReward: Math.max(10, Math.min(500, Number(body.xpReward ?? 60) || 60)),
      tags: sanitizeLines(body.tags),
      objectives: sanitizeLines(body.objectives),
      instructions: sanitizeLines(body.instructions),
      validationCriteria: sanitizeLines(body.validationCriteria),
      starterFiles: sanitizeFiles(body.starterFiles),
      tests: sanitizeTests(body.tests),
      solutionFiles: sanitizeFiles(body.solutionFiles),
      solutionExplanation: String(body.solutionExplanation ?? '').trim(),
      sandboxUrl:
        typeof body.sandboxUrl === 'string' && /^https:\/\//i.test(body.sandboxUrl.trim())
          ? body.sandboxUrl.trim().slice(0, 320)
          : undefined,
      scrimSteps: sanitizeScrimSteps(body.scrimSteps),
      isPublished: body.isPublished !== false,
    };

    const existingIdx = store.codingChallenges.findIndex(
      (c) => c.slug === slug || (body.originalSlug && c.slug === String(body.originalSlug))
    );
    if (existingIdx >= 0) {
      payload.id = store.codingChallenges[existingIdx].id;
      store.codingChallenges[existingIdx] = payload;
      logAudit('Modification défi de code', `${payload.title} (${payload.slug})`);
    } else {
      store.codingChallenges.unshift(payload);
      logAudit('Création défi de code', `${payload.title} (${payload.slug})`);
    }

    invalidateLabCatalogCache();
    await saveStoreAsync(store);
    return NextResponse.json({ challenge: payload, state: serializeClientState(store, actor) });
  }

  if (action === 'delete_coding_challenge') {
    const slug = String(body.slug ?? '').trim();
    if (!slug) {
      return NextResponse.json({ error: 'Slug requis.' }, { status: 400 });
    }
    store.codingChallenges = store.codingChallenges.filter((c) => c.slug !== slug);
    logAudit('Suppression défi de code', slug);
    invalidateLabCatalogCache();
    await saveStoreAsync(store);
    void syncDeleteCodingChallengeToConvex(slug);
    return NextResponse.json({ state: serializeClientState(store, actor) });
  }

  if (action === 'upsert_guided_project') {
    const title = String(body.title ?? '').trim();
    if (!title) {
      return NextResponse.json({ error: 'Le titre du projet est requis.' }, { status: 400 });
    }
    const rawSlug = String(body.slug ?? '').trim();
    const slug = slugifyCourseTitle(rawSlug || title);
    if (!slug) {
      return NextResponse.json({ error: 'Slug invalide.' }, { status: 400 });
    }
    const rawAccent = String(body.accentVariant ?? 'dark');
    const accentVariant: GuidedProject['accentVariant'] =
      rawAccent === 'orange' ||
      rawAccent === 'cream' ||
      rawAccent === 'yellow' ||
      rawAccent === 'peach'
        ? rawAccent
        : 'dark';

    const courseSlug = String(body.courseSlug ?? '').trim() || undefined;
    const payload: GuidedProject = {
      id: String(body.id ?? '').trim() || `proj_${slug.replace(/-/g, '_')}`,
      slug,
      title,
      tagline: String(body.tagline ?? '').trim() || title,
      description: String(body.description ?? '').trim() || title,
      difficulty: sanitizeDifficulty(body.difficulty),
      estimatedHours: String(body.estimatedHours ?? '2h').trim() || '2h',
      xpReward: Math.max(20, Math.min(1000, Number(body.xpReward ?? 150) || 150)),
      courseSlug,
      skills: sanitizeLines(body.skills),
      accentVariant,
      objectives: sanitizeLines(body.objectives),
      instructions: sanitizeLines(body.instructions),
      validationCriteria: sanitizeLines(body.validationCriteria),
      starterFiles: sanitizeFiles(body.starterFiles),
      tests: sanitizeTests(body.tests),
      solutionFiles: sanitizeFiles(body.solutionFiles),
      solutionExplanation: String(body.solutionExplanation ?? '').trim(),
      scrimSteps: sanitizeScrimSteps(body.scrimSteps),
      isPublished: body.isPublished !== false,
    };

    const existingIdx = store.guidedProjects.findIndex(
      (p) => p.slug === slug || (body.originalSlug && p.slug === String(body.originalSlug))
    );
    if (existingIdx >= 0) {
      payload.id = store.guidedProjects[existingIdx].id;
      store.guidedProjects[existingIdx] = payload;
      logAudit('Modification projet guidé', `${payload.title} (${payload.slug})`);
    } else {
      store.guidedProjects.unshift(payload);
      logAudit('Création projet guidé', `${payload.title} (${payload.slug})`);
    }

    invalidateLabCatalogCache();
    await saveStoreAsync(store);
    return NextResponse.json({ project: payload, state: serializeClientState(store, actor) });
  }

  if (action === 'delete_guided_project') {
    const slug = String(body.slug ?? '').trim();
    if (!slug) {
      return NextResponse.json({ error: 'Slug requis.' }, { status: 400 });
    }
    store.guidedProjects = store.guidedProjects.filter((p) => p.slug !== slug);
    logAudit('Suppression projet guidé', slug);
    invalidateLabCatalogCache();
    await saveStoreAsync(store);
    void syncDeleteGuidedProjectToConvex(slug);
    return NextResponse.json({ state: serializeClientState(store, actor) });
  }

  return null;
}
