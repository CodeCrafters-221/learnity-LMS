import assert from 'node:assert/strict';
import {
  LIVE_VISUAL_TOOL_DECLARATIONS,
  LIVE_VISUAL_TOOL_NAMES,
  LiveVisualGuardrail,
  validateFocusLessonSectionArgs,
  validateShowDiagramArgs,
  validateShowTableArgs,
} from './visual-tools';

function runVisualToolsTests() {
  // 1. Declarations integrity
  assert.equal(LIVE_VISUAL_TOOL_DECLARATIONS.length, 3);
  const names = LIVE_VISUAL_TOOL_DECLARATIONS.map((d) => d.name);
  assert.deepEqual(names, [
    'focus_lesson_section',
    'show_diagram',
    'show_table',
  ]);

  // 2. focus_lesson_section validation
  const okFocus = validateFocusLessonSectionArgs({
    sectionId: 'block-0',
    highlightText: '  const vs let  ',
  });
  assert.equal(okFocus.ok, true);
  if (okFocus.ok) {
    assert.equal(okFocus.value.sectionId, 'block-0');
    assert.equal(okFocus.value.highlightText, 'const vs let');
  }

  const badFocus = validateFocusLessonSectionArgs({
    sectionId: 'invalid section! <script>',
  });
  assert.equal(badFocus.ok, false);

  // 3. show_diagram validation & XSS blocking
  const okDiagram = validateShowDiagramArgs({
    title: 'Flux conditionnel if/else',
    mermaidCode: '```mermaid\nflowchart TD\n  A[Age >= 18] --> B[Majeur]\n```',
  });
  assert.equal(okDiagram.ok, true);
  if (okDiagram.ok) {
    assert.ok(okDiagram.value.mermaidCode.startsWith('flowchart TD'));
  }

  const xssClick = validateShowDiagramArgs({
    title: 'Malicious click',
    mermaidCode: 'flowchart TD\n  A[Test]\n  click A "javascript:alert(1)"',
  });
  assert.equal(xssClick.ok, false);

  const xssScript = validateShowDiagramArgs({
    title: 'Malicious script',
    mermaidCode: 'flowchart TD\n  A[<script>alert(1)</script>]',
  });
  assert.equal(xssScript.ok, false);

  const xssInit = validateShowDiagramArgs({
    title: 'Init injection',
    mermaidCode: '%%{init: {"securityLevel": "loose"}}%%\nflowchart TD\n  A --> B',
  });
  assert.equal(xssInit.ok, false);

  // 4. show_table validation & normalization
  const okTable = validateShowTableArgs({
    title: 'let vs const',
    headers: ['Mot-clé', 'Réassignable', 'Portée'],
    rows: [
      ['const', 'Non'],
      ['let', 'Oui', 'Bloc', 'Extra ignored'],
    ],
  });
  assert.equal(okTable.ok, true);
  if (okTable.ok) {
    assert.equal(okTable.value.rows[0].length, 3);
    assert.equal(okTable.value.rows[0][2], '');
    assert.equal(okTable.value.rows[1].length, 3);
  }

  const emptyTable = validateShowTableArgs({
    title: 'Vide',
    headers: [],
    rows: [],
  });
  assert.equal(emptyTable.ok, false);

  // 5. Guardrails anti-spam
  const guardrail = new LiveVisualGuardrail({
    focusCooldownMs: 2500,
    whiteboardCooldownMs: 6000,
    duplicateFocusWindowMs: 8000,
    maxCallsPerWindow: 3,
    windowMs: 20000,
  });

  const t0 = 100_000;
  assert.equal(
    guardrail.check(LIVE_VISUAL_TOOL_NAMES.FOCUS_LESSON_SECTION, 'block-0::', t0).allowed,
    true
  );
  // Immediate duplicate or rapid focus blocked
  assert.equal(
    guardrail.check(LIVE_VISUAL_TOOL_NAMES.FOCUS_LESSON_SECTION, 'block-1::', t0 + 1000).allowed,
    false
  );
  // Same section within duplicate window blocked even after cooldown
  assert.equal(
    guardrail.check(LIVE_VISUAL_TOOL_NAMES.FOCUS_LESSON_SECTION, 'block-0::', t0 + 3000).allowed,
    false
  );
  // Different section after cooldown allowed
  assert.equal(
    guardrail.check(LIVE_VISUAL_TOOL_NAMES.FOCUS_LESSON_SECTION, 'block-1::', t0 + 3000).allowed,
    true
  );
  // Whiteboard allowed (3rd call in window)
  assert.equal(
    guardrail.check(LIVE_VISUAL_TOOL_NAMES.SHOW_DIAGRAM, '', t0 + 4000).allowed,
    true
  );
  // 4th call within 20s window blocked by rolling budget
  assert.equal(
    guardrail.check(LIVE_VISUAL_TOOL_NAMES.FOCUS_LESSON_SECTION, 'block-2::', t0 + 11000).allowed,
    false
  );
  // Reset restores capacity
  guardrail.reset();
  assert.equal(
    guardrail.check(LIVE_VISUAL_TOOL_NAMES.SHOW_TABLE, '', t0 + 12000).allowed,
    true
  );

  console.log('✓ All Live visual tools & guardrail tests passed');
}

runVisualToolsTests();
