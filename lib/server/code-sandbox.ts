import { createRequire } from 'node:module';
import { Worker } from 'node:worker_threads';
import type {
  AutomatedTestCase,
  CodeLanguage,
  ExecutionResult,
  SandboxConsoleLine,
  TestCaseResult,
  WorkspaceFiles,
} from '@/lib/core/lab-types';

const MAX_FILE_CHARS = 48_000;
const DEFAULT_WALL_TIMEOUT_MS = 1_500;
const DEFAULT_VM_TIMEOUT_MS = 750;
const MAX_CONSOLE_LINES = 80;
const MAX_CONCURRENT_WORKERS = 6;

let activeWorkers = 0;

export interface SandboxExecutionRequest {
  language: CodeLanguage;
  files: WorkspaceFiles;
  tests?: AutomatedTestCase[];
  wallTimeoutMs?: number;
  vmTimeoutMs?: number;
}

type TsModule = typeof import('typescript');

let cachedTs: TsModule | null | undefined;

function getTypeScriptCompiler(): TsModule | null {
  if (cachedTs !== undefined) return cachedTs;
  try {
    const req = createRequire(import.meta.url);
    cachedTs = req('typescript') as TsModule;
  } catch {
    cachedTs = null;
  }
  return cachedTs;
}

export function transpileTypeScriptSafely(tsSource: string): {
  js: string;
  error?: string;
} {
  const trimmed = tsSource.trim();
  if (!trimmed) {
    return { js: '' };
  }

  const ts = getTypeScriptCompiler();
  if (ts) {
    const result = ts.transpileModule(tsSource, {
      compilerOptions: {
        target: ts.ScriptTarget.ES2020,
        module: ts.ModuleKind.None,
        strict: false,
        removeComments: false,
      },
      reportDiagnostics: true,
    });

    const fatalDiag = result.diagnostics?.find(
      (d) => d.category === ts.DiagnosticCategory.Error
    );
    if (fatalDiag) {
      const msg = ts.flattenDiagnosticMessageText(fatalDiag.messageText, '\n');
      return { js: '', error: `Erreur de syntaxe TypeScript : ${msg}` };
    }
    return { js: result.outputText };
  }

  return {
    js: tsSource,
    error: 'Compilateur TypeScript indisponible dans cet environnement.',
  };
}

const MAX_REGEX_PATTERN_LENGTH = 200;
const MAX_REGEX_INPUT_CHARS = 20_000;

/**
 * Guards static pattern regexes against catastrophic backtracking (ReDoS).
 * Rejects overly long patterns, backreferences, and nested quantifiers.
 */
function isSafeRegexPattern(pattern: string): boolean {
  if (!pattern || pattern.length > MAX_REGEX_PATTERN_LENGTH) return false;
  // Reject backreferences (\1..\9)
  if (/\\[1-9]/.test(pattern)) return false;
  // Reject adjacent quantifiers like ++, **, +*, *+, +{, *{, }{
  if (/[+*?}](\s*)[+*{]/.test(pattern)) return false;
  // Reject groups containing a quantifier that are themselves quantified (e.g. (a+)+, ([a-z]*)*, (a|aa)+)
  let depth = 0;
  const groupHasQuantifier: boolean[] = [];
  for (let i = 0; i < pattern.length; i += 1) {
    const ch = pattern[i];
    if (ch === '\\') {
      i += 1; // skip escaped char
      continue;
    }
    if (ch === '[') {
      // skip character class
      i += 1;
      while (i < pattern.length && pattern[i] !== ']') {
        if (pattern[i] === '\\') i += 1;
        i += 1;
      }
      continue;
    }
    if (ch === '(') {
      depth += 1;
      if (depth > 6) return false;
      groupHasQuantifier.push(false);
    } else if (ch === ')') {
      const innerQuant = groupHasQuantifier.pop() ?? false;
      depth = Math.max(0, depth - 1);
      const next = pattern[i + 1];
      if (innerQuant && (next === '+' || next === '*' || next === '{')) {
        return false;
      }
      if (innerQuant && groupHasQuantifier.length > 0) {
        groupHasQuantifier[groupHasQuantifier.length - 1] = true;
      }
    } else if ((ch === '+' || ch === '*' || ch === '{') && groupHasQuantifier.length > 0) {
      groupHasQuantifier[groupHasQuantifier.length - 1] = true;
    }
  }
  return true;
}

function evaluateStaticPatternTests(
  files: WorkspaceFiles,
  consoleLines: SandboxConsoleLine[],
  tests: AutomatedTestCase[]
): Map<string, TestCaseResult> {
  const results = new Map<string, TestCaseResult>();
  const joinedConsole = consoleLines.map((l) => l.text).join('\n');

  for (const t of tests) {
    if (t.kind === 'js_eval') continue;

    let targetText = '';
    if (t.kind === 'html_contains') targetText = files.html;
    else if (t.kind === 'css_contains') targetText = files.css;
    else if (t.kind === 'console_includes') targetText = joinedConsole;

    let passed = false;
    let failureMessage = 'Critère non satisfait dans le code soumis.';
    if (t.regexPattern) {
      if (!isSafeRegexPattern(t.regexPattern)) {
        passed = false;
        failureMessage = 'Expression régulière de test rejetée (complexité excessive).';
      } else {
        try {
          const re = new RegExp(t.regexPattern, 'i');
          passed = re.test(targetText.slice(0, MAX_REGEX_INPUT_CHARS));
        } catch {
          passed = false;
        }
      }
    } else if (t.expectedPattern) {
      passed = targetText.toLowerCase().includes(t.expectedPattern.toLowerCase());
    }

    results.set(t.id, {
      id: t.id,
      label: t.label,
      passed,
      message: passed ? 'Critère validé.' : failureMessage,
      hint: passed ? undefined : t.hint,
    });
  }

  return results;
}

/**
 * Script exécuté dans un Worker Node isolé (zéro accès env, mémoire plafonnée,
 * zéro objet/fonction du realm hôte injecté dans le contexte VM, codeGeneration désactivé).
 */
const ISOLATED_WORKER_CODE = `
'use strict';
const { parentPort, workerData } = require('node:worker_threads');
const vm = require('node:vm');

(function run() {
  const startedAt = Date.now();
  const maxLines = Number(workerData.maxConsoleLines) || 80;

  // IMPORTANT SECURITY INVARIANT:
  // Never pass any host-realm object or function into vm.createContext().
  // A fresh V8 realm already provides its own Math, Date, JSON, Array, Object,
  // String, Number, Boolean, RegExp, Map, Set, Error, etc. Keeping zero host
  // references inside the context prevents prototype-chain escapes to the host Function.
  const context = vm.createContext(Object.create(null), {
    name: 'learnity-isolated-vm',
    codeGeneration: { strings: false, wasm: false },
  });

  // Bootstrap console purely inside the VM realm; logs are extracted as a primitive JSON string.
  const bootstrapCode = \`
    (function () {
      const __logs = [];
      const __max = \${Math.max(1, Math.min(200, maxLines))};
      function __fmt(val) {
        if (typeof val === 'string') return val;
        if (typeof val === 'number' || typeof val === 'boolean' || val === null || val === undefined) {
          return String(val);
        }
        try { return JSON.stringify(val); } catch { return Object.prototype.toString.call(val); }
      }
      function __push(level, args) {
        if (__logs.length >= __max) return;
        const parts = [];
        for (let i = 0; i < args.length; i++) parts.push(__fmt(args[i]));
        __logs.push({ level, text: parts.join(' ').slice(0, 400) });
      }
      Object.defineProperty(globalThis, 'console', {
        value: Object.freeze({
          log: function (...args) { __push('log', args); },
          info: function (...args) { __push('info', args); },
          warn: function (...args) { __push('warn', args); },
          error: function (...args) { __push('error', args); },
        }),
        writable: false,
        configurable: false,
        enumerable: true,
      });
      Object.defineProperty(globalThis, '__learnityDrainLogs', {
        value: function () { return JSON.stringify(__logs); },
        writable: false,
        configurable: false,
        enumerable: false,
      });
    })();
  \`;

  vm.runInContext(bootstrapCode, context, {
    filename: 'sandbox-bootstrap.js',
    timeout: 150,
  });

  let timedOut = false;
  let errorMessage = undefined;

  try {
    if (workerData.jsCode && workerData.jsCode.trim().length > 0) {
      vm.runInContext(workerData.jsCode, context, {
        filename: 'student-solution.js',
        timeout: workerData.vmTimeoutMs || 750,
        breakOnSigint: true,
      });
    }
  } catch (err) {
    const msg = err && err.message ? String(err.message) : String(err);
    if (/timed out/i.test(msg) || (err && err.code === 'ERR_SCRIPT_EXECUTION_TIMEOUT')) {
      timedOut = true;
      errorMessage = 'Temps d’exécution maximal dépassé (boucle infinie ou calcul trop long).';
    } else {
      errorMessage = msg;
    }
  }

  let consoleLines = [];
  try {
    const rawLogs = vm.runInContext('__learnityDrainLogs()', context, {
      filename: 'sandbox-drain.js',
      timeout: 150,
    });
    if (typeof rawLogs === 'string') {
      const parsed = JSON.parse(rawLogs);
      if (Array.isArray(parsed)) consoleLines = parsed;
    }
  } catch {
    consoleLines = [];
  }

  const jsTestResults = [];
  const jsTests = Array.isArray(workerData.jsTests) ? workerData.jsTests : [];

  for (const t of jsTests) {
    if (timedOut || errorMessage) {
      jsTestResults.push({
        id: t.id,
        label: t.label,
        passed: false,
        message: timedOut
          ? 'Test interrompu : délai d’exécution dépassé.'
          : 'Impossible de valider : erreur lors de l’exécution du code.',
        hint: t.hint,
      });
      continue;
    }

    try {
      const ok = Boolean(
        vm.runInContext('Boolean(' + t.assertionCode + ')', context, {
          filename: 'automated-test.js',
          timeout: 350,
          breakOnSigint: true,
        })
      );
      jsTestResults.push({
        id: t.id,
        label: t.label,
        passed: ok,
        message: ok ? 'Test réussi.' : 'La valeur retournée ne correspond pas au résultat attendu.',
        hint: ok ? undefined : t.hint,
      });
    } catch (testErr) {
      jsTestResults.push({
        id: t.id,
        label: t.label,
        passed: false,
        message: testErr && testErr.message ? String(testErr.message) : 'Échec de l’assertion.',
        hint: t.hint,
      });
    }
  }

  parentPort.postMessage({
    ok: !timedOut && !errorMessage,
    timedOut,
    durationMs: Date.now() - startedAt,
    consoleLines,
    jsTestResults,
    errorMessage,
  });
})();
`;

export async function executeInIsolatedSandbox(
  request: SandboxExecutionRequest
): Promise<ExecutionResult> {
  const startedAt = Date.now();
  const tests = request.tests ?? [];

  // 1. Contrôle strict de taille des fichiers soumis
  const totalSize =
    (request.files.html?.length ?? 0) +
    (request.files.css?.length ?? 0) +
    (request.files.js?.length ?? 0) +
    (request.files.ts?.length ?? 0);

  if (
    (request.files.html?.length ?? 0) > MAX_FILE_CHARS ||
    (request.files.css?.length ?? 0) > MAX_FILE_CHARS ||
    (request.files.js?.length ?? 0) > MAX_FILE_CHARS ||
    (request.files.ts?.length ?? 0) > MAX_FILE_CHARS ||
    totalSize > MAX_FILE_CHARS * 3
  ) {
    return {
      ok: false,
      timedOut: false,
      memoryLimitExceeded: false,
      durationMs: Date.now() - startedAt,
      consoleLines: [],
      testResults: tests.map((t) => ({
        id: t.id,
        label: t.label,
        passed: false,
        message: 'Exécution refusée : taille maximale du code dépassée.',
      })),
      allPassed: false,
      passedCount: 0,
      totalTests: tests.length,
      errorMessage: 'Taille maximale autorisée par fichier dépassée (48 Ko).',
    };
  }

  // 2. Transpilation TypeScript si nécessaire
  let runnableJs = request.files.js ?? '';
  let transpiledJs: string | undefined;

  if (request.language === 'typescript' || (request.files.ts?.trim().length ?? 0) > 0) {
    const tsCode = request.files.ts?.trim() ? request.files.ts : request.files.js;
    const transpiled = transpileTypeScriptSafely(tsCode);
    if (transpiled.error) {
      return {
        ok: false,
        timedOut: false,
        memoryLimitExceeded: false,
        durationMs: Date.now() - startedAt,
        consoleLines: [{ level: 'error', text: transpiled.error }],
        testResults: tests.map((t) => ({
          id: t.id,
          label: t.label,
          passed: false,
          message: 'Compilation TypeScript échouée.',
          hint: t.hint,
        })),
        allPassed: false,
        passedCount: 0,
        totalTests: tests.length,
        errorMessage: transpiled.error,
      };
    }
    runnableJs = transpiled.js;
    transpiledJs = transpiled.js;
  }

  const jsTests = tests
    .filter((t) => t.kind === 'js_eval' && t.assertionCode)
    .map((t) => ({
      id: t.id,
      label: t.label,
      assertionCode: t.assertionCode!,
      hint: t.hint,
    }));

  const wallTimeoutMs = request.wallTimeoutMs ?? DEFAULT_WALL_TIMEOUT_MS;
  const vmTimeoutMs = request.vmTimeoutMs ?? DEFAULT_VM_TIMEOUT_MS;

  if (activeWorkers >= MAX_CONCURRENT_WORKERS) {
    return {
      ok: false,
      timedOut: false,
      memoryLimitExceeded: false,
      durationMs: Date.now() - startedAt,
      consoleLines: [
        {
          level: 'error',
          text: 'Serveur d’exécution temporairement saturé. Réessaie dans quelques secondes.',
        },
      ],
      testResults: tests.map((t) => ({
        id: t.id,
        label: t.label,
        passed: false,
        message: 'Exécution différée : capacité maximale atteinte.',
      })),
      allPassed: false,
      passedCount: 0,
      totalTests: tests.length,
      errorMessage: 'Serveur d’exécution temporairement saturé. Réessaie dans un instant.',
    };
  }

  // 3. Exécution dans Worker isolé avec limites mémoire & réseau désactivé
  activeWorkers += 1;
  const workerOutput = await new Promise<{
    ok: boolean;
    timedOut: boolean;
    memoryLimitExceeded: boolean;
    durationMs: number;
    consoleLines: SandboxConsoleLine[];
    jsTestResults: TestCaseResult[];
    errorMessage?: string;
  }>((resolve) => {
    let settled = false;
    const worker = new Worker(ISOLATED_WORKER_CODE, {
      eval: true,
      env: {}, // Aucune variable d'environnement ni secret serveur transmis
      resourceLimits: {
        maxOldGenerationSizeMb: 48,
        maxYoungGenerationSizeMb: 16,
        stackSizeMb: 4,
      },
      workerData: {
        jsCode: runnableJs,
        jsTests,
        vmTimeoutMs,
        maxConsoleLines: MAX_CONSOLE_LINES,
      },
    });

    const finish = (payload: {
      ok: boolean;
      timedOut: boolean;
      memoryLimitExceeded: boolean;
      durationMs: number;
      consoleLines: SandboxConsoleLine[];
      jsTestResults: TestCaseResult[];
      errorMessage?: string;
    }) => {
      if (settled) return;
      settled = true;
      activeWorkers = Math.max(0, activeWorkers - 1);
      clearTimeout(timer);
      void worker.terminate();
      resolve(payload);
    };

    const timer = setTimeout(() => {
      finish({
        ok: false,
        timedOut: true,
        memoryLimitExceeded: false,
        durationMs: wallTimeoutMs,
        consoleLines: [
          {
            level: 'error',
            text: `Interruption de sécurité après ${wallTimeoutMs} ms.`,
          },
        ],
        jsTestResults: jsTests.map((t) => ({
          id: t.id,
          label: t.label,
          passed: false,
          message: 'Délai maximal d’exécution dépassé.',
          hint: t.hint,
        })),
        errorMessage: 'Délai maximal d’exécution dépassé (boucle infinie détectée).',
      });
    }, wallTimeoutMs);

    worker.on('message', (msg) => {
      finish({
        ok: Boolean(msg.ok),
        timedOut: Boolean(msg.timedOut),
        memoryLimitExceeded: false,
        durationMs: Number(msg.durationMs ?? Date.now() - startedAt),
        consoleLines: Array.isArray(msg.consoleLines) ? msg.consoleLines : [],
        jsTestResults: Array.isArray(msg.jsTestResults) ? msg.jsTestResults : [],
        errorMessage: msg.errorMessage,
      });
    });

    worker.on('error', (err) => {
      const message = err?.message ?? 'Erreur interne du sandbox.';
      const oom =
        /out of memory|allocation failed|ERR_WORKER_OUT_OF_MEMORY/i.test(message);
      finish({
        ok: false,
        timedOut: false,
        memoryLimitExceeded: oom,
        durationMs: Date.now() - startedAt,
        consoleLines: [{ level: 'error', text: message }],
        jsTestResults: jsTests.map((t) => ({
          id: t.id,
          label: t.label,
          passed: false,
          message: oom ? 'Limite mémoire dépassée (48 Mo).' : message,
          hint: t.hint,
        })),
        errorMessage: oom
          ? 'Limite mémoire de la sandbox dépassée (48 Mo max).'
          : message,
      });
    });

    worker.on('exit', (code) => {
      if (!settled) {
        const oom = code === 134 || code === 137;
        finish({
          ok: false,
          timedOut: false,
          memoryLimitExceeded: oom,
          durationMs: Date.now() - startedAt,
          consoleLines: [],
          jsTestResults: jsTests.map((t) => ({
            id: t.id,
            label: t.label,
            passed: false,
            message: oom
              ? 'Processus isolé arrêté pour dépassement mémoire.'
              : 'Exécution terminée de manière inattendue.',
            hint: t.hint,
          })),
          errorMessage: oom
            ? 'Limite mémoire dépassée dans la sandbox.'
            : 'Exécution interrompue.',
        });
      }
    });
  });

  // 4. Fusion ordonnée des tests statiques (HTML/CSS/console) et des tests JS évalués en VM
  const staticResults = evaluateStaticPatternTests(
    request.files,
    workerOutput.consoleLines,
    tests
  );
  const jsResultMap = new Map(workerOutput.jsTestResults.map((r) => [r.id, r]));

  const orderedResults: TestCaseResult[] = tests.map((t) => {
    if (t.kind === 'js_eval') {
      return (
        jsResultMap.get(t.id) ?? {
          id: t.id,
          label: t.label,
          passed: false,
          message: 'Test non exécuté.',
          hint: t.hint,
        }
      );
    }
    return (
      staticResults.get(t.id) ?? {
        id: t.id,
        label: t.label,
        passed: false,
        message: 'Test non exécuté.',
      }
    );
  });

  const passedCount = orderedResults.filter((r) => r.passed).length;
  const allPassed = orderedResults.length === 0 ? workerOutput.ok : passedCount === orderedResults.length;

  return {
    ok: workerOutput.ok,
    timedOut: workerOutput.timedOut,
    memoryLimitExceeded: workerOutput.memoryLimitExceeded,
    durationMs: workerOutput.durationMs,
    consoleLines: workerOutput.consoleLines,
    testResults: orderedResults,
    allPassed,
    passedCount,
    totalTests: orderedResults.length,
    errorMessage: workerOutput.errorMessage,
    transpiledJs,
  };
}
