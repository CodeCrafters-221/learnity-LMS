import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildFunctionCallAssertion,
  parseFunctionCallAssertion,
  buildPatternTestCase,
} from '../lib/core/test-builder.ts';
import {
  getLabItemHealth,
  computeLabCatalogKpis,
} from '../lib/core/lab-health.ts';
import {
  buildStudioCheckpoints,
  computeChangedLines,
} from '../components/lab/studio-checkpoints.ts';

test('buildFunctionCallAssertion and parseFunctionCallAssertion round-trip', () => {
  const built = buildFunctionCallAssertion({
    fnName: 'calculerRemise',
    argsJson: '1000, 20',
    expectedJson: '800',
  });
  assert.equal(built.label, 'calculerRemise(1000, 20) retourne 800');
  assert.ok(built.assertionCode.includes("typeof calculerRemise === 'function'"));

  const parsed = parseFunctionCallAssertion(built.assertionCode);
  assert.deepEqual(parsed, {
    fnName: 'calculerRemise',
    argsJson: '1000, 20',
    expectedJson: '800',
  });
});

test('parseFunctionCallAssertion returns null for custom expert assertion', () => {
  assert.equal(parseFunctionCallAssertion('myVar > 10'), null);
});

test('buildPatternTestCase generates readable French label', () => {
  const tc = buildPatternTestCase({
    id: 't1',
    kind: 'css_contains',
    pattern: 'display: grid',
  });
  assert.equal(tc.label, 'Le CSS contient « display: grid »');
  assert.equal(tc.expectedPattern, 'display: grid');
});

test('buildStudioCheckpoints uses real scrimSteps sorted by order when provided', () => {
  const empty = { html: '', css: '', js: '', ts: '' };
  const steps = buildStudioCheckpoints({
    starterFiles: empty,
    solutionFiles: empty,
    instructions: ['ignored'],
    solutionExplanation: 'ignored',
    scrimSteps: [
      {
        id: 's2',
        order: 2,
        label: 'Solution',
        note: 'Fini',
        kind: 'solution',
        files: { ...empty, js: 'return 2;' },
      },
      {
        id: 's0',
        order: 0,
        label: 'Départ',
        note: 'Init',
        kind: 'start',
        files: { ...empty, js: 'return 0;' },
      },
      {
        id: 's1',
        order: 1,
        label: 'Étape 1',
        note: 'Intermédiaire',
        kind: 'step',
        files: { ...empty, js: 'return 1;' },
        audioUrl: '/api/lab/audio/step_1.webm',
        audioDurationSec: 12.5,
        focusFile: 'js',
      },
    ],
  });

  assert.equal(steps.length, 3);
  assert.deepEqual(
    steps.map((s) => s.id),
    ['s0', 's1', 's2']
  );
  assert.equal(steps[1].files.js, 'return 1;');
  assert.equal(steps[1].audioUrl, '/api/lab/audio/step_1.webm');
  assert.equal(steps[1].focusFile, 'js');
});

test('buildStudioCheckpoints falls back gracefully when scrimSteps is empty', () => {
  const starter = { html: '', css: '', js: 'function a() {}', ts: '' };
  const solution = { html: '', css: '', js: 'function a() { return 1; }', ts: '' };
  const steps = buildStudioCheckpoints({
    starterFiles: starter,
    solutionFiles: solution,
    instructions: ['Step A', 'Step B'],
    solutionExplanation: 'Return 1',
  });
  assert.equal(steps[0].kind, 'start');
  assert.equal(steps[steps.length - 1].kind, 'solution');
  assert.equal(steps[steps.length - 1].files.js, solution.js);
});

test('computeChangedLines identifies modified lines accurately', () => {
  const prev = 'line1\nline2\nline3';
  const next = 'line1\nline2-mod\nline3\nline4';
  assert.deepEqual(computeChangedLines(prev, next), [2, 4]);
});

test('getLabItemHealth and computeLabCatalogKpis calculate readiness & stats', () => {
  const exReady = {
    kind: 'exercise',
    data: {
      id: 'ex1',
      slug: 'ex-1',
      title: 'Ex 1',
      description: 'Desc',
      category: 'JavaScript',
      primaryLanguage: 'javascript',
      difficulty: 'Débutant',
      durationMinutes: 15,
      xpReward: 40,
      objectives: [],
      instructions: ['Faire X'],
      validationCriteria: [],
      starterFiles: { html: '', css: '', js: 'a', ts: '' },
      solutionFiles: { html: '', css: '', js: 'b', ts: '' },
      solutionExplanation: '',
      tests: [{ id: 't1', label: 'T1', kind: 'js_eval', assertionCode: 'true' }],
      scrimSteps: [
        {
          id: 's0',
          order: 0,
          label: 'Départ',
          note: '',
          kind: 'start',
          files: { html: '', css: '', js: 'a', ts: '' },
          audioUrl: '/api/lab/audio/a.webm',
        },
      ],
      isPublished: true,
    },
  };
  const exIncomplete = {
    kind: 'challenge',
    data: {
      id: 'ch1',
      slug: 'ch-1',
      title: 'Ch 1',
      description: 'Desc',
      primaryLanguage: 'javascript',
      difficulty: 'Débutant',
      estimatedMinutes: 15,
      xpReward: 50,
      tags: [],
      objectives: [],
      instructions: [],
      validationCriteria: [],
      starterFiles: { html: '', css: '', js: '', ts: '' },
      solutionFiles: { html: '', css: '', js: '', ts: '' },
      solutionExplanation: '',
      tests: [],
      isPublished: false,
    },
  };

  const h1 = getLabItemHealth(exReady);
  assert.equal(h1.ready, true);
  assert.equal(h1.hasAudio, true);
  assert.equal(h1.scrimStepsCount, 1);

  const h2 = getLabItemHealth(exIncomplete);
  assert.equal(h2.ready, false);
  assert.equal(h2.hasTests, false);

  const kpis = computeLabCatalogKpis(
    [exReady, exIncomplete],
    [
      {
        id: 'sub1',
        userId: 'u1',
        targetType: 'exercise',
        targetId: 'ex1',
        targetSlug: 'ex-1',
        language: 'javascript',
        files: { html: '', css: '', js: 'b', ts: '' },
        passed: true,
        passedTests: 1,
        totalTests: 1,
        durationMs: 10,
        testResults: [],
        xpAwarded: 40,
        submittedAt: '',
      },
      {
        id: 'sub2',
        userId: 'u1',
        targetType: 'exercise',
        targetId: 'ex1',
        targetSlug: 'ex-1',
        language: 'javascript',
        files: { html: '', css: '', js: 'a', ts: '' },
        passed: false,
        passedTests: 0,
        totalTests: 1,
        durationMs: 10,
        testResults: [],
        xpAwarded: 0,
        submittedAt: '',
      },
    ]
  );

  assert.equal(kpis.total, 2);
  assert.equal(kpis.published, 1);
  assert.equal(kpis.drafts, 1);
  assert.equal(kpis.withScrimSteps, 1);
  assert.equal(kpis.withAudio, 1);
  assert.equal(kpis.missingTests, 1);
  assert.equal(kpis.avgPassRate, 50);
});
