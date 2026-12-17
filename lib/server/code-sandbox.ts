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
    if (t.regexPattern) {
      try {
        const re = new RegExp(t.regexPattern, 'i');
        passed = re.test(targetText);
      } catch {
        passed = false;
      }
    } else if (t.expectedPattern) {
      passed = targetText.toLowerCase().includes(t.expectedPattern.toLowerCase());
    }

    results.set(t.id, {
      id: t.id,
      label: t.label,
      passed,
      message: passed
        ? 'Critère validé.'
        : 'Critère non satisfait dans le code soumis.',
      hint: passed ? undefined : t.hint,
    });
  }

  return results;
}

/**
 * Script exécuté dans un Worker Node isolé (zéro accès env, mémoire plafonnée, VM sans eval/Function/require/fetch/process).
 */
const ISOLATED_WORKER_CODE = `
'use strict';
const { parentPort, workerData } = require('node:worker_threads');
const vm = require('node:vm');

function formatArg(val) {
  if (typeof val === 'string') return val;
  if (typeof val === 'number' || typeof val === 'boolean' || val === null || val === undefined) {
    return String(val);
  }
  try {
    return JSON.stringify(val);
  } catch {
    return Object.prototype.toString.call(val);
  }
}

(function run() {
  const startedAt = Date.now();
  const consoleLines = [];
  const maxLines = workerData.maxConsoleLines || 80;

  const pushLog = (level, args) => {
    if (consoleLines.length >= maxLines) return;
    const text = Array.from(args).map(formatArg).join(' ').slice(0, 400);
    consoleLines.push({ level, text });
  };

  const safeConsole = Object.freeze({
    log: (...args) => pushLog('log', args),
    info: (...args) => pushLog('info', args),
    warn: (...args) => pushLog('warn', args),
    error: (...args) => pushLog('error', args),
  });

  const sandbox = Object.create(null);
  Object.assign(sandbox, {
    console: safeConsole,
    Math,
    Date,
    JSON,
    Array,
    Object,
    String,
    Number,
    Boolean,
    RegExp,
    Map,
    Set,
    Error,
    TypeError,
    RangeError,
    SyntaxError,
    parseInt,
    parseFloat,
    isNaN,
    isFinite,
    encodeURIComponent,
    decodeURIComponent,
    // Blocage explicite de toute primitive système, réseau ou évasion
    process: undefined,
    require: undefined,
    module: undefined,
    exports: undefined,
    __dirname: undefined,
    __filename: undefined,
    Buffer: undefined,
    global: undefined,
    globalThis: undefined,
    fetch: undefined,
    XMLHttpRequest: undefined,
    WebSocket: undefined,
    Worker: undefined,
    setTimeout: undefined,
    setInterval: undefined,
    setImmediate: undefined,
    Function: undefined,
    eval: undefined,
    importScripts: undefined,
  });

  const context = vm.createContext(sandbox, {
    name: 'learnity-isolated-vm',
    codeGeneration: { strings: false, wasm: false },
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

  // 3. Exécution dans Worker isolé avec limites mémoire & réseau désactivé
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
