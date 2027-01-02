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
  offscreenTarget: OffscreenTargetInfo | null;
  dockReservedBottomPx: number;
  routeKey: string;
}

interface ScheduledGestureEntry {
  id: string;
  triggerAt: number;
  parsed: ParsedIllustratorToolCall;
}

const STORAGE_PREFIX = 'learnity:illustrator-cards:v1:';
const MAX_CARDS_PER_ROUTE = 20;
const POINTER_LEAD_SEC = 0.12;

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
  offscreenTarget: null,
  dockReservedBottomPx: 0,
  routeKey: '',
};

let state: IllustratorBusState = { ...SERVER_SNAPSHOT };
const listeners = new Set<() => void>();
let liveActions: IllustratorLiveActions | null = null;
let playbackClockGetter: (() => PlaybackClockSnapshot | null) | null = null;
let scheduledQueue: ScheduledGestureEntry[] = [];
let rafId: number | null = null;
let fallbackTimerId: number | null = null;
let idCounter = 0;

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

function applyParsedToolCall(parsed: ParsedIllustratorToolCall, callId?: string): void {
  switch (parsed.name) {
    case 'frame_block':
    case 'underline_excerpt':
    case 'highlight_code_lines': {
      const gestureId = callId || nextId('insitu');
      updateState((prev) => ({
        ...prev,
        activeInSitu: parsed.gesture,
        activeInSituId: gestureId,
        offscreenTarget: null,
        // Mutual exclusion: collapse dock to pill when not pinned
        dockState: prev.pinned ? prev.dockState : 0,
      }));
      return;
    }

    case 'clear_in_situ': {
      updateState((prev) => {
        if (!prev.activeInSitu && !prev.offscreenTarget) return prev;
        return {
          ...prev,
          activeInSitu: null,
          activeInSituId: null,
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
      updateState((prev) => {
        const nextCards = [...prev.cards, record].slice(-MAX_CARDS_PER_ROUTE);
        writeCardsToStorage(routeKey, nextCards);
        return {
          ...prev,
          routeKey,
          // Mutual exclusion: opening a sketch card clears any in-situ highlight
          activeInSitu: null,
          activeInSituId: null,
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
  if (scheduledQueue.length === 0) {
    stopSchedulerLoop();
    return;
  }

  const clock = playbackClockGetter ? playbackClockGetter() : null;
  if (!clock || clock.state !== 'running') {
    const pending = scheduledQueue;
    scheduledQueue = [];
    stopSchedulerLoop();
    for (const entry of pending) {
      applyParsedToolCall(entry.parsed, entry.id);
    }
    return;
  }

  const now = clock.currentTime;
  const due: ScheduledGestureEntry[] = [];
  const remaining: ScheduledGestureEntry[] = [];
  for (const entry of scheduledQueue) {
    if (now >= entry.triggerAt) {
      due.push(entry);
    } else {
      remaining.push(entry);
    }
  }

  scheduledQueue = remaining;
  for (const entry of due) {
    applyParsedToolCall(entry.parsed, entry.id);
  }

  if (scheduledQueue.length === 0) {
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
  stopSchedulerLoop();
  updateState((prev) => ({
    ...prev,
    routeKey: normalized,
    cards: restoredCards,
    activeCardIndex: Math.max(0, restoredCards.length - 1),
    activeStepIndex: 0,
    activeInSitu: null,
    activeInSituId: null,
    offscreenTarget: null,
    dockState: restoredCards.length > 0 && prev.pinned ? prev.dockState : 0,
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
            offscreenTarget: null,
          }
        : {};
    if (prev.active && !nextActive) {
      scheduledQueue = [];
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

export function scheduleToolCall(call: {
  id?: string;
  name?: string;
  args?: unknown;
}): { ok: boolean; parsed: ParsedIllustratorToolCall | null } {
  const parsed = parseIllustratorToolCall(call.name, call.args);
  if (!parsed) {
    return { ok: false, parsed: null };
  }

  const callId = call.id || nextId('tool');
  const clock = playbackClockGetter ? playbackClockGetter() : null;

  if (!clock || clock.state !== 'running') {
    applyParsedToolCall(parsed, callId);
    return { ok: true, parsed };
  }

  const triggerAt = Math.max(clock.currentTime, clock.queueTailTime) - POINTER_LEAD_SEC;
  if (triggerAt <= clock.currentTime + 0.02) {
    applyParsedToolCall(parsed, callId);
    return { ok: true, parsed };
  }

  scheduledQueue.push({ id: callId, triggerAt, parsed });
  scheduleNextTick();
  return { ok: true, parsed };
}

export function purgeScheduledGestures(ids?: string[]): void {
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
        offscreenTarget: null,
      }));
    }
    return;
  }

  // Full barge-in purge: drop all pending gestures and fade/clear active in-situ highlight
  scheduledQueue = [];
  stopSchedulerLoop();
  updateState((prev) => {
    if (!prev.activeInSitu && !prev.offscreenTarget) return prev;
    return {
      ...prev,
      activeInSitu: null,
      activeInSituId: null,
      offscreenTarget: null,
    };
  });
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
    if (!prev.activeInSitu && !prev.offscreenTarget) return prev;
    return {
      ...prev,
      activeInSitu: null,
      activeInSituId: null,
      offscreenTarget: null,
    };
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
