import { NextRequest, NextResponse } from 'next/server';
import type {
  AutomatedTestCase,
  CodeLanguage,
  ExerciseSubmission,
  ProjectSubmission,
  WorkspaceFiles,
} from '@/lib/core/lab-types';
import { awardXpEvent } from '@/lib/core/xp';
import { isStaffRole } from '@/lib/core/rbac';
import { executeInIsolatedSandbox } from '@/lib/server/code-sandbox';
import {
  syncExerciseSubmissionToConvex,
  syncProjectSubmissionToConvex,
} from '@/lib/server/convex-sync';
import { hydrateStoreLabFromConvex } from '@/lib/server/lab-catalog-sync';
import { checkRateLimit, getClientIp } from '@/lib/server/rate-limit';
import { verifySameOriginRequest } from '@/lib/server/security';
import {
  getSessionUser,
  hasActiveSession,
  serializeClientState,
} from '@/lib/server/session';
import { loadStoreAsync, saveStoreAsync } from '@/lib/server/store';

function sanitizeFiles(input: unknown): WorkspaceFiles {
  const obj = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  return {
    html: typeof obj.html === 'string' ? obj.html : '',
    css: typeof obj.css === 'string' ? obj.css : '',
    js: typeof obj.js === 'string' ? obj.js : '',
    ts: typeof obj.ts === 'string' ? obj.ts : '',
  };
}

export async function POST(req: NextRequest) {
  if (!verifySameOriginRequest(req)) {
    return NextResponse.json({ error: 'Origine de requête invalide.' }, { status: 403 });
  }

  let body: {
    language?: CodeLanguage;
    files?: WorkspaceFiles;
    targetType?: 'exercise' | 'challenge' | 'project';
    targetSlug?: string;
    submit?: boolean;
    tests?: AutomatedTestCase[];
  };

  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Requête JSON invalide.' }, { status: 400 });
  }

  const language: CodeLanguage =
    body.language === 'html' ||
    body.language === 'css' ||
    body.language === 'javascript' ||
    body.language === 'typescript'
      ? body.language
      : 'javascript';

  if (!(await hasActiveSession())) {
    return NextResponse.json(
      { error: 'Connecte-toi pour exécuter et évaluer ton code sur le serveur.' },
      { status: 401 }
    );
  }

  const files = sanitizeFiles(body.files);
  const store = await loadStoreAsync();
  const sessionUser = await getSessionUser(store);

  if (!sessionUser) {
    return NextResponse.json(
      { error: 'Connecte-toi pour exécuter et évaluer ton code sur le serveur.' },
      { status: 401 }
    );
  }

  const rl = checkRateLimit(`sandbox:${sessionUser.id}:${getClientIp(req)}`, {
    max: 25,
    windowMs: 60_000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      {
        error: `Trop d’exécutions rapprochées. Réessaie dans ${rl.retryAfterSeconds}s.`,
      },
      {
        status: 429,
        headers: { 'Retry-After': String(rl.retryAfterSeconds) },
      }
    );
  }

  // Staff draft preview mode: allow executing caller-provided tests without persisting submissions or XP
  if (
    Array.isArray(body.tests) &&
    !body.targetSlug &&
    !body.submit &&
    sessionUser &&
    isStaffRole(sessionUser.role)
  ) {
    const allowedKinds = new Set(['js_eval', 'html_contains', 'css_contains', 'console_includes']);
    const draftTests: AutomatedTestCase[] = body.tests
      .filter((t): t is AutomatedTestCase => Boolean(t && typeof t === 'object'))
      .map((t, idx) => ({
        id: String(t.id ?? `t_${idx + 1}`).trim() || `t_${idx + 1}`,
        label: String(t.label ?? `Test ${idx + 1}`).trim() || `Test ${idx + 1}`,
        kind: (allowedKinds.has(String(t.kind)) ? t.kind : 'js_eval') as AutomatedTestCase['kind'],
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
      }))
      .slice(0, 25);

    const execution = await executeInIsolatedSandbox({
      language,
      files,
      tests: draftTests,
    });
    return NextResponse.json({ execution, xpGained: 0 });
  }

  let targetId = 'playground';
  let targetSlug = 'playground';
  let xpReward = 30;
  let serverTests: AutomatedTestCase[] = [];
  let matchedProject: (typeof store.guidedProjects)[number] | undefined;

  if (body.targetType && body.targetSlug) {
    const isStaff = isStaffRole(sessionUser.role);
    await hydrateStoreLabFromConvex(store, { isStaff });

    const findTarget = () => {
      if (body.targetType === 'exercise') {
        return store.codingExercises.find((e) => e.slug === body.targetSlug);
      }
      if (body.targetType === 'challenge') {
        return store.codingChallenges.find((c) => c.slug === body.targetSlug);
      }
      if (body.targetType === 'project') {
        return store.guidedProjects.find((p) => p.slug === body.targetSlug);
      }
      return undefined;
    };

    if (!findTarget()) {
      await hydrateStoreLabFromConvex(store, { isStaff, force: true });
    }
  }

  if (body.targetType === 'exercise' && body.targetSlug) {
    const ex = store.codingExercises.find((e) => e.slug === body.targetSlug);
    if (!ex) {
      return NextResponse.json({ error: 'Exercice introuvable.' }, { status: 404 });
    }
    targetId = ex.id;
    targetSlug = ex.slug;
    xpReward = ex.xpReward;
    serverTests = ex.tests;
  } else if (body.targetType === 'challenge' && body.targetSlug) {
    const ch = store.codingChallenges.find((c) => c.slug === body.targetSlug);
    if (!ch) {
      return NextResponse.json({ error: 'Défi introuvable.' }, { status: 404 });
    }
    targetId = ch.id;
    targetSlug = ch.slug;
    xpReward = ch.xpReward;
    serverTests = ch.tests;
  } else if (body.targetType === 'project' && body.targetSlug) {
    matchedProject = store.guidedProjects.find((p) => p.slug === body.targetSlug);
    if (!matchedProject) {
      return NextResponse.json({ error: 'Projet introuvable.' }, { status: 404 });
    }
    targetId = matchedProject.id;
    targetSlug = matchedProject.slug;
    xpReward = matchedProject.xpReward;
    serverTests = matchedProject.tests;
  }

  // Exécution isolée côté serveur (Worker + VM sans réseau/fs/env)
  const execution = await executeInIsolatedSandbox({
    language,
    files,
    tests: serverTests,
  });

  const user = sessionUser;

  // Sauvegarde automatique du brouillon
  if (body.targetSlug) {
    const userDrafts = store.labDrafts[user.id] ?? [];
    const draftIdx = userDrafts.findIndex((d) => d.targetId === targetId);
    const nextDraft = {
      targetId,
      language,
      files,
      updatedAt: new Date().toISOString(),
    };
    if (draftIdx >= 0) userDrafts[draftIdx] = nextDraft;
    else userDrafts.push(nextDraft);
    store.labDrafts[user.id] = userDrafts;
  }

  let xpGained = 0;

  if (body.submit && (body.targetType === 'exercise' || body.targetType === 'challenge')) {
    let xpAdded = false;
    if (execution.allPassed) {
      const award = awardXpEvent(store.xpEvents, {
        userId: user.id,
        reason: 'exercise_done',
        targetId: `lab_${targetId}`,
        courseId: 'learnity_lab',
        hasPaidEntitlement: true,
        customAmount: xpReward,
      });
      if (award.added && award.event) {
        store.xpEvents.push(award.event);
        xpAdded = true;
        xpGained = award.event.amount;
      }
      if (!store.completedExerciseIds[user.id]) {
        store.completedExerciseIds[user.id] = [];
      }
      if (!store.completedExerciseIds[user.id].includes(targetId)) {
        store.completedExerciseIds[user.id].push(targetId);
      }
    }

    const submission: ExerciseSubmission = {
      id: `sub_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      userId: user.id,
      targetType: body.targetType,
      targetId,
      targetSlug,
      language,
      files,
      passed: execution.allPassed,
      passedTests: execution.passedCount,
      totalTests: execution.totalTests,
      durationMs: execution.durationMs,
      testResults: execution.testResults,
      xpAwarded: xpAdded ? xpGained : 0,
      submittedAt: new Date().toISOString(),
    };

    store.exerciseSubmissions.unshift(submission);
    // Keep bounded submission history per user
    if (store.exerciseSubmissions.length > 500) {
      store.exerciseSubmissions = store.exerciseSubmissions.slice(0, 500);
    }
  } else if (body.submit && body.targetType === 'project' && matchedProject) {
    let xpAdded = false;
    if (execution.allPassed) {
      const award = awardXpEvent(store.xpEvents, {
        userId: user.id,
        reason: 'exercise_done',
        targetId: `proj_${matchedProject.id}`,
        courseId: 'learnity_projects',
        hasPaidEntitlement: true,
        customAmount: matchedProject.xpReward,
      });
      if (award.added && award.event) {
        store.xpEvents.push(award.event);
        xpAdded = true;
        xpGained = award.event.amount;
      }
    }

    const existingSub = store.projectSubmissions.find(
      (p) => p.userId === user.id && p.projectSlug === matchedProject!.slug
    );
    const nowIso = new Date().toISOString();

    if (existingSub) {
      existingSub.files = files;
      existingSub.testsPassed = execution.passedCount;
      existingSub.totalTests = execution.totalTests;
      existingSub.updatedAt = nowIso;
      if (xpAdded) existingSub.xpAwarded += xpGained;
    } else {
      const newSub: ProjectSubmission = {
        id: `psub_${Date.now()}`,
        userId: user.id,
        projectId: matchedProject.id,
        projectSlug: matchedProject.slug,
        title: matchedProject.title,
        summary: matchedProject.tagline,
        skills: [...matchedProject.skills],
        files,
        testsPassed: execution.passedCount,
        totalTests: execution.totalTests,
        publishedToPortfolio: false,
        xpAwarded: xpAdded ? xpGained : 0,
        updatedAt: nowIso,
      };
      store.projectSubmissions.push(newSub);
    }
  }

  await saveStoreAsync(store);

  // Sync verified submissions & XP to Convex so leaderboard and completion state update live
  if (body.submit && (body.targetType === 'exercise' || body.targetType === 'challenge')) {
    await syncExerciseSubmissionToConvex({
      targetType: body.targetType,
      targetId,
      targetSlug,
      language,
      files,
      passed: execution.allPassed,
      passedTests: execution.passedCount,
      totalTests: execution.totalTests,
      durationMs: execution.durationMs,
      testResults: execution.testResults,
      xpReward,
    });
  } else if (body.submit && body.targetType === 'project' && matchedProject) {
    await syncProjectSubmissionToConvex({
      projectSlug: matchedProject.slug,
      title: matchedProject.title,
      summary: matchedProject.tagline,
      skills: [...matchedProject.skills],
      files,
      testsPassed: execution.passedCount,
      totalTests: execution.totalTests,
      allPassed: execution.allPassed,
      xpReward: matchedProject.xpReward,
    });
  }

  return NextResponse.json({
    execution,
    xpGained,
    state: serializeClientState(store, user),
  });
}
