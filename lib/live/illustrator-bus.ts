'use client';

import { useSyncExternalStore } from 'react';
import {
  parseIllustratorToolCall,
  type InSituGesturePayload,
  type ParsedIllustratorToolCall,
  type SketchCardPayload,
} from './illustrator-tools';

export type IllustratorDockState = 0 | 1 | 2;

export type IllustratorLivePhase =
  | 'idle'
  | 'connecting'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'error';

export interface PlaybackClockSnapshot {
  state: AudioContextState;
  currentTime: number;
  queueTailTime: number;
  outputLatencySec?: number;
  turnEpoch?: number;
  underrunShiftSec?: number;
  turnStartAudioTime?: number;
  turnAudioDurationSec?: number;
}

export interface MonacoHighlightState {
  top: number;
  left: number;
  width: number;
  height: number;
  filePath?: string;
  fileMismatch?: boolean;
}

export interface IllustratorSyncTelemetry {
  queueDepthMs: number;
  outputLatencyMs: number;
  lastTriggerDeltaMs: number | null;
  pendingCount: number;
  lastTargetStatus: string | null;
  underrunShiftMs: number;
  turnEpoch: number;
}

export interface IllustratorCardRecord {
  id: string;
  createdAt: number;
  card: SketchCardPayload;
}

export interface OffscreenTargetInfo {
  anchorId: string;
  label: string;
  direction: 'up' | 'down';
}

export interface IllustratorLiveActions {
  toggleMic?: () => void;
  startPttHold?: () => void;
  stopPttHold?: () => void;
  unlockAudio?: () => void;
  endSession?: () => void;
  sendRealtimeText?: (text: string) => void;
  shareCode?: () => void;
}

export interface ActiveLocationInfo {
  label: string;
  detail?: string;
  anchorId?: string;
  isCode?: boolean;
}

export interface IllustratorBusState {
  active: boolean;
  phase: IllustratorLivePhase;
  subtitle: string;
  micOpen: boolean;
  pttMode: boolean;
  remainingSec: number | null;
  audioSuspended: boolean;
  mediaError: string | null;
  hasShareCode: boolean;
  inlinePanelVisible: boolean;
  dockState: IllustratorDockState;
  pinned: boolean;
  cards: IllustratorCardRecord[];
  activeCardIndex: number;
  activeStepIndex: number;
  activeInSitu: InSituGesturePayload | null;
  activeInSituId: string | null;
  activeLocation: ActiveLocationInfo | null;
  monacoHighlight: MonacoHighlightState | null;
  offscreenTarget: OffscreenTargetInfo | null;
  dockReservedBottomPx: number;
  routeKey: string;
  syncTelemetry: IllustratorSyncTelemetry;
}

interface ScheduledGestureEntry {
  id: string;
  triggerAt: number;
  maxTriggerAt?: number;
  cuePhrase?: string;
  parsed: ParsedIllustratorToolCall;
  turnEpoch?: number;
  baseUnderrunShiftSec: number;
}

const STORAGE_PREFIX = 'learnity:illustrator-cards:v1:';
const MAX_CARDS_PER_ROUTE = 20;
const BARGE_IN_CARD_ROLLBACK_MS = 1_800;

function normalizeCueText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function matchesCuePhrase(spokenText: string, cuePhrase: string): boolean {
  const normCue = normalizeCueText(cuePhrase);
  if (!normCue) return true;
  const normSpoken = normalizeCueText(spokenText);
  if (!normSpoken) return false;
  if (normSpoken.includes(normCue)) return true;

  const cueWords = normCue.split(' ').filter((w) => w.length >= 2);
  if (cueWords.length === 0) return false;
  const spokenWordSet = new Set(normSpoken.split(' '));
  let matched = 0;
  for (const word of cueWords) {
    if (spokenWordSet.has(word)) matched += 1;
  }
  return matched / cueWords.length >= 0.7;
}

function extractCuePhrase(parsed: ParsedIllustratorToolCall): string | undefined {
  const direct = (parsed as { cuePhrase?: string }).cuePhrase;
  if (typeof direct === 'string' && direct.trim()) return direct.trim();
  if ('gesture' in parsed) {
    const gestureCue = (parsed.gesture as { cuePhrase?: string }).cuePhrase;
    if (typeof gestureCue === 'string' && gestureCue.trim()) return gestureCue.trim();
  }
  if ('card' in parsed) {
    const cardCue = (parsed.card as { cuePhrase?: string }).cuePhrase;
    if (typeof cardCue === 'string' && cardCue.trim()) return cardCue.trim();
  }
  return undefined;
}

function getCardStepCuePhrases(card: SketchCardPayload): Array<string | undefined> {
  if (card.kind === 'step_trace') {
    return card.steps.map((s) => (s as { cuePhrase?: string }).cuePhrase);
  }
  if (card.kind === 'sketch_flow') {
    return card.nodes.map((n) => (n as { cuePhrase?: string }).cuePhrase);
  }
  return card.highlights.map((h) => (h as { cuePhrase?: string }).cuePhrase);
}

function sliceToWordBoundary(fullText: string, progress: number): string {
  const trimmed = fullText.trim();
  if (!trimmed || progress <= 0) return '';
  if (progress >= 1) return trimmed;
  const rawIndex = Math.floor(trimmed.length * progress);
  if (rawIndex <= 0) return '';
  if (rawIndex >= trimmed.length) return trimmed;
  const nextSpace = trimmed.indexOf(' ', rawIndex);
  if (nextSpace === -1) return trimmed;
  return trimmed.slice(0, nextSpace).trimEnd();
}

function getGestureLeadSec(name: ParsedIllustratorToolCall['name']): number {
  switch (name) {
    case 'point_at':
      return 0.22;
    case 'frame_block':
    case 'underline_excerpt':
    case 'highlight_code_lines':
      return 0.24;
    case 'open_sketch_card':
    case 'advance_sketch_step':
      return 0.15;
    case 'clear_focus':
    case 'clear_in_situ':
    case 'close_sketch_card':
      return 0.05;
  }
}

function getMinGestureGapSec(name: ParsedIllustratorToolCall['name']): number {
  switch (name) {
    case 'clear_focus':
    case 'clear_in_situ':
    case 'close_sketch_card':
      return 0;
    case 'point_at':
      return 0.45;
    case 'advance_sketch_step':
      return 1.2;
    case 'frame_block':
    case 'underline_excerpt':
    case 'highlight_code_lines':
    case 'open_sketch_card':
      return 0.65;
  }
}

function getAudibleNow(clock: PlaybackClockSnapshot): number {
  const latency =
    typeof clock.outputLatencySec === 'number' && Number.isFinite(clock.outputLatencySec)
      ? Math.max(0, clock.outputLatencySec)
      : 0;
  return Math.max(0, clock.currentTime - latency);
}

function getEffectiveTriggerAt(
  entry: ScheduledGestureEntry,
  clock: PlaybackClockSnapshot
): number {
  const sameTurn =
    entry.turnEpoch === undefined ||
    clock.turnEpoch === undefined ||
    entry.turnEpoch === clock.turnEpoch;
  if (!sameTurn) return entry.triggerAt;
  const currentShift =
    typeof clock.underrunShiftSec === 'number' && Number.isFinite(clock.underrunShiftSec)
      ? Math.max(0, clock.underrunShiftSec)
      : 0;
  const delta = Math.max(0, currentShift - entry.baseUnderrunShiftSec);
  return entry.triggerAt + delta;
}

const DEFAULT_SYNC_TELEMETRY: IllustratorSyncTelemetry = {
  queueDepthMs: 0,
  outputLatencyMs: 0,
  lastTriggerDeltaMs: null,
  pendingCount: 0,
  lastTargetStatus: null,
  underrunShiftMs: 0,
  turnEpoch: 0,
};

const SERVER_SNAPSHOT: IllustratorBusState = {
  active: false,
  phase: 'idle',
  subtitle: '',
  micOpen: false,
  pttMode: false,
  remainingSec: null,
  audioSuspended: false,
  mediaError: null,
  hasShareCode: false,
  inlinePanelVisible: false,
  dockState: 0,
  pinned: false,
  cards: [],
  activeCardIndex: 0,
  activeStepIndex: 0,
  activeInSitu: null,
  activeInSituId: null,
  activeLocation: null,
  monacoHighlight: null,
  offscreenTarget: null,
  dockReservedBottomPx: 0,
  routeKey: '',
  syncTelemetry: DEFAULT_SYNC_TELEMETRY,
};

let state: IllustratorBusState = { ...SERVER_SNAPSHOT };
const listeners = new Set<() => void>();
let liveActions: IllustratorLiveActions | null = null;
let focusScrollAction: (() => void) | null = null;
let playbackClockGetter: (() => PlaybackClockSnapshot | null) | null = null;
let scheduledQueue: ScheduledGestureEntry[] = [];
let rafId: number | null = null;
let fallbackTimerId: number | null = null;
let idCounter = 0;
let lastAppliedAtSec: number | null = null;
let lastAppliedTurnEpoch: number | undefined = undefined;
let lastOpenedCardMeta: { turnEpoch: number | null; openedAtMs: number } | null = null;
let turnTranscriptText = '';
let turnTranscriptEpoch: number | undefined = undefined;
let userManuallySelectedStep = false;

function computeEstimatedSpokenText(clock: PlaybackClockSnapshot | null): string {
  const fullText = turnTranscriptText.trim();
  if (!fullText) return '';
  if (!clock || clock.state === 'closed') return fullText;
  const audibleNow = getAudibleNow(clock);
  const turnStart =
    typeof clock.turnStartAudioTime === 'number' && Number.isFinite(clock.turnStartAudioTime)
      ? clock.turnStartAudioTime
      : 0;
  const turnDuration =
    typeof clock.turnAudioDurationSec === 'number' && Number.isFinite(clock.turnAudioDurationSec)
      ? Math.max(0, clock.turnAudioDurationSec)
      : 0;
  if (turnStart <= 0) {
    return clock.queueTailTime > audibleNow ? '' : fullText;
  }
  const estimatedTotalDuration = Math.max(turnDuration, fullText.length / 15, 0.25);
  const elapsed = Math.max(0, audibleNow - turnStart);
  const progress = Math.max(0, Math.min(1, elapsed / estimatedTotalDuration));
  return sliceToWordBoundary(fullText, progress);
}

function syncSpeechProgressEffects(estimatedSpoken: string): void {
  if (estimatedSpoken) {
    updateState((prev) =>
      prev.subtitle === estimatedSpoken ? prev : { ...prev, subtitle: estimatedSpoken }
    );
  }

  if (!estimatedSpoken || userManuallySelectedStep || state.dockState === 0) return;
  const currentRecord = state.cards[state.activeCardIndex];
  if (!currentRecord) return;

  const stepCues = getCardStepCuePhrases(currentRecord.card);
  let targetStep = state.activeStepIndex;
  for (let i = state.activeStepIndex + 1; i < stepCues.length; i += 1) {
    const cue = stepCues[i];
    if (cue && matchesCuePhrase(estimatedSpoken, cue)) {
      targetStep = i;
    }
  }
  if (targetStep > state.activeStepIndex) {
    updateState((prev) =>
      prev.activeStepIndex === targetStep ? prev : { ...prev, activeStepIndex: targetStep }
    );
  }
}

function nextId(prefix: string): string {
  idCounter += 1;
  return `${prefix}-${Date.now()}-${idCounter}`;
}

function emit(): void {
  for (const listener of listeners) {
    listener();
  }
}

function updateState(updater: (prev: IllustratorBusState) => IllustratorBusState): void {
  const next = updater(state);
  if (next === state) return;
  state = next;
  emit();
}

function readCardsFromStorage(routeKey: string): IllustratorCardRecord[] {
  if (typeof window === 'undefined' || !routeKey) return [];
  try {
    const raw = window.sessionStorage.getItem(`${STORAGE_PREFIX}${routeKey}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is IllustratorCardRecord =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof (item as IllustratorCardRecord).id === 'string' &&
          typeof (item as IllustratorCardRecord).createdAt === 'number' &&
          Boolean((item as IllustratorCardRecord).card)
      )
      .slice(-MAX_CARDS_PER_ROUTE);
  } catch {
    return [];
  }
}

function writeCardsToStorage(routeKey: string, cards: IllustratorCardRecord[]): void {
  if (typeof window === 'undefined' || !routeKey) return;
  try {
    if (cards.length === 0) {
      window.sessionStorage.removeItem(`${STORAGE_PREFIX}${routeKey}`);
    } else {
      window.sessionStorage.setItem(
        `${STORAGE_PREFIX}${routeKey}`,
        JSON.stringify(cards.slice(-MAX_CARDS_PER_ROUTE))
      );
    }
  } catch {
    // Ignore sessionStorage quota or privacy mode errors
  }
}

function getCurrentRouteKey(): string {
  if (state.routeKey) return state.routeKey;
  if (typeof window !== 'undefined') return window.location.pathname || '/';
  return '';
}

function stopSchedulerLoop(): void {
  if (rafId !== null && typeof window !== 'undefined') {
    window.cancelAnimationFrame(rafId);
    rafId = null;
  }
  if (fallbackTimerId !== null && typeof window !== 'undefined') {
    window.clearTimeout(fallbackTimerId);
    fallbackTimerId = null;
  }
}

function updateSyncTelemetry(patch: Partial<IllustratorSyncTelemetry>): void {
  updateState((prev) => {
    const cur = prev.syncTelemetry;
    const next: IllustratorSyncTelemetry = { ...cur, ...patch };
    if (
      cur.queueDepthMs === next.queueDepthMs &&
      cur.outputLatencyMs === next.outputLatencyMs &&
      cur.lastTriggerDeltaMs === next.lastTriggerDeltaMs &&
      cur.pendingCount === next.pendingCount &&
      cur.lastTargetStatus === next.lastTargetStatus &&
      cur.underrunShiftMs === next.underrunShiftMs &&
      cur.turnEpoch === next.turnEpoch
    ) {
      return prev;
    }
    return { ...prev, syncTelemetry: next };
  });
}

function syncClockTelemetry(
  clock: PlaybackClockSnapshot | null,
  extra?: Partial<IllustratorSyncTelemetry>
): void {
  if (!clock || clock.state === 'closed') {
    updateSyncTelemetry({
      pendingCount: scheduledQueue.length,
      ...extra,
    });
    return;
  }
  const audibleNow = getAudibleNow(clock);
  updateSyncTelemetry({
    queueDepthMs: Math.max(0, Math.round((clock.queueTailTime - audibleNow) * 1000)),
    outputLatencyMs: Math.round((clock.outputLatencySec ?? 0) * 1000),
    pendingCount: scheduledQueue.length,
    underrunShiftMs: Math.round((clock.underrunShiftSec ?? 0) * 1000),
    turnEpoch: clock.turnEpoch ?? 0,
    ...extra,
  });
}

function applyParsedToolCall(
  parsed: ParsedIllustratorToolCall,
  callId?: string,
  meta?: { turnEpoch?: number; appliedAtSec?: number }
): void {
  if (getMinGestureGapSec(parsed.name) > 0 && meta?.appliedAtSec !== undefined) {
    lastAppliedAtSec = meta.appliedAtSec;
    lastAppliedTurnEpoch = meta.turnEpoch;
  }

  switch (parsed.name) {
    case 'point_at':
    case 'frame_block':
    case 'underline_excerpt':
    case 'highlight_code_lines': {
      const gestureId = callId || nextId('insitu');
      const fallbackLocation: ActiveLocationInfo =
        parsed.name === 'highlight_code_lines'
          ? {
              label:
                parsed.gesture.filePath ||
                parsed.gesture.label ||
                'Éditeur de code',
              detail:
                parsed.gesture.startLine === parsed.gesture.endLine
                  ? `Ligne ${parsed.gesture.startLine}`
                  : `Lignes ${parsed.gesture.startLine}–${parsed.gesture.endLine}`,
              isCode: true,
            }
          : {
              label: parsed.gesture.label || parsed.gesture.anchorId,
              anchorId: parsed.gesture.anchorId,
            };
      updateState((prev) => ({
        ...prev,
        activeInSitu: parsed.gesture,
        activeInSituId: gestureId,
        activeLocation: fallbackLocation,
        monacoHighlight: parsed.name === 'highlight_code_lines' ? prev.monacoHighlight : null,
        offscreenTarget: null,
        // Mutual exclusion: collapse dock to pill when not pinned
        dockState: prev.pinned ? prev.dockState : 0,
      }));
      return;
    }

    case 'clear_focus': {
      updateState((prev) => {
        const shouldCollapse = !prev.pinned && prev.dockState !== 0;
        if (
          !prev.activeInSitu &&
          !prev.offscreenTarget &&
          !prev.monacoHighlight &&
          !prev.activeLocation &&
          !shouldCollapse
        ) {
          return prev;
        }
        return {
          ...prev,
          activeInSitu: null,
          activeInSituId: null,
          activeLocation: null,
          monacoHighlight: null,
          offscreenTarget: null,
          ...(shouldCollapse ? { dockState: 0 as IllustratorDockState } : {}),
        };
      });
      return;
    }

    case 'clear_in_situ': {
      updateState((prev) => {
        if (!prev.activeInSitu && !prev.offscreenTarget && !prev.monacoHighlight && !prev.activeLocation) return prev;
        return {
          ...prev,
          activeInSitu: null,
          activeInSituId: null,
          activeLocation: null,
          monacoHighlight: null,
          offscreenTarget: null,
        };
      });
      return;
    }

    case 'open_sketch_card': {
      const routeKey = getCurrentRouteKey();
      const record: IllustratorCardRecord = {
        id: callId || nextId('card'),
        createdAt: Date.now(),
        card: parsed.card,
      };
      lastOpenedCardMeta = {
        turnEpoch: meta?.turnEpoch ?? null,
        openedAtMs: record.createdAt,
      };
      userManuallySelectedStep = false;
      updateState((prev) => {
        const nextCards = [...prev.cards, record].slice(-MAX_CARDS_PER_ROUTE);
        writeCardsToStorage(routeKey, nextCards);
        return {
          ...prev,
          routeKey,
          // Mutual exclusion: opening a sketch card clears any in-situ highlight
          activeInSitu: null,
          activeInSituId: null,
          activeLocation: null,
          monacoHighlight: null,
          offscreenTarget: null,
          cards: nextCards,
          activeCardIndex: nextCards.length - 1,
          activeStepIndex: 0,
          dockState: prev.dockState === 2 ? 2 : 1,
        };
      });
      return;
    }

    case 'advance_sketch_step': {
      updateState((prev) => {
        const currentRecord = prev.cards[prev.activeCardIndex];
        if (!currentRecord) return prev;
        const maxStep =
          currentRecord.card.kind === 'step_trace'
            ? Math.max(0, currentRecord.card.steps.length - 1)
            : currentRecord.card.kind === 'sketch_flow'
              ? Math.max(0, currentRecord.card.nodes.length - 1)
              : Math.max(0, currentRecord.card.highlights.length - 1);
        const clamped = Math.max(0, Math.min(maxStep, parsed.stepIndex));
        return {
          ...prev,
          activeStepIndex: clamped,
          dockState: prev.dockState === 0 ? 1 : prev.dockState,
        };
      });
      return;
    }

    case 'close_sketch_card': {
      updateState((prev) => {
        if (prev.dockState === 0) return prev;
        return {
          ...prev,
          dockState: 0,
        };
      });
      return;
    }
  }
}

function flushDueGestures(): void {
  const hasActiveTranscript = turnTranscriptText.trim().length > 0;
  if (scheduledQueue.length === 0 && !hasActiveTranscript) {
    stopSchedulerLoop();
    return;
  }

  const clock = playbackClockGetter ? playbackClockGetter() : null;
  if (!clock || clock.state === 'closed') {
    const pending = scheduledQueue;
    scheduledQueue = [];
    stopSchedulerLoop();
    if (hasActiveTranscript) {
      syncSpeechProgressEffects(turnTranscriptText.trim());
    }
    for (const entry of pending) {
      applyParsedToolCall(entry.parsed, entry.id, { turnEpoch: entry.turnEpoch });
    }
    return;
  }

  // Hold scheduled gestures and transcript pacing while AudioContext is suspended
  if (clock.state === 'suspended') {
    scheduleNextTick();
    return;
  }

  const audibleNow = getAudibleNow(clock);
  const estimatedSpoken = hasActiveTranscript ? computeEstimatedSpokenText(clock) : '';
  if (hasActiveTranscript) {
    syncSpeechProgressEffects(estimatedSpoken);
  }

  const due: ScheduledGestureEntry[] = [];
  const remaining: ScheduledGestureEntry[] = [];
  for (const entry of scheduledQueue) {
    const effectiveTriggerAt = getEffectiveTriggerAt(entry, clock);
    if (entry.cuePhrase) {
      const shiftDelta = effectiveTriggerAt - entry.triggerAt;
      const effectiveMaxTriggerAt = (entry.maxTriggerAt ?? entry.triggerAt) + shiftDelta;
      const cueMatched = Boolean(estimatedSpoken) && matchesCuePhrase(estimatedSpoken, entry.cuePhrase);
      const minGap = getMinGestureGapSec(entry.parsed.name);
      const dwellReady =
        minGap <= 0 ||
        lastAppliedAtSec === null ||
        entry.turnEpoch !== lastAppliedTurnEpoch ||
        audibleNow >= lastAppliedAtSec + minGap;
      if ((cueMatched && dwellReady) || audibleNow >= effectiveMaxTriggerAt) {
        due.push(entry);
      } else {
        remaining.push(entry);
      }
    } else if (audibleNow >= effectiveTriggerAt) {
      due.push(entry);
    } else {
      remaining.push(entry);
    }
  }

  scheduledQueue = remaining;
  let lastTriggerDeltaMs: number | undefined;
  for (const entry of due) {
    const effectiveTriggerAt = getEffectiveTriggerAt(entry, clock);
    lastTriggerDeltaMs = Math.round((audibleNow - effectiveTriggerAt) * 1000);
    applyParsedToolCall(entry.parsed, entry.id, {
      turnEpoch: entry.turnEpoch,
      appliedAtSec: audibleNow,
    });
  }
  if (due.length > 0) {
    syncClockTelemetry(clock, {
      ...(lastTriggerDeltaMs !== undefined ? { lastTriggerDeltaMs } : {}),
    });
  }

  const transcriptStillPacing =
    hasActiveTranscript && estimatedSpoken.length < turnTranscriptText.trim().length;
  if (scheduledQueue.length === 0 && !transcriptStillPacing) {
    stopSchedulerLoop();
    return;
  }

  scheduleNextTick();
}

function scheduleNextTick(): void {
  if (typeof window === 'undefined') return;
  if (rafId !== null || fallbackTimerId !== null) return;

  if (typeof document !== 'undefined' && document.hidden) {
    fallbackTimerId = window.setTimeout(() => {
      fallbackTimerId = null;
      flushDueGestures();
    }, 60);
    return;
  }

  rafId = window.requestAnimationFrame(() => {
    rafId = null;
    flushDueGestures();
  });
}

export function subscribeIllustratorBus(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getIllustratorBusSnapshot(): IllustratorBusState {
  return state;
}

export function getIllustratorBusServerSnapshot(): IllustratorBusState {
  return SERVER_SNAPSHOT;
}

export function useIllustratorBus(): IllustratorBusState {
  return useSyncExternalStore(
    subscribeIllustratorBus,
    getIllustratorBusSnapshot,
    getIllustratorBusServerSnapshot
  );
}

export function syncIllustratorRoute(routeKey: string): void {
  const normalized = routeKey.trim() || '/';
  if (state.routeKey === normalized) return;
  const restoredCards = readCardsFromStorage(normalized);
  scheduledQueue = [];
  lastAppliedAtSec = null;
  lastAppliedTurnEpoch = undefined;
  lastOpenedCardMeta = null;
  turnTranscriptText = '';
  turnTranscriptEpoch = undefined;
  userManuallySelectedStep = false;
  stopSchedulerLoop();
  updateState((prev) => ({
    ...prev,
    routeKey: normalized,
    cards: restoredCards,
    activeCardIndex: Math.max(0, restoredCards.length - 1),
    activeStepIndex: 0,
    activeInSitu: null,
    activeInSituId: null,
    activeLocation: null,
    monacoHighlight: null,
    offscreenTarget: null,
    dockState: restoredCards.length > 0 && prev.pinned ? prev.dockState : 0,
    syncTelemetry: DEFAULT_SYNC_TELEMETRY,
  }));
}

export function publishLiveVoiceState(
  patch: Partial<
    Pick<
      IllustratorBusState,
      | 'active'
      | 'phase'
      | 'subtitle'
      | 'micOpen'
      | 'pttMode'
      | 'remainingSec'
      | 'audioSuspended'
      | 'mediaError'
    >
  >
): void {
  updateState((prev) => {
    const nextActive = patch.active ?? prev.active;
    const clearedSessionExtras =
      prev.active && !nextActive
        ? {
            activeInSitu: null,
            activeInSituId: null,
            activeLocation: null,
            monacoHighlight: null,
            offscreenTarget: null,
            syncTelemetry: DEFAULT_SYNC_TELEMETRY,
          }
        : {};
    if (prev.active && !nextActive) {
      scheduledQueue = [];
      lastAppliedAtSec = null;
      lastAppliedTurnEpoch = undefined;
      lastOpenedCardMeta = null;
      turnTranscriptText = '';
      turnTranscriptEpoch = undefined;
      userManuallySelectedStep = false;
      stopSchedulerLoop();
    }
    return {
      ...prev,
      ...patch,
      ...clearedSessionExtras,
    };
  });
}

export function registerLiveVoiceActions(
  actions: IllustratorLiveActions | null
): () => void {
  liveActions = actions;
  const nextHasShareCode = Boolean(actions?.shareCode);
  updateState((prev) =>
    prev.hasShareCode === nextHasShareCode
      ? prev
      : { ...prev, hasShareCode: nextHasShareCode }
  );
  return () => {
    if (liveActions === actions) {
      liveActions = null;
      updateState((prev) =>
        prev.hasShareCode ? { ...prev, hasShareCode: false } : prev
      );
    }
  };
}

export function triggerLiveToggleMic(): void {
  liveActions?.toggleMic?.();
}

export function triggerLiveStartPttHold(): void {
  liveActions?.startPttHold?.();
}

export function triggerLiveStopPttHold(): void {
  liveActions?.stopPttHold?.();
}

export function triggerLiveUnlockAudio(): void {
  liveActions?.unlockAudio?.();
}

export function triggerLiveEndSession(): void {
  liveActions?.endSession?.();
}

export function triggerLiveShareCode(): void {
  liveActions?.shareCode?.();
}

export function setInlinePanelVisible(visible: boolean): void {
  updateState((prev) =>
    prev.inlinePanelVisible === visible
      ? prev
      : { ...prev, inlinePanelVisible: visible }
  );
}

export function dispatchIllustratorToolDirect(
  name: string,
  args?: unknown
): { ok: boolean; parsed: ParsedIllustratorToolCall | null } {
  const parsed = parseIllustratorToolCall(name, args ?? {});
  if (!parsed) {
    return { ok: false, parsed: null };
  }
  applyParsedToolCall(parsed, nextId('demo'));
  return { ok: true, parsed };
}

export function sendLiveRealtimeText(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || !liveActions?.sendRealtimeText) return false;
  liveActions.sendRealtimeText(trimmed);
  return true;
}

export function registerPlaybackClock(
  getter: (() => PlaybackClockSnapshot | null) | null
): () => void {
  playbackClockGetter = getter;
  return () => {
    if (playbackClockGetter === getter) {
      playbackClockGetter = null;
    }
  };
}

export function notifyPlaybackClockStateChange(): void {
  if (scheduledQueue.length > 0 || turnTranscriptText.trim().length > 0) {
    flushDueGestures();
  }
}

export function setLiveSubtitle(subtitle: string): void {
  updateState((prev) => (prev.subtitle === subtitle ? prev : { ...prev, subtitle }));
}

export function recordTargetValidationStatus(status: string): void {
  const clock = playbackClockGetter ? playbackClockGetter() : null;
  syncClockTelemetry(clock, { lastTargetStatus: status });
}

export function resetTurnTranscript(turnEpoch?: number): void {
  turnTranscriptText = '';
  turnTranscriptEpoch = turnEpoch;
}

export function pushOutputTranscriptChunk(text: string, turnEpoch?: number): void {
  const cleaned = text.trim();
  if (!cleaned) return;
  if (
    turnEpoch !== undefined &&
    turnTranscriptEpoch !== undefined &&
    turnEpoch !== turnTranscriptEpoch
  ) {
    turnTranscriptText = '';
  }
  if (turnEpoch !== undefined) {
    turnTranscriptEpoch = turnEpoch;
  }

  if (!turnTranscriptText) {
    turnTranscriptText = cleaned;
  } else {
    const needsSpace =
      !/[\s(\['’]$/.test(turnTranscriptText) && !/^[.,!?;:)\]]/.test(cleaned);
    turnTranscriptText = `${turnTranscriptText}${needsSpace ? ' ' : ''}${cleaned}`.trim();
  }

  const clock = playbackClockGetter ? playbackClockGetter() : null;
  if (!clock || clock.state === 'closed') {
    syncSpeechProgressEffects(turnTranscriptText);
    return;
  }
  if (clock.state === 'suspended') {
    scheduleNextTick();
    return;
  }

  flushDueGestures();
}

export function scheduleToolCall(call: {
  id?: string;
  name?: string;
  args?: unknown;
  turnEpoch?: number;
}): { ok: boolean; parsed: ParsedIllustratorToolCall | null } {
  const parsed = parseIllustratorToolCall(call.name, call.args);
  if (!parsed) {
    return { ok: false, parsed: null };
  }

  const callId = call.id || nextId('tool');
  const clock = playbackClockGetter ? playbackClockGetter() : null;
  const turnEpoch = call.turnEpoch ?? clock?.turnEpoch;

  if (!clock || clock.state === 'closed') {
    applyParsedToolCall(parsed, callId, { turnEpoch });
    return { ok: true, parsed };
  }

  const audibleNow = getAudibleNow(clock);
  const leadSec = getGestureLeadSec(parsed.name);
  const minGapSec = getMinGestureGapSec(parsed.name);
  const cuePhrase = extractCuePhrase(parsed);
  const baseUnderrunShiftSec =
    typeof clock.underrunShiftSec === 'number' && Number.isFinite(clock.underrunShiftSec)
      ? Math.max(0, clock.underrunShiftSec)
      : 0;

  let triggerAt = Math.max(audibleNow, clock.queueTailTime) - leadSec;

  if (minGapSec > 0) {
    let prevAnchorTime: number | null = null;
    for (let i = scheduledQueue.length - 1; i >= 0; i -= 1) {
      const candidate = scheduledQueue[i];
      if (getMinGestureGapSec(candidate.parsed.name) > 0) {
        prevAnchorTime = getEffectiveTriggerAt(candidate, clock);
        break;
      }
    }
    if (
      prevAnchorTime === null &&
      lastAppliedAtSec !== null &&
      (turnEpoch === undefined ||
        lastAppliedTurnEpoch === undefined ||
        turnEpoch === lastAppliedTurnEpoch)
    ) {
      prevAnchorTime = lastAppliedAtSec;
    }
    if (prevAnchorTime !== null) {
      triggerAt = Math.max(triggerAt, prevAnchorTime + minGapSec);
    }
  }

  // When a cuePhrase tool call arrives right before audio chunks start streaming
  // (queueTailTime <= audibleNow), give it a 1.2s cue window instead of firing immediately.
  const maxTriggerAt = cuePhrase
    ? clock.queueTailTime <= audibleNow + 0.05
      ? audibleNow + 1.2
      : Math.max(triggerAt, clock.queueTailTime)
    : undefined;

  // While AudioContext is suspended, queue without firing so visuals stay synced until resume
  if (clock.state === 'suspended') {
    scheduledQueue.push({
      id: callId,
      triggerAt,
      ...(maxTriggerAt !== undefined ? { maxTriggerAt } : {}),
      ...(cuePhrase ? { cuePhrase } : {}),
      parsed,
      turnEpoch,
      baseUnderrunShiftSec,
    });
    syncClockTelemetry(clock);
    scheduleNextTick();
    return { ok: true, parsed };
  }

  if (cuePhrase) {
    const estimatedSpoken = computeEstimatedSpokenText(clock);
    const dwellReady =
      minGapSec <= 0 ||
      lastAppliedAtSec === null ||
      turnEpoch !== lastAppliedTurnEpoch ||
      audibleNow >= lastAppliedAtSec + minGapSec;
    if (estimatedSpoken && matchesCuePhrase(estimatedSpoken, cuePhrase) && dwellReady) {
      applyParsedToolCall(parsed, callId, { turnEpoch, appliedAtSec: audibleNow });
      syncClockTelemetry(clock, {
        lastTriggerDeltaMs: Math.round((audibleNow - triggerAt) * 1000),
      });
      return { ok: true, parsed };
    }
    scheduledQueue.push({
      id: callId,
      triggerAt,
      maxTriggerAt,
      cuePhrase,
      parsed,
      turnEpoch,
      baseUnderrunShiftSec,
    });
    syncClockTelemetry(clock);
    scheduleNextTick();
    return { ok: true, parsed };
  }

  if (triggerAt <= audibleNow + 0.02) {
    applyParsedToolCall(parsed, callId, { turnEpoch, appliedAtSec: audibleNow });
    syncClockTelemetry(clock, {
      lastTriggerDeltaMs: Math.round((audibleNow - triggerAt) * 1000),
    });
    return { ok: true, parsed };
  }

  scheduledQueue.push({
    id: callId,
    triggerAt,
    parsed,
    turnEpoch,
    baseUnderrunShiftSec,
  });
  syncClockTelemetry(clock);
  scheduleNextTick();
  return { ok: true, parsed };
}

export function flushTurnCompleteGestures(turnEpoch?: number): void {
  const hasActiveTranscript = turnTranscriptText.trim().length > 0;
  if (scheduledQueue.length === 0 && !hasActiveTranscript) return;

  const clock = playbackClockGetter ? playbackClockGetter() : null;
  if (clock && clock.state === 'suspended') return;

  const audioFinished =
    !clock ||
    clock.state === 'closed' ||
    getAudibleNow(clock) >= clock.queueTailTime - 0.05;
  if (!audioFinished) return;

  if (hasActiveTranscript) {
    syncSpeechProgressEffects(turnTranscriptText.trim());
  }

  const audibleNow = clock && clock.state === 'running' ? getAudibleNow(clock) : undefined;
  const toFlush: ScheduledGestureEntry[] = [];
  const remaining: ScheduledGestureEntry[] = [];

  for (const entry of scheduledQueue) {
    const matchesTurn =
      turnEpoch === undefined ||
      entry.turnEpoch === undefined ||
      entry.turnEpoch === turnEpoch;
    if (matchesTurn) {
      toFlush.push(entry);
    } else {
      remaining.push(entry);
    }
  }

  scheduledQueue = remaining;
  if (scheduledQueue.length === 0) {
    stopSchedulerLoop();
  }
  let lastTriggerDeltaMs: number | undefined;
  for (const entry of toFlush) {
    if (clock && audibleNow !== undefined) {
      lastTriggerDeltaMs = Math.round(
        (audibleNow - getEffectiveTriggerAt(entry, clock)) * 1000
      );
    }
    applyParsedToolCall(entry.parsed, entry.id, {
      turnEpoch: entry.turnEpoch,
      appliedAtSec: audibleNow,
    });
  }
  if (toFlush.length > 0) {
    syncClockTelemetry(clock, {
      ...(lastTriggerDeltaMs !== undefined ? { lastTriggerDeltaMs } : {}),
    });
  }
}

export function purgeScheduledGestures(
  idsOrOptions?:
    | string[]
    | {
        ids?: string[];
        isBargeIn?: boolean;
        turnEpoch?: number;
      }
): void {
  const ids = Array.isArray(idsOrOptions) ? idsOrOptions : idsOrOptions?.ids;
  const isBargeIn = Array.isArray(idsOrOptions) ? false : Boolean(idsOrOptions?.isBargeIn);
  const turnEpoch = Array.isArray(idsOrOptions) ? undefined : idsOrOptions?.turnEpoch;

  if (ids && ids.length > 0) {
    const idSet = new Set(ids);
    scheduledQueue = scheduledQueue.filter((entry) => !idSet.has(entry.id));
    if (scheduledQueue.length === 0) {
      stopSchedulerLoop();
    }
    if (state.activeInSituId && idSet.has(state.activeInSituId)) {
      updateState((prev) => ({
        ...prev,
        activeInSitu: null,
        activeInSituId: null,
        activeLocation: null,
        monacoHighlight: null,
        offscreenTarget: null,
      }));
    }
    return;
  }

  // Full barge-in purge: drop all pending gestures and fade/clear active in-situ highlight
  scheduledQueue = [];
  lastAppliedAtSec = null;
  lastAppliedTurnEpoch = undefined;
  turnTranscriptText = '';
  turnTranscriptEpoch = undefined;
  stopSchedulerLoop();

  const shouldCollapseInterruptedCard =
    isBargeIn &&
    lastOpenedCardMeta !== null &&
    Date.now() - lastOpenedCardMeta.openedAtMs < BARGE_IN_CARD_ROLLBACK_MS &&
    (turnEpoch === undefined ||
      lastOpenedCardMeta.turnEpoch === null ||
      lastOpenedCardMeta.turnEpoch === turnEpoch);

  if (shouldCollapseInterruptedCard) {
    lastOpenedCardMeta = null;
  }

  updateState((prev) => {
    const collapseDock = shouldCollapseInterruptedCard && !prev.pinned && prev.dockState !== 0;
    if (
      !prev.activeInSitu &&
      !prev.offscreenTarget &&
      !prev.monacoHighlight &&
      !prev.activeLocation &&
      !collapseDock
    ) {
      return prev;
    }
    return {
      ...prev,
      activeInSitu: null,
      activeInSituId: null,
      activeLocation: null,
      monacoHighlight: null,
      offscreenTarget: null,
      ...(collapseDock ? { dockState: 0 as IllustratorDockState } : {}),
    };
  });
  syncClockTelemetry(playbackClockGetter ? playbackClockGetter() : null);
}

export function setDockState(next: IllustratorDockState): void {
  updateState((prev) => (prev.dockState === next ? prev : { ...prev, dockState: next }));
}

export function toggleDockPinned(next?: boolean): void {
  updateState((prev) => {
    const pinned = typeof next === 'boolean' ? next : !prev.pinned;
    return prev.pinned === pinned ? prev : { ...prev, pinned };
  });
}

export function setActiveCardIndex(index: number): void {
  userManuallySelectedStep = false;
  updateState((prev) => {
    if (prev.cards.length === 0) return prev;
    const clamped = Math.max(0, Math.min(prev.cards.length - 1, index));
    if (clamped === prev.activeCardIndex) return prev;
    return {
      ...prev,
      activeCardIndex: clamped,
      activeStepIndex: 0,
    };
  });
}

export function setActiveStepIndex(index: number): void {
  userManuallySelectedStep = true;
  updateState((prev) => {
    const clamped = Math.max(0, index);
    if (clamped === prev.activeStepIndex) return prev;
    return { ...prev, activeStepIndex: clamped };
  });
}

export function clearIllustratorCards(): void {
  const routeKey = getCurrentRouteKey();
  writeCardsToStorage(routeKey, []);
  updateState((prev) => ({
    ...prev,
    cards: [],
    activeCardIndex: 0,
    activeStepIndex: 0,
    dockState: 0,
  }));
}

export function clearInSituGesture(): void {
  updateState((prev) => {
    if (!prev.activeInSitu && !prev.offscreenTarget && !prev.monacoHighlight && !prev.activeLocation) return prev;
    return {
      ...prev,
      activeInSitu: null,
      activeInSituId: null,
      activeLocation: null,
      monacoHighlight: null,
      offscreenTarget: null,
    };
  });
}

export function setActiveLocation(next: ActiveLocationInfo | null): void {
  updateState((prev) => {
    const cur = prev.activeLocation;
    if (cur === next) return prev;
    if (
      cur &&
      next &&
      cur.label === next.label &&
      cur.detail === next.detail &&
      cur.anchorId === next.anchorId &&
      cur.isCode === next.isCode
    ) {
      return prev;
    }
    return { ...prev, activeLocation: next };
  });
}

export function registerFocusScrollAction(action: (() => void) | null): () => void {
  focusScrollAction = action;
  return () => {
    if (focusScrollAction === action) {
      focusScrollAction = null;
    }
  };
}

export function triggerScrollToActiveFocus(): void {
  focusScrollAction?.();
}

export function setMonacoHighlightState(next: MonacoHighlightState | null): void {
  updateState((prev) => {
    const cur = prev.monacoHighlight;
    if (cur === next) return prev;
    if (
      cur &&
      next &&
      cur.top === next.top &&
      cur.left === next.left &&
      cur.width === next.width &&
      cur.height === next.height &&
      cur.filePath === next.filePath &&
      cur.fileMismatch === next.fileMismatch
    ) {
      return prev;
    }
    return { ...prev, monacoHighlight: next };
  });
}

export function setOffscreenTarget(target: OffscreenTargetInfo | null): void {
  updateState((prev) => {
    if (
      prev.offscreenTarget?.anchorId === target?.anchorId &&
      prev.offscreenTarget?.direction === target?.direction &&
      prev.offscreenTarget?.label === target?.label
    ) {
      return prev;
    }
    return { ...prev, offscreenTarget: target };
  });
}

export function setDockReservedBottomPx(px: number): void {
  const safePx = Number.isFinite(px) ? Math.max(0, Math.round(px)) : 0;
  updateState((prev) =>
    prev.dockReservedBottomPx === safePx
      ? prev
      : { ...prev, dockReservedBottomPx: safePx }
  );
}

export function getDockReservedBottomPx(): number {
  return state.dockReservedBottomPx;
}
