'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  LIVE_VISUAL_TOOL_NAMES,
  type FocusLessonSectionArgs,
  type LiveLessonFocusState,
  type LiveVisualToolCallPayload,
  type LiveWhiteboardItem,
} from '@/lib/live/visual-tools';

const PROGRAMMATIC_SCROLL_GRACE_MS = 950;
const SKIP_HIGHLIGHT_TAGS = new Set([
  'CODE',
  'PRE',
  'SCRIPT',
  'STYLE',
  'BUTTON',
  'INPUT',
  'TEXTAREA',
  'SELECT',
  'SVG',
  'MARK',
]);

function normalizeSearchText(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Unwraps any previously injected `<mark data-live-highlight="true">` nodes
 * and normalizes parent text nodes so React's DOM stays clean.
 */
function clearInlineHighlights(): void {
  if (typeof document === 'undefined') return;
  const marks = document.querySelectorAll<HTMLElement>('mark[data-live-highlight="true"]');
  marks.forEach((mark) => {
    const parent = mark.parentNode;
    if (!parent) return;
    while (mark.firstChild) {
      parent.insertBefore(mark.firstChild, mark);
    }
    parent.removeChild(mark);
    parent.normalize();
  });
}

function clearFocusedAttributes(): void {
  if (typeof document === 'undefined') return;
  document
    .querySelectorAll<HTMLElement>('[data-live-focused="true"]')
    .forEach((el) => {
      el.removeAttribute('data-live-focused');
    });
}

/**
 * Highlights the first matching passage inside `container` using a safe TreeWalker.
 * Returns true if a passage was highlighted.
 */
function applyPassageHighlight(container: HTMLElement, query: string): boolean {
  const needle = normalizeSearchText(query);
  if (needle.length < 3) return false;

  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent) return NodeFilter.FILTER_REJECT;
      if (SKIP_HIGHLIGHT_TAGS.has(parent.tagName)) return NodeFilter.FILTER_REJECT;
      if (parent.closest('pre, code, button, svg, [data-live-coach-panel]')) {
        return NodeFilter.FILTER_REJECT;
      }
      if (!node.nodeValue || node.nodeValue.trim().length < 2) {
        return NodeFilter.FILTER_SKIP;
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });

  // Try exact normalized substring match within a single text node first
  const candidates: Text[] = [];
  let current: Node | null;
  while ((current = walker.nextNode())) {
    candidates.push(current as Text);
  }

  for (const textNode of candidates) {
    const raw = textNode.nodeValue ?? '';
    const lowerRaw = raw.toLowerCase();
    const lowerQuery = query.trim().toLowerCase();
    let startIdx = lowerRaw.indexOf(lowerQuery);
    let matchLen = lowerQuery.length;

    if (startIdx < 0) {
      // Accent-insensitive fallback on first 4 words
      const shortNeedle = needle.split(' ').slice(0, 4).join(' ');
      if (shortNeedle.length >= 4) {
        const normRaw = normalizeSearchText(raw);
        if (normRaw.includes(shortNeedle)) {
          startIdx = 0;
          matchLen = raw.length;
        }
      }
    }

    if (startIdx >= 0 && matchLen > 0) {
      try {
        const range = document.createRange();
        range.setStart(textNode, startIdx);
        range.setEnd(textNode, Math.min(raw.length, startIdx + matchLen));
        const mark = document.createElement('mark');
        mark.setAttribute('data-live-highlight', 'true');
        mark.className = 'learnity-live-highlight';
        range.surroundContents(mark);
        return true;
      } catch {
        return false;
      }
    }
  }

  return false;
}

function findSectionElement(sectionId: string): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  const escaped =
    typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
      ? CSS.escape(sectionId)
      : sectionId.replace(/["\\]/g, '\\$&');
  return document.querySelector<HTMLElement>(`[data-section-id="${escaped}"]`);
}

export interface UseLiveLessonSyncOptions {
  /** Whether a Live voice session is currently active. */
  active: boolean;
  /** Optional callback invoked if focusing a section requires switching to the main lesson tab (e.g. 'resume'). */
  onEnsureLessonTabVisible?: () => void;
}

export interface UseLiveLessonSyncResult {
  activeFocus: LiveLessonFocusState | null;
  isAutoFollow: boolean;
  whiteboardItems: LiveWhiteboardItem[];
  activeWhiteboardId: string | null;
  whiteboardOpen: boolean;
  setWhiteboardOpen: (open: boolean) => void;
  setActiveWhiteboardId: (id: string | null) => void;
  handleVisualToolCall: (payload: LiveVisualToolCallPayload) => {
    ok: boolean;
    message: string;
  };
  handleToolCallCancellation: (ids: string[]) => void;
  handleBargeIn: () => void;
  resumeAutoFollow: () => void;
  clearFocus: () => void;
  clearWhiteboard: () => void;
}

export function useLiveLessonSync({
  active,
  onEnsureLessonTabVisible,
}: UseLiveLessonSyncOptions): UseLiveLessonSyncResult {
  const [activeFocus, setActiveFocus] = useState<LiveLessonFocusState | null>(null);
  const [isAutoFollow, setIsAutoFollow] = useState<boolean>(true);
  const [whiteboardItems, setWhiteboardItems] = useState<LiveWhiteboardItem[]>([]);
  const [activeWhiteboardId, setActiveWhiteboardId] = useState<string | null>(null);
  const [whiteboardOpen, setWhiteboardOpen] = useState<boolean>(false);

  const isAutoFollowRef = useRef<boolean>(true);
  const programmaticScrollUntilRef = useRef<number>(0);
  const pulseCounterRef = useRef<number>(0);
  const pendingFocusTimerRef = useRef<number | null>(null);
  const onEnsureTabRef = useRef(onEnsureLessonTabVisible);

  useEffect(() => {
    onEnsureTabRef.current = onEnsureLessonTabVisible;
  }, [onEnsureLessonTabVisible]);

  useEffect(() => {
    isAutoFollowRef.current = isAutoFollow;
  }, [isAutoFollow]);

  const scrollElementIntoView = useCallback((el: HTMLElement) => {
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    programmaticScrollUntilRef.current = Date.now() + PROGRAMMATIC_SCROLL_GRACE_MS;
    el.scrollIntoView({
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
      block: 'center',
    });
  }, []);

  const applyFocusToDom = useCallback(
    (args: FocusLessonSectionArgs, shouldScroll: boolean): { found: boolean; label?: string } => {
      clearInlineHighlights();
      clearFocusedAttributes();

      const target = findSectionElement(args.sectionId);
      if (!target) {
        return { found: false };
      }

      target.setAttribute('data-live-focused', 'true');
      const label =
        target.getAttribute('data-section-label')?.trim() ||
        target.querySelector('h1, h2, h3, h4')?.textContent?.trim() ||
        args.sectionId;

      if (args.highlightText) {
        applyPassageHighlight(target, args.highlightText);
      }

      if (shouldScroll) {
        scrollElementIntoView(target);
      }

      return { found: true, label: label.slice(0, 80) };
    },
    [scrollElementIntoView]
  );

  // Detect manual user scrolling to pause auto-follow cleanly
  useEffect(() => {
    if (!active) return;

    let touchStartY = 0;

    const pauseAutoFollowIfManual = () => {
      if (Date.now() < programmaticScrollUntilRef.current) return;
      if (isAutoFollowRef.current) {
        isAutoFollowRef.current = false;
        setIsAutoFollow(false);
      }
    };

    const onWheel = () => {
      pauseAutoFollowIfManual();
    };

    const onTouchStart = (e: TouchEvent) => {
      touchStartY = e.touches[0]?.clientY ?? 0;
    };

    const onTouchMove = (e: TouchEvent) => {
      const currentY = e.touches[0]?.clientY ?? touchStartY;
      if (Math.abs(currentY - touchStartY) > 12) {
        pauseAutoFollowIfManual();
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === 'ArrowDown' ||
        e.key === 'ArrowUp' ||
        e.key === 'PageDown' ||
        e.key === 'PageUp' ||
        e.key === 'Home' ||
        e.key === 'End'
      ) {
        pauseAutoFollowIfManual();
      }
    };

    window.addEventListener('wheel', onWheel, { passive: true });
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('keydown', onKeyDown, { passive: true });

    return () => {
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [active]);

  // Clean up DOM attributes, highlights, and timers when session ends or component unmounts
  useEffect(() => {
    if (!active) {
      if (pendingFocusTimerRef.current !== null) {
        window.clearTimeout(pendingFocusTimerRef.current);
        pendingFocusTimerRef.current = null;
      }
      isAutoFollowRef.current = true;
      clearInlineHighlights();
      clearFocusedAttributes();
    }
    return () => {
      if (pendingFocusTimerRef.current !== null) {
        window.clearTimeout(pendingFocusTimerRef.current);
        pendingFocusTimerRef.current = null;
      }
      clearInlineHighlights();
      clearFocusedAttributes();
    };
  }, [active]);

  const handleVisualToolCall = useCallback(
    (payload: LiveVisualToolCallPayload): { ok: boolean; message: string } => {
      if (payload.name === LIVE_VISUAL_TOOL_NAMES.FOCUS_LESSON_SECTION) {
        onEnsureTabRef.current?.();

        const attempt = applyFocusToDom(payload.args, isAutoFollowRef.current);
        if (!attempt.found) {
          // Retry once on next frame in case switching tab just mounted the DOM
          if (pendingFocusTimerRef.current !== null) {
            window.clearTimeout(pendingFocusTimerRef.current);
          }
          pendingFocusTimerRef.current = window.setTimeout(() => {
            pendingFocusTimerRef.current = null;
            const retry = applyFocusToDom(payload.args, isAutoFollowRef.current);
            if (retry.found) {
              pulseCounterRef.current += 1;
              setActiveFocus({
                sectionId: payload.args.sectionId,
                sectionLabel: retry.label,
                highlightText: payload.args.highlightText,
                updatedAt: Date.now(),
                pulseId: pulseCounterRef.current,
                toolCallId: payload.id,
              });
            }
          }, 120);

          return {
            ok: true,
            message: `Section "${payload.args.sectionId}" demandée (synchronisation en cours).`,
          };
        }

        pulseCounterRef.current += 1;
        setActiveFocus({
          sectionId: payload.args.sectionId,
          sectionLabel: attempt.label,
          highlightText: payload.args.highlightText,
          updatedAt: Date.now(),
          pulseId: pulseCounterRef.current,
          toolCallId: payload.id,
        });

        return {
          ok: true,
          message: isAutoFollowRef.current
            ? `Section "${attempt.label ?? payload.args.sectionId}" affichée et surlignée.`
            : `Section "${attempt.label ?? payload.args.sectionId}" marquée (l'apprenant scrolle manuellement).`,
        };
      }

      if (payload.name === LIVE_VISUAL_TOOL_NAMES.SHOW_DIAGRAM) {
        const itemId = `wb-diag-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const item: LiveWhiteboardItem = {
          id: itemId,
          kind: 'diagram',
          title: payload.args.title,
          mermaidCode: payload.args.mermaidCode,
          createdAt: Date.now(),
          toolCallId: payload.id,
        };
        setWhiteboardItems((prev) => [item, ...prev].slice(0, 12));
        setActiveWhiteboardId(itemId);
        setWhiteboardOpen(true);
        return {
          ok: true,
          message: `Diagramme "${payload.args.title}" affiché dans le Tableau blanc.`,
        };
      }

      if (payload.name === LIVE_VISUAL_TOOL_NAMES.SHOW_TABLE) {
        const itemId = `wb-tbl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const item: LiveWhiteboardItem = {
          id: itemId,
          kind: 'table',
          title: payload.args.title,
          headers: payload.args.headers,
          rows: payload.args.rows,
          createdAt: Date.now(),
          toolCallId: payload.id,
        };
        setWhiteboardItems((prev) => [item, ...prev].slice(0, 12));
        setActiveWhiteboardId(itemId);
        setWhiteboardOpen(true);
        return {
          ok: true,
          message: `Tableau "${payload.args.title}" affiché dans le Tableau blanc.`,
        };
      }

      return { ok: false, message: 'Outil visuel inconnu.' };
    },
    [applyFocusToDom]
  );

  const handleToolCallCancellation = useCallback((ids: string[]) => {
    if (!ids.length) return;
    const cancelledSet = new Set(ids);
    if (pendingFocusTimerRef.current !== null) {
      window.clearTimeout(pendingFocusTimerRef.current);
      pendingFocusTimerRef.current = null;
    }
    setActiveFocus((prev) => {
      if (prev?.toolCallId && cancelledSet.has(prev.toolCallId)) {
        clearInlineHighlights();
        clearFocusedAttributes();
        return null;
      }
      return prev;
    });
    setWhiteboardItems((prev) =>
      prev.filter((item) => !item.toolCallId || !cancelledSet.has(item.toolCallId))
    );
  }, []);

  const handleBargeIn = useCallback(() => {
    // Cancel any delayed focus transition so interrupted speech doesn't yank the scroll
    if (pendingFocusTimerRef.current !== null) {
      window.clearTimeout(pendingFocusTimerRef.current);
      pendingFocusTimerRef.current = null;
    }
  }, []);

  const resumeAutoFollow = useCallback(() => {
    isAutoFollowRef.current = true;
    setIsAutoFollow(true);
    if (activeFocus) {
      const target = findSectionElement(activeFocus.sectionId);
      if (target) {
        scrollElementIntoView(target);
      }
    }
  }, [activeFocus, scrollElementIntoView]);

  const clearFocus = useCallback(() => {
    clearInlineHighlights();
    clearFocusedAttributes();
    setActiveFocus(null);
  }, []);

  const clearWhiteboard = useCallback(() => {
    setWhiteboardItems([]);
    setActiveWhiteboardId(null);
    setWhiteboardOpen(false);
  }, []);

  return {
    activeFocus: active ? activeFocus : null,
    isAutoFollow: active ? isAutoFollow : true,
    whiteboardItems,
    activeWhiteboardId,
    whiteboardOpen,
    setWhiteboardOpen,
    setActiveWhiteboardId,
    handleVisualToolCall,
    handleToolCallCancellation,
    handleBargeIn,
    resumeAutoFollow,
    clearFocus,
    clearWhiteboard,
  };
}
