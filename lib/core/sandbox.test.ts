import test from 'node:test';
import assert from 'node:assert/strict';
import { executeInIsolatedSandbox } from '../server/code-sandbox';
import { CODING_CHALLENGES, CODING_EXERCISES, GUIDED_PROJECTS } from '../data/lab-seed';

test('Sandbox executes valid JavaScript exercise and passes all automated tests', async () => {
  const panierExercise = CODING_EXERCISES.find((e) => e.slug === 'js-calcul-total-panier-fcfa')!;
  const result = await executeInIsolatedSandbox({
    language: 'javascript',
    files: panierExercise.solutionFiles,
    tests: panierExercise.tests,
  });

  assert.equal(result.ok, true);
  assert.equal(result.timedOut, false);
  assert.equal(result.allPassed, true);
  assert.equal(result.passedCount, panierExercise.tests.length);
  assert.ok(result.consoleLines.some((l) => l.text.includes('12500')));
});

test('Sandbox transpiles TypeScript challenge and runs automated assertions', async () => {
  const tsChallenge = CODING_CHALLENGES.find(
    (c) => c.slug === 'defi-ts-bulletin-semestre-unchk'
  )!;
  const result = await executeInIsolatedSandbox({
    language: 'typescript',
    files: tsChallenge.solutionFiles,
    tests: tsChallenge.tests,
  });

  assert.equal(result.ok, true);
  assert.equal(result.allPassed, true);
  assert.equal(result.passedCount, tsChallenge.tests.length);
});

test('Sandbox reports failing test cleanly with pedagogical hint', async () => {
  const fizzBuzz = CODING_CHALLENGES.find((c) => c.slug === 'defi-fizzbuzz-learnity')!;
  const result = await executeInIsolatedSandbox({
    language: 'javascript',
    files: fizzBuzz.starterFiles,
    tests: fizzBuzz.tests,
  });

  assert.equal(result.ok, true);
  assert.equal(result.allPassed, false);
  assert.ok(result.passedCount < fizzBuzz.tests.length);
});

test('Sandbox validates HTML and CSS guided project checks', async () => {
  const portfolioProj = GUIDED_PROJECTS.find((p) => p.slug === 'portfolio-personnel')!;
  const result = await executeInIsolatedSandbox({
    language: 'html',
    files: portfolioProj.solutionFiles,
    tests: portfolioProj.tests,
  });

  assert.equal(result.ok, true);
  assert.equal(result.allPassed, true);
});

test('Sandbox terminates infinite loops with timeout protection', async () => {
  const result = await executeInIsolatedSandbox({
    language: 'javascript',
    files: {
      html: '',
      css: '',
      js: 'while (true) {}',
      ts: '',
    },
    tests: [
      {
        id: 't_inf',
        label: 'Never reached',
        kind: 'js_eval',
        assertionCode: 'true',
      },
    ],
    vmTimeoutMs: 250,
    wallTimeoutMs: 800,
  });

  assert.equal(result.ok, false);
  assert.equal(result.timedOut, true);
  assert.equal(result.allPassed, false);
});

test('Sandbox blocks system, filesystem, env, network, and dynamic eval escapes', async () => {
  const result = await executeInIsolatedSandbox({
    language: 'javascript',
    files: {
      html: '',
      css: '',
      js: `
        const checks = {
          hasProcess: typeof process !== 'undefined',
          hasRequire: typeof require !== 'undefined',
          hasFetch: typeof fetch !== 'undefined',
          hasBuffer: typeof Buffer !== 'undefined',
          hasGlobal: typeof global !== 'undefined',
          hasGlobalThis: typeof globalThis !== 'undefined',
          hasEval: typeof eval !== 'undefined',
          hasFunction: typeof Function !== 'undefined',
        };
        let ctorEscapeBlocked = false;
        try {
          const fn = ([]).constructor.constructor('return process');
          ctorEscapeBlocked = typeof fn() === 'undefined';
        } catch (e) {
          ctorEscapeBlocked = true;
        }
        console.log('SECURITY_CHECKS=' + JSON.stringify({ ...checks, ctorEscapeBlocked }));
      `,
      ts: '',
    },
    tests: [
      {
        id: 'sec_no_process',
        label: 'Primitives système et réseau bloquées',
        kind: 'console_includes',
        expectedPattern:
          '"hasProcess":false,"hasRequire":false,"hasFetch":false,"hasBuffer":false,"hasGlobal":false,"hasGlobalThis":false,"hasEval":false,"hasFunction":false,"ctorEscapeBlocked":true',
      },
    ],
  });

  assert.equal(result.ok, true);
  assert.equal(result.allPassed, true);
});
