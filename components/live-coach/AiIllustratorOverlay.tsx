'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowDown, ArrowUp, FileCode2, Sparkles, X } from 'lucide-react';
import {
  clearInSituGesture,
  registerFocusScrollAction,
  setActiveLocation,
  setOffscreenTarget,
  useIllustratorBus,
} from '@/lib/live/illustrator-bus';
import type { CodeHighlightSeverity } from '@/lib/live/illustrator-tools';

interface RectBox {
  top: number;
  left: number;
  width: number;
  height: number;
}

interface OverlayGeometry {
  mode: 'frame' | 'underline' | 'code_cursor' | 'point';
  frameRect: RectBox | null;
  underlineRects: RectBox[];
  label: string;
  anchorX: number;
  anchorY: number;
  tone?: CodeHighlightSeverity;
  offscreen: { direction: 'up' | 'down'; label: string } | null;
  fileMismatch: { filePath: string; startLine: number; endLine: number } | null;
}

interface CursorSpringState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetX: number;
  targetY: number;
  initialized: boolean;
  rafId: number | null;
  lastTs: number;
}

const SPRING_STIFFNESS = 320;
const SPRING_DAMPING = 28;
const SPRING_POS_EPSILON = 0.5;
const SPRING_VEL_EPSILON = 1;

function getPulseColor(tone?: CodeHighlightSeverity): string {
  switch (tone) {
    case 'warning':
      return '#F59E0B';
    case 'error':
      return '#EF4444';
    case 'success':
      return '#10B981';
    default:
      return '#FF5218';
  }
}

const USER_INTERACTION_LOCK_MS = 1200;
const STICKY_HEADER_PX = 72;
const BLOCK_SELECTOR = 'p, div, li, tr, td, th, h1, h2, h3, h4, h5, h6, pre, blockquote';

function resolveReadableAnchorLabel(
  targetEl: HTMLElement,
  explicitLabel: string | undefined,
  anchorId: string
): string {
  if (explicitLabel && explicitLabel.trim()) return explicitLabel.trim();
  const attrLabel = targetEl.getAttribute('data-anchor-label')?.trim();
  if (attrLabel) return attrLabel;
  const heading = targetEl.querySelector<HTMLElement>('h1, h2, h3, h4, strong');
  const headingText = heading?.textContent?.replace(/\s+/g, ' ').trim();
  if (headingText && headingText.length >= 2) {
    return headingText.length > 52 ? `${headingText.slice(0, 51)}…` : headingText;
  }
  const snippet = (targetEl.innerText || targetEl.textContent || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (snippet && snippet.length >= 2) {
    return snippet.length > 48 ? `${snippet.slice(0, 47)}…` : snippet;
  }
  return anchorId;
}

function escapeAnchorSelector(anchorId: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
    return `[data-anchor-id="${CSS.escape(anchorId)}"]`;
  }
  return `[data-anchor-id="${anchorId.replace(/"/g, '\\"')}"]`;
}

function findAnchorElement(anchorId: string): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  return document.querySelector<HTMLElement>(escapeAnchorSelector(anchorId));
}

function findMonacoHighlightRect(): DOMRect | null {
  if (typeof document === 'undefined') return null;
  const el = document.querySelector<HTMLElement>(
    '.monaco-editor .ai-illustrator-code-badge, .monaco-editor .ai-illustrator-line-info, .monaco-editor .ai-illustrator-line-warning, .monaco-editor .ai-illustrator-line-error, .monaco-editor .ai-illustrator-line-success'
  );
  if (!el) return null;
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0 ? rect : null;
}

function normalizeChar(ch: string): string {
  if (ch === '\u2019' || ch === '\u2018') return "'";
  if (ch === '\u00AB' || ch === '\u00BB' || ch === '\u201C' || ch === '\u201D') return '"';
  if (ch === '\u2013' || ch === '\u2014') return '-';
  return ch.toLowerCase();
}

function normalizeForMatch(text: string): { normalized: string; map: number[] } {
  let normalized = '';
  const map: number[] = [];
  let inSpace = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (/\s/.test(ch)) {
      if (!inSpace && normalized.length > 0) {
        normalized += ' ';
        map.push(i);
        inSpace = true;
      }
    } else {
      normalized += normalizeChar(ch);
      map.push(i);
      inSpace = false;
    }
  }
  return { normalized: normalized.trimEnd(), map };
}

function findNearestScrollableAncestor(el: HTMLElement): HTMLElement | null {
  let parent = el.parentElement;
  while (parent && parent !== document.body && parent !== document.documentElement) {
    const style = window.getComputedStyle(parent);
    const overflowY = style.overflowY;
    if (
      (overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay') &&
      parent.scrollHeight > parent.clientHeight + 2
    ) {
      return parent;
    }
    parent = parent.parentElement;
  }
  return null;
}

function scrollElementIntoViewSafe(targetEl: HTMLElement, behavior: ScrollBehavior): void {
  const scrollAncestor = findNearestScrollableAncestor(targetEl);
  if (scrollAncestor) {
    const targetRect = targetEl.getBoundingClientRect();
    const containerRect = scrollAncestor.getBoundingClientRect();
    const relativeTop = targetRect.top - containerRect.top + scrollAncestor.scrollTop;
    const centeredTop =
      relativeTop - Math.max(24, (scrollAncestor.clientHeight - targetRect.height) / 3);
    scrollAncestor.scrollTo({
      top: Math.max(0, centeredTop),
      behavior,
    });
    return;
  }

  const rect = targetEl.getBoundingClientRect();
  const idealOffset = Math.max(
    STICKY_HEADER_PX + 24,
    Math.min(window.innerHeight * 0.35, (window.innerHeight - rect.height) / 3)
  );
  const targetTop = Math.max(0, window.scrollY + rect.top - idealOffset);
  window.scrollTo({
    top: targetTop,
    behavior,
  });
}

interface IndexedToken {
  text: string;
  start: number;
  end: number;
}

function tokenizeIndexed(text: string): IndexedToken[] {
  const tokens: IndexedToken[] = [];
  const regex = /[\p{L}\p{N}_]+/gu;
  let match: RegExpExecArray | null = regex.exec(text);
  while (match) {
    tokens.push({
      text: match[0],
      start: match.index,
      end: match.index + match[0].length,
    });
    match = regex.exec(text);
  }
  return tokens;
}

function findFuzzyExcerptSpan(
  normalized: string,
  targetNorm: string
): { start: number; end: number } | null {
  const rawTargetTokens = tokenizeIndexed(targetNorm).map((t) => t.text);
  const targetTokens =
    rawTargetTokens.length > 2
      ? rawTargetTokens.filter((t) => t.length >= 2)
      : rawTargetTokens;
  if (targetTokens.length === 0) return null;

  const docTokens = tokenizeIndexed(normalized);
  if (docTokens.length === 0) return null;

  const targetSet = new Set(targetTokens);
  const targetBigrams = new Set<string>();
  for (let i = 0; i < targetTokens.length - 1; i += 1) {
    targetBigrams.add(`${targetTokens[i]} ${targetTokens[i + 1]}`);
  }

  const minWindow = Math.max(1, targetTokens.length - 1);
  const maxWindow = Math.min(docTokens.length, targetTokens.length + 2);

  let bestScore = 0;
  let bestHits = 0;
  let bestSpan: { start: number; end: number } | null = null;

  for (let i = 0; i < docTokens.length; i += 1) {
    for (let w = minWindow; w <= maxWindow; w += 1) {
      const endIdx = i + w - 1;
      if (endIdx >= docTokens.length) break;

      const matched = new Set<string>();
      for (let k = i; k <= endIdx; k += 1) {
        const tok = docTokens[k].text;
        if (targetSet.has(tok)) matched.add(tok);
      }

      const hits = matched.size;
      if (hits === 0) continue;

      let bigramHits = 0;
      if (targetBigrams.size > 0) {
        const seenBigrams = new Set<string>();
        for (let k = i; k < endIdx; k += 1) {
          const bg = `${docTokens[k].text} ${docTokens[k + 1].text}`;
          if (targetBigrams.has(bg) && !seenBigrams.has(bg)) {
            seenBigrams.add(bg);
            bigramHits += 1;
          }
        }
      }

      const recall = hits / targetTokens.length;
      const precision = hits / w;
      const bigramRecall =
        targetBigrams.size > 0 ? bigramHits / targetBigrams.size : 0;
      const score =
        targetBigrams.size > 0
          ? 0.6 * recall + 0.2 * precision + 0.2 * bigramRecall
          : 0.75 * recall + 0.25 * precision;

      if (score > bestScore) {
        bestScore = score;
        bestHits = hits;
        bestSpan = { start: docTokens[i].start, end: docTokens[endIdx].end };
      }
    }
  }

  const meetsMinHits =
    bestHits >= 2 ||
    (targetTokens.length <= 2 &&
      bestHits >= 1 &&
      targetTokens.some((t) => t.length >= 4));

  if (!bestSpan || bestScore < 0.55 || !meetsMinHits) {
    return null;
  }

  return bestSpan;
}

/**
 * Finds a DOM Range for `excerpt` inside `root` without mutating React-managed DOM nodes.
 * Normalizes French typography, inserts virtual spaces between sibling blocks, ignores internal buttons,
 * and falls back to normalized token/bigram fuzzy matching for minor LLM paraphrases.
 */
function findExcerptRange(root: HTMLElement, excerpt: string): Range | null {
  if (typeof document === 'undefined') return null;
  const targetNorm = normalizeForMatch(excerpt).normalized;
  if (targetNorm.length < 2) return null;

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const textNodes: { node: Text; start: number; end: number }[] = [];
  let fullText = '';
  let lastBlockEl: Element | null = null;

  let current = walker.nextNode();
  while (current) {
    const textNode = current as Text;
    const parentEl = textNode.parentElement;
    const ignoredContainer = parentEl?.closest('button, [data-anchor-ignore]');
    if (ignoredContainer && ignoredContainer !== root) {
      current = walker.nextNode();
      continue;
    }

    const val = textNode.nodeValue ?? '';
    if (val.length > 0) {
      const blockEl = parentEl?.closest(BLOCK_SELECTOR) ?? null;
      if (
        lastBlockEl &&
        blockEl !== lastBlockEl &&
        fullText.length > 0 &&
        !/\s$/.test(fullText)
      ) {
        fullText += ' ';
      }
      lastBlockEl = blockEl;
      const start = fullText.length;
      fullText += val;
      textNodes.push({ node: textNode, start, end: fullText.length });
    }
    current = walker.nextNode();
  }

  if (textNodes.length === 0) return null;

  const { normalized, map } = normalizeForMatch(fullText);
  let normStart = normalized.indexOf(targetNorm);
  let normEnd = normStart >= 0 ? normStart + targetNorm.length : -1;

  if (normStart < 0) {
    const fuzzy = findFuzzyExcerptSpan(normalized, targetNorm);
    if (!fuzzy) return null;
    normStart = fuzzy.start;
    normEnd = fuzzy.end;
  }

  const rawStart = map[normStart];
  const rawEndIdx = Math.min(map.length - 1, Math.max(normStart, normEnd - 1));
  const rawEnd = map[rawEndIdx] + 1;

  let startNode: Text | null = null;
  let startOffset = 0;
  let endNode: Text | null = null;
  let endOffset = 0;

  for (const entry of textNodes) {
    if (!startNode && rawStart >= entry.start && rawStart < entry.end) {
      startNode = entry.node;
      startOffset = rawStart - entry.start;
    }
    if (rawEnd > entry.start && rawEnd <= entry.end) {
      endNode = entry.node;
      endOffset = rawEnd - entry.start;
      break;
    }
  }

  if (!startNode || !endNode) return null;
  const range = document.createRange();
  try {
    range.setStart(startNode, startOffset);
    range.setEnd(endNode, endOffset);
    return range;
  } catch {
    return null;
  }
}

function buildHandDrawnFramePath(w: number, h: number): string {
  const r = Math.min(16, w / 4, h / 4);
  return [
    `M ${r} 2`,
    `C ${w * 0.35} 0.5, ${w * 0.68} 3.2, ${w - r} 1.8`,
    `Q ${w - 1.5} 2, ${w - 1.5} ${r}`,
    `C ${w - 0.5} ${h * 0.4}, ${w - 2.8} ${h * 0.72}, ${w - 1.8} ${h - r}`,
    `Q ${w - 2} ${h - 1.5}, ${w - r} ${h - 1.5}`,
    `C ${w * 0.62} ${h - 0.4}, ${w * 0.3} ${h - 3}, ${r} ${h - 1.8}`,
    `Q 1.5 ${h - 2}, 1.8 ${h - r}`,
    `C 0.6 ${h * 0.65}, 2.8 ${h * 0.32}, 1.8 ${r}`,
    `Q 2 2, ${r} 2`,
  ].join(' ');
}

function buildMarkerUnderlinePath(w: number): string {
  const mid = w * 0.5;
  return `M 1 5 Q ${mid * 0.5} 2.2, ${mid} 4.6 T ${Math.max(4, w - 1)} 4.2`;
}

export function AiIllustratorOverlay() {
  const bus = useIllustratorBus();
  const prefersReducedMotion = useReducedMotion();
  const [geometry, setGeometry] = useState<OverlayGeometry | null>(null);
  const [cursorVisible, setCursorVisible] = useState<boolean>(false);
  const [cursorInitialized, setCursorInitialized] = useState<boolean>(false);
  const [pulseState, setPulseState] = useState<{ key: number; tone?: CodeHighlightSeverity }>({
    key: 0,
  });
  const cursorNodeRef = useRef<HTMLDivElement | null>(null);
  const springRef = useRef<CursorSpringState>({
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    targetX: 0,
    targetY: 0,
    initialized: false,
    rafId: null,
    lastTs: 0,
  });
  const userLockUntilRef = useRef<number>(0);
  const autoScrolledGestureIdRef = useRef<string | null>(null);
  const lastPositionedGestureIdRef = useRef<string | null>(null);
  const rafRef = useRef<number | null>(null);

  const activeInSitu = bus.activeInSitu;
  const activeInSituId = bus.activeInSituId;
  const dockReservedBottomPx = bus.dockReservedBottomPx;
  const monacoHighlight = bus.monacoHighlight;

  const isOverlayGesture = activeInSitu !== null;

  const stopSpring = useCallback(() => {
    const s = springRef.current;
    if (s.rafId !== null && typeof window !== 'undefined') {
      window.cancelAnimationFrame(s.rafId);
      s.rafId = null;
    }
  }, []);

  const writeCursorTransform = useCallback((x: number, y: number) => {
    const node = cursorNodeRef.current;
    if (node) {
      node.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)`;
    }
  }, []);

  const startSpringTo = useCallback(
    (targetX: number, targetY: number) => {
      const s = springRef.current;
      s.targetX = targetX;
      s.targetY = targetY;

      if (s.rafId !== null || typeof window === 'undefined') return;
      s.lastTs = performance.now();

      const step = (now: number) => {
        const dt = Math.min(0.05, Math.max(0.001, (now - s.lastTs) / 1000));
        s.lastTs = now;

        const dx = s.targetX - s.x;
        const dy = s.targetY - s.y;
        const ax = SPRING_STIFFNESS * dx - SPRING_DAMPING * s.vx;
        const ay = SPRING_STIFFNESS * dy - SPRING_DAMPING * s.vy;

        s.vx += ax * dt;
        s.vy += ay * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;

        const dist = Math.hypot(s.targetX - s.x, s.targetY - s.y);
        const speed = Math.hypot(s.vx, s.vy);

        if (dist < SPRING_POS_EPSILON && speed < SPRING_VEL_EPSILON) {
          s.x = s.targetX;
          s.y = s.targetY;
          s.vx = 0;
          s.vy = 0;
          s.rafId = null;
          writeCursorTransform(s.x, s.y);
          return;
        }

        writeCursorTransform(s.x, s.y);
        s.rafId = window.requestAnimationFrame(step);
      };

      s.rafId = window.requestAnimationFrame(step);
    },
    [writeCursorTransform]
  );

  // Sync DOM transform on initial cursor mount
  useEffect(() => {
    if (cursorInitialized) {
      writeCursorTransform(springRef.current.x, springRef.current.y);
    }
  }, [cursorInitialized, writeCursorTransform]);

  // Reset persistent cursor memory & cancel rAF when voice session & gestures are idle or unmounted
  useEffect(() => {
    if (!bus.active && !isOverlayGesture) {
      stopSpring();
      lastPositionedGestureIdRef.current = null;
      const s = springRef.current;
      s.x = 0;
      s.y = 0;
      s.vx = 0;
      s.vy = 0;
      s.targetX = 0;
      s.targetY = 0;
      s.initialized = false;
      setCursorVisible(false);
      setCursorInitialized(false);
    }
  }, [bus.active, isOverlayGesture, stopSpring]);

  useEffect(() => {
    return () => {
      stopSpring();
    };
  }, [stopSpring]);

  // Track active user scroll (wheel/touch only, not keyboard PTT) for a brief 1.2s anti-hijack lock
  useEffect(() => {
    const stampUserActivity = () => {
      userLockUntilRef.current = Date.now() + USER_INTERACTION_LOCK_MS;
    };
    window.addEventListener('wheel', stampUserActivity, { passive: true });
    window.addEventListener('touchmove', stampUserActivity, { passive: true });
    return () => {
      window.removeEventListener('wheel', stampUserActivity);
      window.removeEventListener('touchmove', stampUserActivity);
    };
  }, []);

  const applyGeometryUpdate = useCallback(
    (nextGeo: OverlayGeometry | null, isTargetChange: boolean) => {
      setGeometry(nextGeo);

      if (!nextGeo || nextGeo.offscreen || nextGeo.fileMismatch) {
        stopSpring();
        setCursorVisible(false);
        return;
      }

      const cx = Math.max(6, Math.min(window.innerWidth - 36, nextGeo.anchorX - 4));
      const cy = Math.max(
        STICKY_HEADER_PX,
        Math.min(window.innerHeight - 36, nextGeo.anchorY - 4)
      );
      const isNewGesture =
        isTargetChange && lastPositionedGestureIdRef.current !== activeInSituId;
      if (activeInSituId) {
        lastPositionedGestureIdRef.current = activeInSituId;
      }

      const s = springRef.current;
      const shouldSpring = isNewGesture && s.initialized && !prefersReducedMotion;

      if (shouldSpring) {
        startSpringTo(cx, cy);
      } else {
        stopSpring();
        s.x = cx;
        s.y = cy;
        s.targetX = cx;
        s.targetY = cy;
        s.vx = 0;
        s.vy = 0;
        s.initialized = true;
        writeCursorTransform(cx, cy);
      }

      if (!cursorInitialized) {
        setCursorInitialized(true);
      }
      setCursorVisible(true);

      if (isNewGesture && !prefersReducedMotion) {
        setPulseState((prev) => ({ key: prev.key + 1, tone: nextGeo.tone }));
      }
    },
    [
      activeInSituId,
      cursorInitialized,
      prefersReducedMotion,
      startSpringTo,
      stopSpring,
      writeCursorTransform,
    ]
  );

  const recomputeGeometry = useCallback(
    (isTargetChange = false) => {
      if (!activeInSitu) {
        applyGeometryUpdate(null, false);
        setOffscreenTarget(null);
        return;
      }

      if (activeInSitu.kind === 'highlight_code_lines') {
        setOffscreenTarget(null);
        const lineRangeLabel =
          activeInSitu.startLine === activeInSitu.endLine
            ? `Ligne ${activeInSitu.startLine}`
            : `Lignes ${activeInSitu.startLine}–${activeInSitu.endLine}`;
        setActiveLocation({
          label:
            activeInSitu.filePath ||
            activeInSitu.label ||
            'Éditeur de code',
          detail: lineRangeLabel,
          isCode: true,
        });

        // Ensure the Monaco editor container itself is scrolled into view on the page
        if (
          autoScrolledGestureIdRef.current !== activeInSituId &&
          Date.now() > userLockUntilRef.current
        ) {
          const monacoRoot = document.querySelector<HTMLElement>('.monaco-editor');
          if (monacoRoot) {
            const mRect = monacoRoot.getBoundingClientRect();
            const isMonacoVisible =
              mRect.top >= STICKY_HEADER_PX - 20 &&
              mRect.bottom <= window.innerHeight - Math.max(24, dockReservedBottomPx);
            if (!isMonacoVisible) {
              autoScrolledGestureIdRef.current = activeInSituId;
              scrollElementIntoViewSafe(monacoRoot, prefersReducedMotion ? 'auto' : 'smooth');
            }
          }
        }

        if (monacoHighlight?.fileMismatch) {
          applyGeometryUpdate(
            {
              mode: 'code_cursor',
              frameRect: null,
              underlineRects: [],
              label:
                activeInSitu.label ||
                `Lignes ${activeInSitu.startLine}–${activeInSitu.endLine}`,
              anchorX: monacoHighlight.left,
              anchorY: monacoHighlight.top,
              offscreen: null,
              fileMismatch: {
                filePath: monacoHighlight.filePath || activeInSitu.filePath || 'autre fichier',
                startLine: activeInSitu.startLine,
                endLine: activeInSitu.endLine,
              },
            },
            false
          );
          return;
        }

        const codeRect =
          monacoHighlight && monacoHighlight.width > 0 && monacoHighlight.height > 0
            ? monacoHighlight
            : findMonacoHighlightRect();

        if (!codeRect) {
          applyGeometryUpdate(null, false);
          return;
        }

        applyGeometryUpdate(
          {
            mode: 'code_cursor',
            frameRect: null,
            underlineRects: [],
            label:
              activeInSitu.label ||
              `Lignes ${activeInSitu.startLine}–${activeInSitu.endLine}`,
            anchorX: Math.max(12, codeRect.left - 8),
            anchorY: Math.max(STICKY_HEADER_PX, codeRect.top + 4),
            offscreen: null,
            fileMismatch: null,
          },
          isTargetChange || lastPositionedGestureIdRef.current !== activeInSituId
        );
        return;
      }

      const targetEl = findAnchorElement(activeInSitu.anchorId);
      if (!targetEl) {
        applyGeometryUpdate(null, false);
        setOffscreenTarget(null);
        return;
      }

      const rect = targetEl.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) {
        applyGeometryUpdate(null, false);
        setOffscreenTarget(null);
        return;
      }

      const safeTop = STICKY_HEADER_PX;
      const safeBottom = Math.max(
        safeTop + 120,
        window.innerHeight - Math.max(24, dockReservedBottomPx + 16)
      );

      const visibleOverlap = Math.max(
        0,
        Math.min(rect.bottom, safeBottom) - Math.max(rect.top, safeTop)
      );
      const visibleRatio =
        visibleOverlap / Math.max(1, Math.min(rect.height, safeBottom - safeTop));

      const label = resolveReadableAnchorLabel(
        targetEl,
        activeInSitu.label,
        activeInSitu.anchorId
      );

      setActiveLocation({
        label,
        anchorId: activeInSitu.anchorId,
      });

      // Auto-scroll smoothly to keep the active spoken block clearly centered
      if (
        visibleRatio < 0.75 &&
        autoScrolledGestureIdRef.current !== activeInSituId &&
        Date.now() > userLockUntilRef.current
      ) {
        autoScrolledGestureIdRef.current = activeInSituId;
        scrollElementIntoViewSafe(targetEl, prefersReducedMotion ? 'auto' : 'smooth');
      }

      const isOffscreenUp = rect.bottom < safeTop + 16;
      const isOffscreenDown = rect.top > safeBottom - 16;
      const offscreen = isOffscreenUp
        ? { direction: 'up' as const, label }
        : isOffscreenDown
          ? { direction: 'down' as const, label }
          : null;

      if (offscreen) {
        setOffscreenTarget({
          anchorId: activeInSitu.anchorId,
          label: offscreen.label,
          direction: offscreen.direction,
        });
      } else {
        setOffscreenTarget(null);
      }

      if (activeInSitu.kind === 'point_at') {
        let pointX = rect.left + 8;
        let pointY = rect.top + 8;
        let excerptRects: RectBox[] = [];
        if (activeInSitu.excerpt) {
          const range = findExcerptRange(targetEl, activeInSitu.excerpt);
          if (range) {
            excerptRects = Array.from(range.getClientRects())
              .filter((r) => r.width > 2 && r.height > 2)
              .map((r) => ({
                top: r.top,
                left: r.left,
                width: r.width,
                height: r.height,
              }));
            if (excerptRects.length > 0) {
              pointX = excerptRects[0].left;
              pointY = excerptRects[0].top + Math.min(6, excerptRects[0].height * 0.25);
            }
          }
        }
        const pad = 6;
        applyGeometryUpdate(
          {
            mode: excerptRects.length > 0 ? 'underline' : 'frame',
            frameRect:
              excerptRects.length > 0
                ? null
                : {
                    top: rect.top - pad,
                    left: rect.left - pad,
                    width: rect.width + pad * 2,
                    height: rect.height + pad * 2,
                  },
            underlineRects: excerptRects,
            label,
            anchorX: pointX,
            anchorY: pointY,
            tone: activeInSitu.tone,
            offscreen,
            fileMismatch: null,
          },
          isTargetChange
        );
        return;
      }

      if (activeInSitu.kind === 'underline_excerpt') {
        const range = findExcerptRange(targetEl, activeInSitu.excerpt);
        if (range) {
          const clientRects = Array.from(range.getClientRects())
            .filter((r) => r.width > 2 && r.height > 2)
            .map((r) => ({
              top: r.top,
              left: r.left,
              width: r.width,
              height: r.height,
            }));
          if (clientRects.length > 0) {
            const first = clientRects[0];
            applyGeometryUpdate(
              {
                mode: 'underline',
                frameRect: null,
                underlineRects: clientRects,
                label,
                anchorX: first.left,
                anchorY: first.top,
                offscreen,
                fileMismatch: null,
              },
              isTargetChange
            );
            return;
          }
        }
      }

      const pad = 6;
      applyGeometryUpdate(
        {
          mode: 'frame',
          frameRect: {
            top: rect.top - pad,
            left: rect.left - pad,
            width: rect.width + pad * 2,
            height: rect.height + pad * 2,
          },
          underlineRects: [],
          label,
          anchorX: rect.left - pad,
          anchorY: rect.top - pad,
          offscreen,
          fileMismatch: null,
        },
        isTargetChange
      );
    },
    [
      activeInSitu,
      activeInSituId,
      applyGeometryUpdate,
      dockReservedBottomPx,
      monacoHighlight,
      prefersReducedMotion,
    ]
  );

  useEffect(() => {
    if (!isOverlayGesture) {
      applyGeometryUpdate(null, false);
      setOffscreenTarget(null);
      return;
    }

    const scheduleMeasure = (isTargetChange = false) => {
      if (rafRef.current !== null) return;
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = null;
        recomputeGeometry(isTargetChange);
      });
    };

    scheduleMeasure(true);

    // Fallback retry if Monaco hasn't published its rect yet
    let codeRetryTimer: number | null = null;
    if (activeInSitu?.kind === 'highlight_code_lines' && !monacoHighlight) {
      codeRetryTimer = window.setTimeout(() => scheduleMeasure(true), 90);
    }

    const onScrollOrResize = () => scheduleMeasure(false);

    const targetEl =
      activeInSitu && activeInSitu.kind !== 'highlight_code_lines'
        ? findAnchorElement(activeInSitu.anchorId)
        : null;
    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(onScrollOrResize)
        : null;
    if (resizeObserver) {
      resizeObserver.observe(document.documentElement);
      if (targetEl) resizeObserver.observe(targetEl);
    }

    window.addEventListener('scroll', onScrollOrResize, { capture: true, passive: true });
    window.addEventListener('resize', onScrollOrResize, { passive: true });
    window.addEventListener('learnity-sidebar-change', onScrollOrResize);

    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (codeRetryTimer !== null) {
        window.clearTimeout(codeRetryTimer);
      }
      resizeObserver?.disconnect();
      window.removeEventListener('scroll', onScrollOrResize, { capture: true });
      window.removeEventListener('resize', onScrollOrResize);
      window.removeEventListener('learnity-sidebar-change', onScrollOrResize);
    };
  }, [isOverlayGesture, activeInSitu, activeInSituId, monacoHighlight, applyGeometryUpdate, recomputeGeometry]);

  const handleFollowOffscreen = useCallback(() => {
    if (!activeInSitu) return;
    userLockUntilRef.current = 0;
    if (activeInSitu.kind === 'highlight_code_lines') {
      const monacoRoot = document.querySelector<HTMLElement>('.monaco-editor');
      if (monacoRoot) {
        scrollElementIntoViewSafe(monacoRoot, prefersReducedMotion ? 'auto' : 'smooth');
      }
      return;
    }
    const targetEl = findAnchorElement(activeInSitu.anchorId);
    if (!targetEl) return;
    scrollElementIntoViewSafe(targetEl, prefersReducedMotion ? 'auto' : 'smooth');
  }, [activeInSitu, prefersReducedMotion]);

  useEffect(() => {
    return registerFocusScrollAction(handleFollowOffscreen);
  }, [handleFollowOffscreen]);

  if (!bus.active && !isOverlayGesture) return null;

  const badgeTop = geometry
    ? Math.max(STICKY_HEADER_PX + 6, geometry.anchorY - 30)
    : STICKY_HEADER_PX + 6;
  const badgeLeft = geometry
    ? Math.max(36, Math.min(window.innerWidth - 260, geometry.anchorX + 18))
    : 36;
  const pulseColor = getPulseColor(pulseState.tone);

  return (
    <div
      data-illustrator-overlay
      className="fixed inset-0 pointer-events-none z-50 overflow-hidden"
    >
      {/* File mismatch pill when highlight_code_lines targets a different tab */}
      {isOverlayGesture && geometry?.fileMismatch && (
        <div className="fixed top-18 left-1/2 -translate-x-1/2 pointer-events-auto z-40">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-[#141413] text-[#FAF8F5] border border-[#FF5218]/60 shadow-lg pl-3 pr-1.5 py-1.5 text-xs font-bold">
            <FileCode2 className="w-3.5 h-3.5 text-[#FF5218] shrink-0" />
            <span className="max-w-[260px] truncate">
              Coach montre « {geometry.fileMismatch.filePath} » (L{geometry.fileMismatch.startLine}
              {geometry.fileMismatch.endLine !== geometry.fileMismatch.startLine
                ? `–${geometry.fileMismatch.endLine}`
                : ''}
              )
            </span>
            <button
              type="button"
              onClick={() => clearInSituGesture()}
              aria-label="Masquer l'indication de fichier"
              className="w-5 h-5 rounded-full hover:bg-white/15 inline-flex items-center justify-center cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        </div>
      )}

      {/* Offscreen clickable follow beacon */}
      {isOverlayGesture && geometry?.offscreen && !geometry.fileMismatch ? (
        <div
          className={`fixed left-1/2 -translate-x-1/2 pointer-events-auto z-40 ${
            geometry.offscreen.direction === 'up' ? 'top-18' : ''
          }`}
          style={
            geometry.offscreen.direction === 'down'
              ? { bottom: `${Math.max(84, dockReservedBottomPx + 20)}px` }
              : undefined
          }
        >
          <div className="inline-flex items-center gap-1.5 rounded-full bg-[#141413] text-[#FAF8F5] border border-[#FF5218]/60 shadow-lg pl-3 pr-1.5 py-1.5 text-xs font-bold">
            <button
              type="button"
              onClick={handleFollowOffscreen}
              className="inline-flex items-center gap-1.5 hover:text-[#FF9B76] transition-colors cursor-pointer"
            >
              {geometry.offscreen.direction === 'up' ? (
                <ArrowUp className="w-3.5 h-3.5 text-[#FF5218]" />
              ) : (
                <ArrowDown className="w-3.5 h-3.5 text-[#FF5218]" />
              )}
              <span className="max-w-[220px] truncate">
                L&apos;illustrateur montre « {geometry.offscreen.label} »
              </span>
              <span className="underline text-[#FF9B76]">Suivre</span>
            </button>
            <button
              type="button"
              onClick={() => clearInSituGesture()}
              aria-label="Masquer l'annotation"
              className="w-5 h-5 rounded-full hover:bg-white/15 inline-flex items-center justify-center cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        </div>
      ) : (
        isOverlayGesture &&
        geometry &&
        !geometry.fileMismatch && (
          <div aria-hidden="true">
            {/* Hand-drawn SVG marker frame */}
            {geometry.mode === 'frame' && geometry.frameRect && (
              <svg
                key={activeInSituId ?? 'frame'}
                className="fixed overflow-visible"
                style={{
                  top: geometry.frameRect.top,
                  left: geometry.frameRect.left,
                  width: geometry.frameRect.width,
                  height: geometry.frameRect.height,
                }}
                viewBox={`0 0 ${Math.max(10, geometry.frameRect.width)} ${Math.max(10, geometry.frameRect.height)}`}
              >
                <motion.path
                  d={buildHandDrawnFramePath(
                    Math.max(10, geometry.frameRect.width),
                    Math.max(10, geometry.frameRect.height)
                  )}
                  fill="rgba(255, 82, 24, 0.11)"
                  stroke="#FF5218"
                  strokeWidth={3.25}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  style={{ filter: 'drop-shadow(0 0 10px rgba(255, 82, 24, 0.28))' }}
                  initial={
                    prefersReducedMotion
                      ? { pathLength: 1, opacity: 1 }
                      : { pathLength: 0, opacity: 0.4 }
                  }
                  animate={{ pathLength: 1, opacity: 1 }}
                  transition={{ duration: prefersReducedMotion ? 0 : 0.24, ease: 'easeOut' }}
                />
              </svg>
            )}

            {/* Multi-line yellow highlighter underlayer + SVG felt-tip underlines */}
            {geometry.mode === 'underline' &&
              geometry.underlineRects.map((r, idx) => (
                <div key={`${activeInSituId ?? 'ul'}-${idx}`}>
                  <motion.div
                    initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ duration: prefersReducedMotion ? 0 : 0.16 }}
                    className="fixed rounded-[4px]"
                    style={{
                      top: r.top - 2,
                      left: r.left - 3,
                      width: r.width + 6,
                      height: r.height + 4,
                      backgroundColor: 'rgba(255, 214, 70, 0.52)',
                      boxShadow: '0 0 0 1px rgba(255, 82, 24, 0.35)',
                    }}
                  />
                  <svg
                    className="fixed overflow-visible"
                    style={{
                      top: r.top + r.height - 2,
                      left: r.left,
                      width: r.width,
                      height: 8,
                    }}
                    viewBox={`0 0 ${Math.max(8, r.width)} 8`}
                  >
                    <motion.path
                      d={buildMarkerUnderlinePath(Math.max(8, r.width))}
                      fill="none"
                      stroke="#FF5218"
                      strokeWidth={3.2}
                      strokeLinecap="round"
                      initial={prefersReducedMotion ? { pathLength: 1 } : { pathLength: 0 }}
                      animate={{ pathLength: 1 }}
                      transition={{
                        duration: prefersReducedMotion ? 0 : 0.22,
                        delay: prefersReducedMotion ? 0 : idx * 0.04,
                        ease: 'easeOut',
                      }}
                    />
                  </svg>
                </div>
              ))}

            {/* Discreet floating label pill (hidden on code_cursor or unlabeled point_at) */}
            {geometry.mode !== 'code_cursor' && geometry.label && (
              <motion.div
                key={`badge-${activeInSituId ?? 'active'}`}
                initial={
                  prefersReducedMotion
                    ? { opacity: 1 }
                    : { opacity: 0, y: 6, scale: 0.96 }
                }
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: prefersReducedMotion ? 0 : 0.18, ease: 'easeOut' }}
                className="fixed inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#141413] text-[#FAF8F5] border border-[#FF5218]/65 shadow-md text-[11px] font-bold"
                style={{ top: badgeTop, left: badgeLeft }}
              >
                <Sparkles className="w-3 h-3 text-[#FF5218] shrink-0" />
                <span className="max-w-[210px] truncate">{geometry.label}</span>
              </motion.div>
            )}
          </div>
        )
      )}

      {/* Persistent spring-physics SVG pointer arrow + arrival pulse ring */}
      {cursorInitialized && (
        <div
          ref={cursorNodeRef}
          aria-hidden="true"
          className="fixed top-0 left-0 will-change-transform drop-shadow-md"
          style={{
            opacity: cursorVisible ? 1 : 0,
            transition: prefersReducedMotion ? 'none' : 'opacity 0.16s ease-out',
          }}
        >
          {!prefersReducedMotion && cursorVisible && pulseState.key > 0 && (
            <motion.span
              key={pulseState.key}
              initial={{ scale: 0.35, opacity: 0.85 }}
              animate={{ scale: 2.35, opacity: 0 }}
              transition={{ duration: 0.48, ease: 'easeOut' }}
              className="pointer-events-none absolute -top-2 -left-2 w-5 h-5 rounded-full border-2"
              style={{
                borderColor: pulseColor,
                backgroundColor: `${pulseColor}24`,
              }}
            />
          )}
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
            <path
              d="M4 3L11.2 20.5L13.9 13.9L20.5 11.2L4 3Z"
              fill={pulseColor}
              stroke="#FAF8F5"
              strokeWidth="1.75"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      )}
    </div>
  );
}
