import { NextRequest, NextResponse } from 'next/server';
import type { AutomatedTestCase, CodeLanguage, WorkspaceFiles } from '@/lib/core/lab-types';
import { isStaffRole } from '@/lib/core/rbac';
import { executeInIsolatedSandbox } from '@/lib/server/code-sandbox';
import { verifySameOriginRequest } from '@/lib/server/security';
import { getSessionUser } from '@/lib/server/session';
import { loadStoreAsync } from '@/lib/server/store';

function sanitizeFiles(input: unknown): WorkspaceFiles {
  const obj = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  return {
    html: typeof obj.html === 'string' ? obj.html : '',
    css: typeof obj.css === 'string' ? obj.css : '',
    js: typeof obj.js === 'string' ? obj.js : '',
    ts: typeof obj.ts === 'string' ? obj.ts : '',
  };
}

function sanitizeDraftTests(raw: unknown): AutomatedTestCase[] {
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
}

export async function POST(req: NextRequest) {
  if (!verifySameOriginRequest(req)) {
    return NextResponse.json({ error: 'Origine de requête invalide.' }, { status: 403 });
  }

  const store = await loadStoreAsync();
  const user = await getSessionUser(store);
  if (!user || !isStaffRole(user.role)) {
    return NextResponse.json({ error: 'Accès réservé à l’équipe pédagogique.' }, { status: 403 });
  }

  let body: {
    language?: CodeLanguage;
    starterFiles?: WorkspaceFiles;
    solutionFiles?: WorkspaceFiles;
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

  const tests = sanitizeDraftTests(body.tests);
  if (tests.length === 0) {
    return NextResponse.json(
      { error: 'Ajoute au moins un test avant de certifier l’exercice.' },
      { status: 400 }
    );
  }

  const starterFiles = sanitizeFiles(body.starterFiles);
  const solutionFiles = sanitizeFiles(body.solutionFiles);

  const [starterResult, solutionResult] = await Promise.all([
    executeInIsolatedSandbox({ language, files: starterFiles, tests }),
    executeInIsolatedSandbox({ language, files: solutionFiles, tests }),
  ]);

  const redPassed = !starterResult.allPassed;
  const greenPassed = solutionResult.allPassed;

  return NextResponse.json({
    certified: redPassed && greenPassed,
    redPassed,
    greenPassed,
    starterResult,
    solutionResult,
  });
}
