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
  getDockReservedBottomPx,
  getIllustratorBusServerSnapshot,
  getIllustratorBusSnapshot,
  publishLiveVoiceState,
  purgeScheduledGestures,
  registerLiveVoiceActions,
  registerPlaybackClock,
  scheduleToolCall,
  sendLiveRealtimeText,
  setActiveCardIndex,
  setActiveStepIndex,
  setDockReservedBottomPx,
  setDockState,
  setInlinePanelVisible,
  syncIllustratorRoute,
  toggleDockPinned,
  triggerLiveShareCode,
  triggerLiveStartPttHold,
  triggerLiveStopPttHold,
  type PlaybackClockSnapshot,
} from './illustrator-bus';

function runIllustratorToolsTests() {
  // 1. Declarations: all 7 tools exist, are NON_BLOCKING, and contain no unsupported oneOf
  assert.equal(LIVE_ILLUSTRATOR_FUNCTION_DECLARATIONS.length, 7);
  const expectedNames = [
    'frame_block',
    'underline_excerpt',
    'highlight_code_lines',
    'clear_in_situ',
    'open_sketch_card',
    'advance_sketch_step',
    'close_sketch_card',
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

    // 2. Audio clock scheduling (triggerAt = max(currentTime, queueTailTime) - 0.12)
    let clock: PlaybackClockSnapshot = { state: 'running', currentTime: 2.0, queueTailTime: 5.0 };
    const unregisterClock = registerPlaybackClock(() => clock);
    syncIllustratorRoute('/cours/js/lecons/1');
    clearIllustratorCards();
    clearInSituGesture();

    const scheduled = scheduleToolCall({
      id: 'call-1',
      name: 'frame_block',
      args: { anchorId: 'blk-2', label: 'Bloc différé' },
    });
    assert.equal(scheduled.ok, true);
    // Not applied yet because triggerAt = 4.88 > 2.0
    assert.equal(getIllustratorBusSnapshot().activeInSitu, null);

    clock = { state: 'running', currentTime: 4.5, queueTailTime: 5.0 };
    flushRafOnce();
    assert.equal(getIllustratorBusSnapshot().activeInSitu, null);

    // At currentTime = 4.90 >= 4.88 -> applied!
    clock = { state: 'running', currentTime: 4.9, queueTailTime: 5.0 };
    flushRafOnce();
    assert.deepEqual(getIllustratorBusSnapshot().activeInSitu, {
      kind: 'frame_block',
      anchorId: 'blk-2',
      label: 'Bloc différé',
    });
    assert.equal(getIllustratorBusSnapshot().activeInSituId, 'call-1');

    // 3. Fallback when AudioContext is suspended (Safari/iOS) -> immediate execution
    clock = { state: 'suspended', currentTime: 0, queueTailTime: 8.5 };
    const suspendedCall = scheduleToolCall({
      id: 'call-suspended',
      name: 'frame_block',
      args: { anchorId: 'blk-3', label: 'Immédiat' },
    });
    assert.equal(suspendedCall.ok, true);
    assert.equal(getIllustratorBusSnapshot().activeInSituId, 'call-suspended');

    // 4. purgeScheduledGestures: partial by IDs + full barge-in purge
    clock = { state: 'running', currentTime: 1.0, queueTailTime: 6.0 };
    scheduleToolCall({
      id: 'pending-a',
      name: 'frame_block',
      args: { anchorId: 'blk-a' },
    });
    scheduleToolCall({
      id: 'pending-b',
      name: 'frame_block',
      args: { anchorId: 'blk-b' },
    });
    // Cancel pending-a and active call-suspended by ID
    purgeScheduledGestures(['pending-a', 'call-suspended']);
    assert.equal(getIllustratorBusSnapshot().activeInSitu, null);

    // Advance clock past 5.88 -> only pending-b fires!
    clock = { state: 'running', currentTime: 6.0, queueTailTime: 6.0 };
    flushRafOnce();
    assert.equal(getIllustratorBusSnapshot().activeInSituId, 'pending-b');

    // Full barge-in purge clears both queued and active in-situ highlight
    clock = { state: 'running', currentTime: 1.0, queueTailTime: 9.0 };
    scheduleToolCall({ id: 'pending-c', name: 'frame_block', args: { anchorId: 'blk-c' } });
    purgeScheduledGestures();
    assert.equal(getIllustratorBusSnapshot().activeInSitu, null);
    clock = { state: 'running', currentTime: 10.0, queueTailTime: 10.0 };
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
