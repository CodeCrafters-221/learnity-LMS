import assert from 'node:assert/strict';
import { Behavior } from '@google/genai';
import {
  LIVE_ILLUSTRATOR_FUNCTION_DECLARATIONS,
  parseIllustratorToolCall,
} from './illustrator-tools';
import {
  clearIllustratorCards,
  clearInSituGesture,
  dispatchIllustratorToolDirect,
  flushTurnCompleteGestures,
  getDockReservedBottomPx,
  getIllustratorBusServerSnapshot,
  getIllustratorBusSnapshot,
  notifyPlaybackClockStateChange,
  publishLiveVoiceState,
  purgeScheduledGestures,
  pushOutputTranscriptChunk,
  recordTargetValidationStatus,
  registerLiveVoiceActions,
  registerPlaybackClock,
  resetTurnTranscript,
  scheduleToolCall,
  sendLiveRealtimeText,
  setActiveCardIndex,
  setActiveStepIndex,
  setDockReservedBottomPx,
  setDockState,
  setInlinePanelVisible,
  setLiveSubtitle,
  setMonacoHighlightState,
  syncIllustratorRoute,
  toggleDockPinned,
  triggerLiveShareCode,
  triggerLiveStartPttHold,
  triggerLiveStopPttHold,
  type PlaybackClockSnapshot,
} from './illustrator-bus';
import { validateIllustratorToolTarget } from './target-validator';

function runIllustratorToolsTests() {
  // 1. Declarations: 5 unified tools exist, are NON_BLOCKING, and contain no unsupported oneOf
  assert.equal(LIVE_ILLUSTRATOR_FUNCTION_DECLARATIONS.length, 5);
  const expectedNames = [
    'focus_element',
    'highlight_code_lines',
    'open_sketch_card',
    'advance_sketch_step',
    'clear_focus',
  ];
  assert.deepEqual(
    LIVE_ILLUSTRATOR_FUNCTION_DECLARATIONS.map((d) => d.name),
    expectedNames
  );
  for (const decl of LIVE_ILLUSTRATOR_FUNCTION_DECLARATIONS) {
    assert.equal(decl.behavior, Behavior.NON_BLOCKING, `${decl.name} must be NON_BLOCKING`);
    assert.equal(
      JSON.stringify(decl).includes('"oneOf"'),
      false,
      `${decl.name} must not use oneOf`
    );
  }

  // 1b. Unified focus_element & clear_focus parsing
  {
    const focusBlock = parseIllustratorToolCall('focus_element', {
      anchorId: 'blk-2',
      label: 'Point clé',
    });
    assert.deepEqual(focusBlock, {
      name: 'frame_block',
      gesture: { kind: 'frame_block', anchorId: 'blk-2', label: 'Point clé' },
    });

    const focusExcerpt = parseIllustratorToolCall('focus_element', {
      anchorId: 'blk-2',
      excerpt: 'const x = 1',
      label: 'Déclaration',
    });
    assert.deepEqual(focusExcerpt, {
      name: 'underline_excerpt',
      gesture: {
        kind: 'underline_excerpt',
        anchorId: 'blk-2',
        excerpt: 'const x = 1',
        label: 'Déclaration',
      },
    });

    assert.deepEqual(parseIllustratorToolCall('clear_focus', {}), { name: 'clear_focus' });
  }

  // 2. frame_block
  {
    const ok = parseIllustratorToolCall('frame_block', {
      anchorId: '  blk-2  ',
      label: 'Point clé',
    });
    assert.deepEqual(ok, {
      name: 'frame_block',
      gesture: { kind: 'frame_block', anchorId: 'blk-2', label: 'Point clé' },
    });
    assert.equal(parseIllustratorToolCall('frame_block', {}), null);
    assert.equal(parseIllustratorToolCall('frame_block', { anchorId: '   ' }), null);
    const longLabel = parseIllustratorToolCall('frame_block', {
      anchorId: 'blk-0',
      label: 'x'.repeat(120),
    });
    assert.equal(longLabel?.name, 'frame_block');
    if (longLabel?.name === 'frame_block') {
      assert.equal(longLabel.gesture.label?.length, 60);
    }
  }

  // 3. underline_excerpt
  {
    const ok = parseIllustratorToolCall('underline_excerpt', {
      anchorId: 'blk-1',
      excerpt: 'const x = 1',
      label: 'Déclaration',
    });
    assert.deepEqual(ok, {
      name: 'underline_excerpt',
      gesture: {
        kind: 'underline_excerpt',
        anchorId: 'blk-1',
        excerpt: 'const x = 1',
        label: 'Déclaration',
      },
    });
    assert.equal(parseIllustratorToolCall('underline_excerpt', { anchorId: 'blk-1' }), null);
  }

  // 4. highlight_code_lines (clamping, numeric strings, invalid severity, optional filePath)
  {
    const ok = parseIllustratorToolCall('highlight_code_lines', {
      startLine: '10',
      endLine: '200',
      label: 'Boucle infinie',
      severity: 'warning',
      filePath: '  src/App.tsx  ',
    });
    assert.deepEqual(ok, {
      name: 'highlight_code_lines',
      gesture: {
        kind: 'highlight_code_lines',
        startLine: 10,
        endLine: 40, // clamped to startLine + 30
        label: 'Boucle infinie',
        severity: 'warning',
        filePath: 'src/App.tsx',
      },
    });

    const inverted = parseIllustratorToolCall('highlight_code_lines', {
      startLine: 15,
      endLine: 8,
      severity: 'critical', // invalid -> stripped
    });
    assert.deepEqual(inverted, {
      name: 'highlight_code_lines',
      gesture: {
        kind: 'highlight_code_lines',
        startLine: 15,
        endLine: 15,
      },
    });

    assert.equal(parseIllustratorToolCall('highlight_code_lines', { startLine: 'abc' }), null);
  }

  // 5. clear_in_situ & close_sketch_card
  assert.deepEqual(parseIllustratorToolCall('clear_in_situ', {}), { name: 'clear_in_situ' });
  assert.deepEqual(parseIllustratorToolCall('close_sketch_card', null), {
    name: 'close_sketch_card',
  });

  // 6. open_sketch_card: step_trace
  {
    const trace = parseIllustratorToolCall('open_sketch_card', {
      kind: 'step_trace',
      title: 'Boucle for',
      steps: [
        { label: 'Init', variables: [{ name: 'i', value: 0 }], output: '0' },
        { label: 'Tour 1', variables: [{ name: 'i', value: '1' }], note: 'Incrémentation' },
      ],
    });
    assert.equal(trace?.name, 'open_sketch_card');
    if (trace?.name === 'open_sketch_card' && trace.card.kind === 'step_trace') {
      assert.equal(trace.card.steps.length, 2);
      assert.deepEqual(trace.card.steps[0].variables, [{ name: 'i', value: '0' }]);
    }
    assert.equal(
      parseIllustratorToolCall('open_sketch_card', {
        kind: 'step_trace',
        title: 'Vide',
        steps: [],
      }),
      null
    );
  }

  // 7. open_sketch_card: sketch_flow (auto-chaining + max 5 nodes + invalid edge filtering)
  {
    const flow = parseIllustratorToolCall('open_sketch_card', {
      kind: 'sketch_flow',
      title: 'Pipeline HTTP',
      nodes: [
        { id: 'n1', label: 'Client', tone: 'accent' },
        { id: 'n2', label: 'API', tone: 'default' },
        { id: 'n3', label: 'DB', tone: 'success' },
        { id: 'n4', label: 'Cache' },
        { id: 'n5', label: 'Réponse' },
        { id: 'n6', label: 'Ignoré (>5)' },
      ],
      edges: [{ from: 'ghost', to: 'n2' }], // invalid -> dropped -> auto-chained!
    });
    assert.equal(flow?.name, 'open_sketch_card');
    if (flow?.name === 'open_sketch_card' && flow.card.kind === 'sketch_flow') {
      assert.equal(flow.card.nodes.length, 5);
      assert.deepEqual(flow.card.edges, [
        { from: 'n1', to: 'n2' },
        { from: 'n2', to: 'n3' },
        { from: 'n3', to: 'n4' },
        { from: 'n4', to: 'n5' },
      ]);
    }
  }

  // 8. open_sketch_card: code_spotlight & payloadJson (valid + malformed)
  {
    const spotlight = parseIllustratorToolCall('open_sketch_card', {
      payloadJson: JSON.stringify({
        kind: 'code_spotlight',
        title: 'useEffect cleanup',
        language: 'TSX',
        code: Array.from({ length: 15 }, (_, i) => `const l${i + 1} = ${i + 1};`).join('\r\n'),
        highlights: [{ line: 2, note: 'Abonnement' }, { line: 99, note: 'Clamped' }],
      }),
    });
    assert.equal(spotlight?.name, 'open_sketch_card');
    if (spotlight?.name === 'open_sketch_card' && spotlight.card.kind === 'code_spotlight') {
      assert.equal(spotlight.card.language, 'tsx');
      assert.equal(spotlight.card.code.split('\n').length, 12);
      assert.equal(spotlight.card.highlights[1].line, 12);
    }

    // Malformed payloadJson never throws
    assert.equal(
      parseIllustratorToolCall('open_sketch_card', {
        payloadJson: '{not valid json',
      }),
      null
    );
  }

  // 9. advance_sketch_step & unknown tool
  assert.deepEqual(parseIllustratorToolCall('advance_sketch_step', { stepIndex: -5 }), {
    name: 'advance_sketch_step',
    stepIndex: 0,
  });
  assert.deepEqual(parseIllustratorToolCall('advance_sketch_step', { stepIndex: 42 }), {
    name: 'advance_sketch_step',
    stepIndex: 20,
  });
  assert.equal(parseIllustratorToolCall('advance_sketch_step', { stepIndex: 'nan' }), null);
  assert.equal(parseIllustratorToolCall('unknown_tool', { foo: 'bar' }), null);
  assert.equal(parseIllustratorToolCall(undefined, {}), null);

  // 10. Phase B: cuePhrase parsing (top-level + per-step + clamping + empty omission)
  {
    const framed = parseIllustratorToolCall('frame_block', {
      anchorId: 'blk-5',
      cuePhrase: '  boucle principale  ',
    });
    assert.equal(framed?.name, 'frame_block');
    if (framed?.name === 'frame_block') {
      assert.equal(framed.cuePhrase, 'boucle principale');
      assert.equal(framed.gesture.cuePhrase, 'boucle principale');
    }

    const longCue = parseIllustratorToolCall('advance_sketch_step', {
      stepIndex: 2,
      cuePhrase: 'a'.repeat(120),
    });
    assert.equal(longCue?.name, 'advance_sketch_step');
    if (longCue?.name === 'advance_sketch_step') {
      assert.equal(longCue.cuePhrase?.length, 80);
    }

    const emptyCue = parseIllustratorToolCall('frame_block', {
      anchorId: 'blk-5',
      cuePhrase: '   ',
    });
    assert.equal(emptyCue?.name, 'frame_block');
    if (emptyCue?.name === 'frame_block') {
      assert.equal(emptyCue.cuePhrase, undefined);
    }

    const cardWithStepCues = parseIllustratorToolCall('open_sketch_card', {
      kind: 'step_trace',
      title: 'Trace avec cues',
      cuePhrase: 'exemple concret',
      steps: [
        { label: 'Init', cuePhrase: 'au depart' },
        { label: 'Mutation', cuePhrase: 'ensuite on ajoute' },
      ],
    });
    assert.equal(cardWithStepCues?.name, 'open_sketch_card');
    if (
      cardWithStepCues?.name === 'open_sketch_card' &&
      cardWithStepCues.card.kind === 'step_trace'
    ) {
      assert.equal(cardWithStepCues.cuePhrase, 'exemple concret');
      assert.equal(cardWithStepCues.card.steps[0].cuePhrase, 'au depart');
      assert.equal(cardWithStepCues.card.steps[1].cuePhrase, 'ensuite on ajoute');
    }
  }

  // 11. Phase B: validateIllustratorToolTarget (SSR/non-DOM safe + file mismatch)
  {
    const frameCall = parseIllustratorToolCall('frame_block', { anchorId: 'blk-1' })!;
    assert.deepEqual(validateIllustratorToolTarget(frameCall), {
      ok: true,
      resolved: 'n/a',
    });

    const cardCall = parseIllustratorToolCall('close_sketch_card', {})!;
    assert.deepEqual(validateIllustratorToolTarget(cardCall), {
      ok: true,
      resolved: 'n/a',
    });

    const codeCall = parseIllustratorToolCall('highlight_code_lines', {
      startLine: 2,
      endLine: 4,
      filePath: 'src/App.tsx',
    })!;
    assert.deepEqual(
      validateIllustratorToolTarget(codeCall, { activeCodeFile: 'src/App.tsx' }),
      { ok: true, resolved: 'exact', activeFile: 'src/App.tsx' }
    );
    assert.deepEqual(
      validateIllustratorToolTarget(codeCall, { activeCodeFile: 'index.html' }),
      { ok: false, reason: 'file_not_open', activeFile: 'index.html' }
    );
  }

  // 12. Phase C: point_at parsing & validateIllustratorToolTarget
  {
    const pt = parseIllustratorToolCall('point_at', {
      anchorId: '  blk-7  ',
      excerpt: 'return total',
      label: 'Ici !',
      tone: 'success',
      cuePhrase: 'regarde ici',
    });
    assert.deepEqual(pt, {
      name: 'point_at',
      gesture: {
        kind: 'point_at',
        anchorId: 'blk-7',
        excerpt: 'return total',
        label: 'Ici !',
        tone: 'success',
        cuePhrase: 'regarde ici',
      },
      cuePhrase: 'regarde ici',
    });
    assert.equal(parseIllustratorToolCall('point_at', {}), null);
    assert.deepEqual(validateIllustratorToolTarget(pt!), {
      ok: true,
      resolved: 'n/a',
    });
  }
}

function runIllustratorBusTests() {
  // Minimal deterministic browser globals for testing rAF scheduling + sessionStorage persistence
  const storageMap = new Map<string, string>();
  let rafCounter = 0;
  const rafCallbacks = new Map<number, FrameRequestCallback>();

  const mockWindow = {
    location: { pathname: '/cours/js/lecons/1' },
    sessionStorage: {
      getItem: (k: string) => storageMap.get(k) ?? null,
      setItem: (k: string, v: string) => {
        storageMap.set(k, v);
      },
      removeItem: (k: string) => {
        storageMap.delete(k);
      },
    },
    requestAnimationFrame: (cb: FrameRequestCallback) => {
      rafCounter += 1;
      rafCallbacks.set(rafCounter, cb);
      return rafCounter;
    },
    cancelAnimationFrame: (id: number) => {
      rafCallbacks.delete(id);
    },
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
  };

  const prevWindow = (globalThis as Record<string, unknown>).window;
  (globalThis as Record<string, unknown>).window = mockWindow;

  const flushRafOnce = () => {
    const entries = Array.from(rafCallbacks.entries());
    rafCallbacks.clear();
    for (const [, cb] of entries) {
      cb(performance.now());
    }
  };

  try {
    // 1. SSR server snapshot stability
    assert.strictEqual(getIllustratorBusServerSnapshot(), getIllustratorBusServerSnapshot());
    assert.equal(getIllustratorBusServerSnapshot().active, false);

    // 2. Audio clock scheduling (in-situ lead = 0.24s -> triggerAt = 5.0 - 0.24 = 4.76)
    let clock: PlaybackClockSnapshot = {
      state: 'running',
      currentTime: 2.0,
      queueTailTime: 5.0,
      outputLatencySec: 0,
      turnEpoch: 1,
      underrunShiftSec: 0,
    };
    const unregisterClock = registerPlaybackClock(() => clock);
    syncIllustratorRoute('/cours/js/lecons/1');
    clearIllustratorCards();
    clearInSituGesture();

    const scheduled = scheduleToolCall({
      id: 'call-1',
      name: 'frame_block',
      args: { anchorId: 'blk-2', label: 'Bloc différé' },
      turnEpoch: 1,
    });
    assert.equal(scheduled.ok, true);
    // Not applied yet because triggerAt = 4.76 > 2.0
    assert.equal(getIllustratorBusSnapshot().activeInSitu, null);

    clock = { ...clock, currentTime: 4.5 };
    flushRafOnce();
    assert.equal(getIllustratorBusSnapshot().activeInSitu, null);

    // At currentTime = 4.80 >= 4.76 -> applied!
    clock = { ...clock, currentTime: 4.8 };
    flushRafOnce();
    assert.deepEqual(getIllustratorBusSnapshot().activeInSitu, {
      kind: 'frame_block',
      anchorId: 'blk-2',
      label: 'Bloc différé',
    });
    assert.equal(getIllustratorBusSnapshot().activeInSituId, 'call-1');

    // 3. Suspended AudioContext pauses queue instead of dumping gestures; resumes on running
    clearInSituGesture();
    clock = {
      state: 'suspended',
      currentTime: 0,
      queueTailTime: 1.5,
      outputLatencySec: 0,
      turnEpoch: 2,
      underrunShiftSec: 0,
    };
    const suspendedCall = scheduleToolCall({
      id: 'call-suspended',
      name: 'frame_block',
      args: { anchorId: 'blk-3', label: 'En pause' },
      turnEpoch: 2,
    });
    assert.equal(suspendedCall.ok, true);
    assert.equal(getIllustratorBusSnapshot().activeInSitu, null);
    flushRafOnce();
    assert.equal(getIllustratorBusSnapshot().activeInSitu, null);

    // Resume AudioContext -> still held until audibleNow >= 1.5 - 0.24 = 1.26
    clock = { ...clock, state: 'running', currentTime: 1.0 };
    notifyPlaybackClockStateChange();
    assert.equal(getIllustratorBusSnapshot().activeInSitu, null);

    clock = { ...clock, state: 'running', currentTime: 1.3 };
    flushRafOnce();
    assert.equal(getIllustratorBusSnapshot().activeInSituId, 'call-suspended');

    // 3b. Output latency compensation: audibleNow = currentTime - outputLatencySec
    clearInSituGesture();
    clock = {
      state: 'running',
      currentTime: 2.0,
      queueTailTime: 5.0,
      outputLatencySec: 0.25,
      turnEpoch: 3,
      underrunShiftSec: 0,
    };
    scheduleToolCall({
      id: 'call-latency',
      name: 'frame_block',
      args: { anchorId: 'blk-lat' },
      turnEpoch: 3,
    });
    // Raw currentTime = 4.90, but audibleNow = 4.65 < 4.76 -> must NOT fire yet
    clock = { ...clock, currentTime: 4.9 };
    flushRafOnce();
    assert.equal(getIllustratorBusSnapshot().activeInSitu, null);

    // Raw currentTime = 5.05 -> audibleNow = 4.80 >= 4.76 -> fires
    clock = { ...clock, currentTime: 5.05 };
    flushRafOnce();
    assert.equal(getIllustratorBusSnapshot().activeInSituId, 'call-latency');

    // 3c. Underrun drift compensation: queued triggerAt shifts forward by underrunShiftSec delta
    clearInSituGesture();
    clock = {
      state: 'running',
      currentTime: 1.0,
      queueTailTime: 4.0,
      outputLatencySec: 0,
      turnEpoch: 4,
      underrunShiftSec: 0,
    };
    scheduleToolCall({
      id: 'call-underrun',
      name: 'frame_block',
      args: { anchorId: 'blk-underrun' },
      turnEpoch: 4,
    });
    // Base triggerAt = 4.0 - 0.24 = 3.76; simulate 0.40s network underrun -> effectiveTriggerAt = 4.16
    clock = { ...clock, currentTime: 3.9, underrunShiftSec: 0.4 };
    flushRafOnce();
    assert.equal(getIllustratorBusSnapshot().activeInSitu, null);

    clock = { ...clock, currentTime: 4.2, underrunShiftSec: 0.4 };
    flushRafOnce();
    assert.equal(getIllustratorBusSnapshot().activeInSituId, 'call-underrun');

    // 3d. Batched tool dwell spacing: in-situ spaced by 0.65s, advance_sketch_step spaced by 1.2s,
    //     clear_in_situ exempt from dwell spacing
    clearInSituGesture();
    clock = {
      state: 'running',
      currentTime: 1.0,
      queueTailTime: 3.0,
      outputLatencySec: 0,
      turnEpoch: 5,
      underrunShiftSec: 0,
    };
    scheduleToolCall({
      id: 'batch-1',
      name: 'frame_block',
      args: { anchorId: 'blk-b1' },
      turnEpoch: 5,
    });
    scheduleToolCall({
      id: 'batch-2',
      name: 'underline_excerpt',
      args: { anchorId: 'blk-b2', excerpt: 'foo' },
      turnEpoch: 5,
    });
    // batch-1 fires at 3.0 - 0.24 = 2.76; batch-2 is spaced to 2.76 + 0.65 = 3.41
    clock = { ...clock, currentTime: 2.8 };
    flushRafOnce();
    assert.equal(getIllustratorBusSnapshot().activeInSituId, 'batch-1');

    clock = { ...clock, currentTime: 3.2 };
    flushRafOnce();
    assert.equal(getIllustratorBusSnapshot().activeInSituId, 'batch-1');

    clock = { ...clock, currentTime: 3.45 };
    flushRafOnce();
    assert.equal(getIllustratorBusSnapshot().activeInSituId, 'batch-2');

    // Batched open_sketch_card + advance_sketch_step at turn start -> step 1 waits 1.2s
    clock = {
      state: 'running',
      currentTime: 10.0,
      queueTailTime: 10.0,
      outputLatencySec: 0,
      turnEpoch: 6,
      underrunShiftSec: 0,
    };
    scheduleToolCall({
      id: 'batch-card',
      name: 'open_sketch_card',
      args: {
        kind: 'step_trace',
        title: 'Trace batch',
        steps: [{ label: 'S0' }, { label: 'S1' }],
      },
      turnEpoch: 6,
    });
    scheduleToolCall({
      id: 'batch-step',
      name: 'advance_sketch_step',
      args: { stepIndex: 1 },
      turnEpoch: 6,
    });
    assert.equal(getIllustratorBusSnapshot().activeStepIndex, 0);
    clock = { ...clock, currentTime: 10.9 };
    flushRafOnce();
    assert.equal(getIllustratorBusSnapshot().activeStepIndex, 0);
    clock = { ...clock, currentTime: 11.25 };
    flushRafOnce();
    assert.equal(getIllustratorBusSnapshot().activeStepIndex, 1);

    // 3e. Turn-epoch barge-in rollback collapses newly opened unpinned sketch card + clears monacoHighlight
    toggleDockPinned(false);
    setMonacoHighlightState({ top: 10, left: 20, width: 120, height: 24, filePath: 'a.ts' });
    assert.equal(getIllustratorBusSnapshot().monacoHighlight?.filePath, 'a.ts');
    clock = {
      state: 'running',
      currentTime: 20.0,
      queueTailTime: 20.0,
      outputLatencySec: 0,
      turnEpoch: 7,
      underrunShiftSec: 0,
    };
    scheduleToolCall({
      id: 'barge-card',
      name: 'open_sketch_card',
      args: {
        kind: 'step_trace',
        title: 'Interrupted Card',
        steps: [{ label: 'S0' }],
      },
      turnEpoch: 7,
    });
    assert.equal(getIllustratorBusSnapshot().dockState, 1);
    assert.equal(getIllustratorBusSnapshot().monacoHighlight, null);

    // Barge-in for turnEpoch 7 collapses dock back to 0 when unpinned
    purgeScheduledGestures({ isBargeIn: true, turnEpoch: 7 });
    assert.equal(getIllustratorBusSnapshot().dockState, 0);

    // When pinned, barge-in must NOT collapse dock
    toggleDockPinned(true);
    scheduleToolCall({
      id: 'barge-card-pinned',
      name: 'open_sketch_card',
      args: {
        kind: 'step_trace',
        title: 'Pinned Card',
        steps: [{ label: 'S0' }],
      },
      turnEpoch: 8,
    });
    assert.equal(getIllustratorBusSnapshot().dockState, 1);
    purgeScheduledGestures({ isBargeIn: true, turnEpoch: 8 });
    assert.equal(getIllustratorBusSnapshot().dockState, 1);
    toggleDockPinned(false);
    clearIllustratorCards();

    // 3f. flushTurnCompleteGestures holds while audio is still playing and flushes once audio ends
    clearInSituGesture();
    clock = {
      state: 'running',
      currentTime: 1.0,
      queueTailTime: 5.0,
      outputLatencySec: 0,
      turnEpoch: 9,
      underrunShiftSec: 0,
    };
    scheduleToolCall({
      id: 'tc-gesture',
      name: 'frame_block',
      args: { anchorId: 'blk-tc' },
      turnEpoch: 9,
    });
    // Audio still buffered (1.0 < 5.0) -> must NOT flush early
    flushTurnCompleteGestures(9);
    assert.equal(getIllustratorBusSnapshot().activeInSitu, null);
    // Audio finished (5.0 >= 5.0 - 0.05) -> flushes cleanly
    clock = { ...clock, currentTime: 5.0 };
    flushTurnCompleteGestures(9);
    assert.equal(getIllustratorBusSnapshot().activeInSituId, 'tc-gesture');

    // 3g. Phase B: Speech-progress subtitle pacing, cuePhrase-gated release & safety timeout
    clearInSituGesture();
    clearIllustratorCards();
    resetTurnTranscript(12);
    setLiveSubtitle('');
    clock = {
      state: 'running',
      currentTime: 10.0,
      queueTailTime: 14.0,
      outputLatencySec: 0,
      turnEpoch: 12,
      underrunShiftSec: 0,
      turnStartAudioTime: 10.0,
      turnAudioDurationSec: 4.0,
    };
    pushOutputTranscriptChunk(
      'Regardons ensemble la boucle principale qui calcule la somme totale.',
      12
    );
    // At t=10.0 (progress 0) -> subtitle has not jumped ahead yet
    assert.equal(getIllustratorBusSnapshot().subtitle, '');

    scheduleToolCall({
      id: 'cue-hit',
      name: 'frame_block',
      args: { anchorId: 'blk-cue', cuePhrase: 'boucle principale' },
      turnEpoch: 12,
    });
    assert.equal(getIllustratorBusSnapshot().activeInSitu, null);

    // At t=10.8 (progress 0.2 -> "Regardons ensemble") -> subtitle paced, cue not reached yet
    clock = { ...clock, currentTime: 10.8 };
    flushRafOnce();
    assert.equal(getIllustratorBusSnapshot().subtitle.startsWith('Regardons'), true);
    assert.equal(
      getIllustratorBusSnapshot().subtitle.includes('somme totale'),
      false
    );
    assert.equal(getIllustratorBusSnapshot().activeInSitu, null);

    // At t=12.4 (progress 0.6 -> covers "boucle principale") -> cuePhrase releases gesture!
    clock = { ...clock, currentTime: 12.4 };
    flushRafOnce();
    assert.equal(getIllustratorBusSnapshot().activeInSituId, 'cue-hit');

    // Safety timeout: cuePhrase that never appears in transcript still releases at maxTriggerAt
    clearInSituGesture();
    resetTurnTranscript(13);
    clock = {
      state: 'running',
      currentTime: 20.0,
      queueTailTime: 23.0,
      outputLatencySec: 0,
      turnEpoch: 13,
      underrunShiftSec: 0,
      turnStartAudioTime: 20.0,
      turnAudioDurationSec: 3.0,
    };
    pushOutputTranscriptChunk('Voici une explication sans le mot attendu.', 13);
    scheduleToolCall({
      id: 'cue-timeout',
      name: 'frame_block',
      args: { anchorId: 'blk-timeout', cuePhrase: 'mot introuvable' },
      turnEpoch: 13,
    });
    clock = { ...clock, currentTime: 22.0 };
    flushRafOnce();
    assert.equal(getIllustratorBusSnapshot().activeInSitu, null);

    clock = { ...clock, currentTime: 23.05 };
    flushRafOnce();
    assert.equal(getIllustratorBusSnapshot().activeInSituId, 'cue-timeout');

    // 3h. Phase B: Auto-advance sketch card steps on per-step cuePhrase (and respect manual override)
    clearInSituGesture();
    clearIllustratorCards();
    resetTurnTranscript(14);
    clock = {
      state: 'running',
      currentTime: 30.0,
      queueTailTime: 36.5,
      outputLatencySec: 0,
      turnEpoch: 14,
      underrunShiftSec: 0,
      turnStartAudioTime: 30.0,
      turnAudioDurationSec: 6.5,
    };
    dispatchIllustratorToolDirect('open_sketch_card', {
      kind: 'step_trace',
      title: 'Auto-pace trace',
      steps: [
        { label: 'Étape 0', cuePhrase: 'au debut' },
        { label: 'Étape 1', cuePhrase: 'deuxieme etape' },
        { label: 'Étape 2', cuePhrase: 'resultat final' },
      ],
    });
    assert.equal(getIllustratorBusSnapshot().activeStepIndex, 0);
    pushOutputTranscriptChunk(
      'Au début on initialise, puis à la deuxième étape on incrémente, et voici le résultat final.',
      14
    );
    // Mid-way through audio (~60% -> reaches "deuxième étape", accent-insensitive)
    clock = { ...clock, currentTime: 33.9 };
    flushRafOnce();
    assert.equal(getIllustratorBusSnapshot().activeStepIndex, 1);

    // Near end of audio (100% -> reaches "résultat final")
    clock = { ...clock, currentTime: 36.5 };
    flushRafOnce();
    assert.equal(getIllustratorBusSnapshot().activeStepIndex, 2);

    // Manual user selection prevents auto-advance from overriding
    setActiveStepIndex(0);
    assert.equal(getIllustratorBusSnapshot().activeStepIndex, 0);
    flushRafOnce();
    assert.equal(getIllustratorBusSnapshot().activeStepIndex, 0);
    resetTurnTranscript();
    clearIllustratorCards();

    // 3i. Phase B: turnComplete arriving while audio is still playing preserves transcript & clock
    clearInSituGesture();
    resetTurnTranscript(15);
    setLiveSubtitle('');
    clock = {
      state: 'running',
      currentTime: 40.0,
      queueTailTime: 44.5,
      outputLatencySec: 0,
      turnEpoch: 15,
      underrunShiftSec: 0,
      turnStartAudioTime: 40.0,
      turnAudioDurationSec: 4.5,
    };
    pushOutputTranscriptChunk(
      'Première partie expliquée, puis regardons la condition de sortie.',
      15
    );
    scheduleToolCall({
      id: 'post-tc-cue',
      name: 'frame_block',
      args: { anchorId: 'blk-post-tc', cuePhrase: 'condition de sortie' },
      turnEpoch: 15,
    });
    // Server sends turnComplete at t=40.5 while 4.0s of audio is still playing:
    // flushTurnCompleteGestures holds, markTurnComplete increments turnEpoch to 16 but keeps turnStart/Duration
    clock = { ...clock, currentTime: 40.5 };
    flushTurnCompleteGestures(15);
    clock = { ...clock, turnEpoch: 16 };
    assert.equal(getIllustratorBusSnapshot().activeInSitu, null);

    // Playback continues past turnComplete: subtitle & cuePhrase still advance smoothly
    clock = { ...clock, currentTime: 44.5 };
    flushRafOnce();
    assert.equal(getIllustratorBusSnapshot().subtitle.includes('condition de sortie'), true);
    assert.equal(getIllustratorBusSnapshot().activeInSituId, 'post-tc-cue');
    resetTurnTranscript();

    // 3j. Phase C: point_at scheduling (0.22s lead, 0.45s dwell) & syncTelemetry updates
    clearInSituGesture();
    clock = {
      state: 'running',
      currentTime: 50.0,
      queueTailTime: 52.0,
      outputLatencySec: 0.12,
      turnEpoch: 17,
      underrunShiftSec: 0.05,
    };
    recordTargetValidationStatus('exact');
    scheduleToolCall({
      id: 'pt-1',
      name: 'point_at',
      args: { anchorId: 'blk-p1', label: 'Regarde' },
      turnEpoch: 17,
    });
    scheduleToolCall({
      id: 'pt-2',
      name: 'point_at',
      args: { anchorId: 'blk-p2', label: 'Puis ici' },
      turnEpoch: 17,
    });
    // pt-1 triggerAt = 52.0 - 0.22 = 51.78; pt-2 triggerAt = 51.78 + 0.45 = 52.23
    const snapQueued = getIllustratorBusSnapshot();
    assert.equal(snapQueued.syncTelemetry.pendingCount, 2);
    assert.equal(snapQueued.syncTelemetry.outputLatencyMs, 120);
    assert.equal(snapQueued.syncTelemetry.underrunShiftMs, 50);
    assert.equal(snapQueued.syncTelemetry.lastTargetStatus, 'exact');
    assert.equal(snapQueued.syncTelemetry.turnEpoch, 17);
    assert.equal(snapQueued.syncTelemetry.queueDepthMs, 2120);

    // At currentTime = 51.95 -> audibleNow = 51.83 >= 51.78 -> pt-1 fires, pt-2 still pending
    clock = { ...clock, currentTime: 51.95 };
    flushRafOnce();
    const snapAfterPt1 = getIllustratorBusSnapshot();
    assert.equal(snapAfterPt1.activeInSituId, 'pt-1');
    assert.equal(snapAfterPt1.activeInSitu?.kind, 'point_at');
    assert.equal(snapAfterPt1.syncTelemetry.pendingCount, 1);
    assert.equal(snapAfterPt1.syncTelemetry.lastTriggerDeltaMs, 50);

    // At currentTime = 52.40 -> audibleNow = 52.28 >= 52.23 -> pt-2 fires
    clock = { ...clock, currentTime: 52.4 };
    flushRafOnce();
    const snapAfterPt2 = getIllustratorBusSnapshot();
    assert.equal(snapAfterPt2.activeInSituId, 'pt-2');
    assert.equal(snapAfterPt2.syncTelemetry.pendingCount, 0);

    // 4. purgeScheduledGestures: partial by IDs + full barge-in purge
    clearInSituGesture();
    clock = {
      state: 'running',
      currentTime: 1.0,
      queueTailTime: 6.0,
      outputLatencySec: 0,
      turnEpoch: 10,
      underrunShiftSec: 0,
    };
    scheduleToolCall({
      id: 'pending-a',
      name: 'frame_block',
      args: { anchorId: 'blk-a' },
      turnEpoch: 10,
    });
    scheduleToolCall({
      id: 'pending-b',
      name: 'frame_block',
      args: { anchorId: 'blk-b' },
      turnEpoch: 10,
    });
    // Cancel pending-a by ID; pending-b remains
    purgeScheduledGestures(['pending-a']);
    assert.equal(getIllustratorBusSnapshot().activeInSitu, null);

    // Advance clock past 6.0 - 0.24 + 0.65 = 6.41 -> only pending-b fires!
    clock = { ...clock, currentTime: 6.5 };
    flushRafOnce();
    assert.equal(getIllustratorBusSnapshot().activeInSituId, 'pending-b');

    // Full barge-in purge clears both queued and active in-situ highlight
    clock = { ...clock, currentTime: 1.0, queueTailTime: 9.0, turnEpoch: 11 };
    scheduleToolCall({
      id: 'pending-c',
      name: 'frame_block',
      args: { anchorId: 'blk-c' },
      turnEpoch: 11,
    });
    purgeScheduledGestures();
    assert.equal(getIllustratorBusSnapshot().activeInSitu, null);
    clock = { ...clock, currentTime: 10.0, queueTailTime: 10.0 };
    flushRafOnce();
    assert.equal(getIllustratorBusSnapshot().activeInSitu, null);

    // 5. Mutual exclusion: open_sketch_card vs in-situ gesture (pinned false vs true)
    unregisterClock(); // immediate mode for state machine checks
    scheduleToolCall({ id: 'g1', name: 'frame_block', args: { anchorId: 'blk-0' } });
    assert.equal(getIllustratorBusSnapshot().activeInSitu?.kind, 'frame_block');

    scheduleToolCall({
      id: 'card-1',
      name: 'open_sketch_card',
      args: {
        kind: 'step_trace',
        title: 'Exemple 1',
        steps: [{ label: 'Étape 1' }, { label: 'Étape 2' }],
      },
    });
    assert.equal(getIllustratorBusSnapshot().activeInSitu, null);
    assert.equal(getIllustratorBusSnapshot().dockState, 1);
    assert.equal(getIllustratorBusSnapshot().cards.length, 1);

    // Advance step on card 1
    scheduleToolCall({ name: 'advance_sketch_step', args: { stepIndex: 1 } });
    assert.equal(getIllustratorBusSnapshot().activeStepIndex, 1);

    // In-situ gesture when NOT pinned collapses dock to 0
    toggleDockPinned(false);
    scheduleToolCall({ id: 'g2', name: 'highlight_code_lines', args: { startLine: 2, endLine: 4 } });
    assert.equal(getIllustratorBusSnapshot().dockState, 0);
    assert.equal(getIllustratorBusSnapshot().activeInSitu?.kind, 'highlight_code_lines');

    // Open second card, pin dock -> in-situ gesture must NOT collapse dock
    scheduleToolCall({
      id: 'card-2',
      name: 'open_sketch_card',
      args: {
        kind: 'sketch_flow',
        title: 'Exemple 2',
        nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }],
      },
    });
    assert.equal(getIllustratorBusSnapshot().cards.length, 2);
    assert.equal(getIllustratorBusSnapshot().activeCardIndex, 1);
    toggleDockPinned(true);
    scheduleToolCall({ id: 'g3', name: 'frame_block', args: { anchorId: 'blk-4' } });
    assert.equal(getIllustratorBusSnapshot().dockState, 1);

    // Pagination resets activeStepIndex and clamps bounds
    setActiveStepIndex(1);
    setActiveCardIndex(0);
    assert.equal(getIllustratorBusSnapshot().activeCardIndex, 0);
    assert.equal(getIllustratorBusSnapshot().activeStepIndex, 0);
    setActiveCardIndex(99);
    assert.equal(getIllustratorBusSnapshot().activeCardIndex, 1);

    // close_sketch_card collapses to 0
    setDockState(2);
    scheduleToolCall({ name: 'close_sketch_card', args: {} });
    assert.equal(getIllustratorBusSnapshot().dockState, 0);

    // 6. Route persistence via sessionStorage
    syncIllustratorRoute('/cours/python/lecons/2');
    assert.equal(getIllustratorBusSnapshot().cards.length, 0);
    syncIllustratorRoute('/cours/js/lecons/1');
    assert.equal(getIllustratorBusSnapshot().cards.length, 2);
    assert.equal(getIllustratorBusSnapshot().cards[0].card.title, 'Exemple 1');

    // 7. Reserved bottom px, realtime text bridge, PTT hold, hasShareCode, inlinePanelVisible & direct demo dispatch
    setDockReservedBottomPx(280.4);
    assert.equal(getDockReservedBottomPx(), 280);
    const sent: string[] = [];
    let pttStarts = 0;
    let pttStops = 0;
    let shareCalls = 0;
    assert.equal(getIllustratorBusSnapshot().hasShareCode, false);
    const unregisterActions = registerLiveVoiceActions({
      sendRealtimeText: (txt) => sent.push(txt),
      startPttHold: () => {
        pttStarts += 1;
      },
      stopPttHold: () => {
        pttStops += 1;
      },
      shareCode: () => {
        shareCalls += 1;
      },
    });
    assert.equal(getIllustratorBusSnapshot().hasShareCode, true);
    assert.equal(sendLiveRealtimeText('  hello  '), true);
    assert.deepEqual(sent, ['hello']);
    triggerLiveStartPttHold();
    triggerLiveStopPttHold();
    triggerLiveShareCode();
    assert.equal(pttStarts, 1);
    assert.equal(pttStops, 1);
    assert.equal(shareCalls, 1);
    unregisterActions();
    assert.equal(getIllustratorBusSnapshot().hasShareCode, false);
    assert.equal(sendLiveRealtimeText('ignored'), false);

    setInlinePanelVisible(true);
    assert.equal(getIllustratorBusSnapshot().inlinePanelVisible, true);
    setInlinePanelVisible(false);
    assert.equal(getIllustratorBusSnapshot().inlinePanelVisible, false);

    // dispatchIllustratorToolDirect bypasses running audio clock delay (for QA demo mode)
    const unregisterDemoClock = registerPlaybackClock(() => ({
      state: 'running',
      currentTime: 1.0,
      queueTailTime: 9.0,
    }));
    const directRes = dispatchIllustratorToolDirect('highlight_code_lines', {
      startLine: 5,
      endLine: 7,
      filePath: 'index.html',
      label: 'Demo direct',
    });
    assert.equal(directRes.ok, true);
    assert.deepEqual(getIllustratorBusSnapshot().activeInSitu, {
      kind: 'highlight_code_lines',
      startLine: 5,
      endLine: 7,
      filePath: 'index.html',
      label: 'Demo direct',
    });
    unregisterDemoClock();

    // Ending voice session clears activeInSitu but preserves cards
    publishLiveVoiceState({ active: true, phase: 'listening' });
    scheduleToolCall({ id: 'g4', name: 'frame_block', args: { anchorId: 'blk-1' } });
    publishLiveVoiceState({ active: false, phase: 'idle' });
    assert.equal(getIllustratorBusSnapshot().activeInSitu, null);
    assert.equal(getIllustratorBusSnapshot().cards.length, 2);
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as Record<string, unknown>).window;
    } else {
      (globalThis as Record<string, unknown>).window = prevWindow;
    }
  }
}

runIllustratorToolsTests();
runIllustratorBusTests();
console.log('✅ All Gemini Live Illustrator tools & bus tests passed.');
