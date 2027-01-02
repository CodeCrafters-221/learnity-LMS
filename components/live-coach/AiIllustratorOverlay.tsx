'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowDown, ArrowUp, Sparkles, X } from 'lucide-react';
import {
  clearInSituGesture,
  setOffscreenTarget,
  useIllustratorBus,
} from '@/lib/live/illustrator-bus';

interface RectBox {
  top: number;
  left: number;
  width: number;
  height: number;
}

interface OverlayGeometry {
  mode: 'frame' | 'underline' | 'code_cursor';
  frameRect: RectBox | null;
  underlineRects: RectBox[];
  label: string;
  anchorX: number;
  anchorY: number;
  offscreen: { direction: 'up' | 'down'; label: string } | null;
}

const USER_INTERACTION_LOCK_MS = 4000;
const STICKY_HEADER_PX = 72;
const BLOCK_SELECTOR = 'p, div, li, tr, td, th, h1, h2, h3, h4, h5, h6, pre, blockquote';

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

/**
 * Finds a DOM Range for `excerpt` inside `root` without mutating React-managed DOM nodes.
 * Normalizes French typography, inserts virtual spaces between sibling blocks, and ignores internal buttons.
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
  const matchIdx = normalized.indexOf(targetNorm);
  if (matchIdx < 0) return null;

  const rawStart = map[matchIdx];
  const rawEndIdx = Math.min(map.length - 1, matchIdx + targetNorm.length - 1);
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
  const userLockUntilRef = useRef<number>(0);
  const autoScrolledGestureIdRef = useRef<string | null>(null);
  const rafRef = useRef<number | null>(null);

  const activeInSitu = bus.activeInSitu;
  const activeInSituId = bus.activeInSituId;
  const dockReservedBottomPx = bus.dockReservedBottomPx;

  const isOverlayGesture = activeInSitu !== null;

  // Track active user scroll/typing to enforce anti-hijack scroll policy (4s lock)
  useEffect(() => {
    const stampUserActivity = () => {
      userLockUntilRef.current = Date.now() + USER_INTERACTION_LOCK_MS;
    };
    window.addEventListener('wheel', stampUserActivity, { passive: true });
    window.addEventListener('touchmove', stampUserActivity, { passive: true });
    window.addEventListener('keydown', stampUserActivity, { passive: true });
    return () => {
      window.removeEventListener('wheel', stampUserActivity);
      window.removeEventListener('touchmove', stampUserActivity);
      window.removeEventListener('keydown', stampUserActivity);
    };
  }, []);

  const recomputeGeometry = useCallback(() => {
    if (!activeInSitu) {
      setGeometry(null);
      setOffscreenTarget(null);
      return;
    }

    if (activeInSitu.kind === 'highlight_code_lines') {
      const codeRect = findMonacoHighlightRect();
      if (!codeRect) {
        setGeometry(null);
        setOffscreenTarget(null);
        return;
      }
      setOffscreenTarget(null);
      setGeometry({
        mode: 'code_cursor',
        frameRect: null,
        underlineRects: [],
        label: activeInSitu.label || `Lignes ${activeInSitu.startLine}–${activeInSitu.endLine}`,
        anchorX: Math.max(12, codeRect.left - 8),
        anchorY: Math.max(STICKY_HEADER_PX, codeRect.top + 4),
        offscreen: null,
      });
      return;
    }

    const targetEl = findAnchorElement(activeInSitu.anchorId);
    if (!targetEl) {
      setGeometry(null);
      setOffscreenTarget(null);
      return;
    }

    const rect = targetEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      setGeometry(null);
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

    const label =
      activeInSitu.label ||
      targetEl.getAttribute('data-anchor-label') ||
      activeInSitu.anchorId;

    // Gentle auto-scroll ONLY once per gesture and ONLY when user isn't interacting
    if (
      visibleRatio < 0.65 &&
      autoScrolledGestureIdRef.current !== activeInSituId &&
      Date.now() > userLockUntilRef.current
    ) {
      autoScrolledGestureIdRef.current = activeInSituId;
      const targetCenterY = window.scrollY + rect.top - safeTop - 24;
      window.scrollTo({
        top: Math.max(0, targetCenterY),
        behavior: prefersReducedMotion ? 'auto' : 'smooth',
      });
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
          setGeometry({
            mode: 'underline',
            frameRect: null,
            underlineRects: clientRects,
            label,
            anchorX: first.left,
            anchorY: first.top,
            offscreen,
          });
          return;
        }
      }
    }

    const pad = 6;
    setGeometry({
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
    });
  }, [activeInSitu, activeInSituId, dockReservedBottomPx, prefersReducedMotion]);

  useEffect(() => {
    if (!isOverlayGesture) {
      setOffscreenTarget(null);
      return;
    }

    const scheduleMeasure = () => {
      if (rafRef.current !== null) return;
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = null;
        recomputeGeometry();
      });
    };

    scheduleMeasure();

    // Retry briefly for Monaco code decorations which render asynchronously
    let codeRetryTimer: number | null = null;
    if (activeInSitu?.kind === 'highlight_code_lines') {
      codeRetryTimer = window.setTimeout(scheduleMeasure, 90);
    }

    const targetEl =
      activeInSitu && activeInSitu.kind !== 'highlight_code_lines'
        ? findAnchorElement(activeInSitu.anchorId)
        : null;
    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(scheduleMeasure)
        : null;
    if (resizeObserver) {
      resizeObserver.observe(document.documentElement);
      if (targetEl) resizeObserver.observe(targetEl);
    }

    window.addEventListener('scroll', scheduleMeasure, { capture: true, passive: true });
    window.addEventListener('resize', scheduleMeasure, { passive: true });
    window.addEventListener('learnity-sidebar-change', scheduleMeasure);

    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (codeRetryTimer !== null) {
        window.clearTimeout(codeRetryTimer);
      }
      resizeObserver?.disconnect();
      window.removeEventListener('scroll', scheduleMeasure, { capture: true });
      window.removeEventListener('resize', scheduleMeasure);
      window.removeEventListener('learnity-sidebar-change', scheduleMeasure);
    };
  }, [isOverlayGesture, activeInSitu, recomputeGeometry]);

  const handleFollowOffscreen = useCallback(() => {
    if (
      !activeInSitu ||
      (activeInSitu.kind !== 'frame_block' && activeInSitu.kind !== 'underline_excerpt')
    ) {
      return;
    }
    const targetEl = findAnchorElement(activeInSitu.anchorId);
    if (!targetEl) return;
    userLockUntilRef.current = 0;
    const rect = targetEl.getBoundingClientRect();
    const targetTop = Math.max(0, window.scrollY + rect.top - STICKY_HEADER_PX - 24);
    window.scrollTo({
      top: targetTop,
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
    });
  }, [activeInSitu, prefersReducedMotion]);

  if (!isOverlayGesture || !geometry) return null;

  const showCursor = !geometry.offscreen;
  const cursorX = Math.max(6, Math.min(window.innerWidth - 36, geometry.anchorX - 4));
  const cursorY = Math.max(STICKY_HEADER_PX, Math.min(window.innerHeight - 36, geometry.anchorY - 4));
  const badgeTop = Math.max(STICKY_HEADER_PX + 6, geometry.anchorY - 30);
  const badgeLeft = Math.max(36, Math.min(window.innerWidth - 260, geometry.anchorX + 18));

  return (
    <div
      data-illustrator-overlay
      className="fixed inset-0 pointer-events-none z-40 overflow-hidden"
    >
      {/* Offscreen clickable follow beacon */}
      {geometry.offscreen ? (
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
                fill="rgba(255, 82, 24, 0.045)"
                stroke="#FF5218"
                strokeWidth={2.75}
                strokeLinecap="round"
                strokeLinejoin="round"
                initial={prefersReducedMotion ? { pathLength: 1, opacity: 1 } : { pathLength: 0, opacity: 0.4 }}
                animate={{ pathLength: 1, opacity: 1 }}
                transition={{ duration: prefersReducedMotion ? 0 : 0.36, ease: 'easeOut' }}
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
                  transition={{ duration: prefersReducedMotion ? 0 : 0.2 }}
                  className="fixed rounded-[3px]"
                  style={{
                    top: r.top - 1,
                    left: r.left - 2,
                    width: r.width + 4,
                    height: r.height + 2,
                    backgroundColor: 'rgba(252, 224, 104, 0.32)',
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
                      duration: prefersReducedMotion ? 0 : 0.28,
                      delay: prefersReducedMotion ? 0 : idx * 0.06,
                      ease: 'easeOut',
                    }}
                  />
                </svg>
              </div>
            ))}

          {/* Persistent animated SVG pointer arrow gliding smoothly via translate3d */}
          {showCursor && (
            <div
              className="fixed top-0 left-0 will-change-transform drop-shadow-md"
              style={{
                transform: `translate3d(${cursorX}px, ${cursorY}px, 0)`,
                transition: prefersReducedMotion
                  ? 'none'
                  : 'transform 0.45s cubic-bezier(0.22, 1, 0.36, 1)',
              }}
            >
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
                <path
                  d="M4 3L11.2 20.5L13.9 13.9L20.5 11.2L4 3Z"
                  fill="#FF5218"
                  stroke="#FAF8F5"
                  strokeWidth="1.75"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
          )}

          {/* Discreet floating label pill (hidden on code_cursor because Monaco renders its own badge) */}
          {geometry.mode !== 'code_cursor' && (
            <motion.div
              key={`badge-${activeInSituId ?? 'active'}`}
              initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 6, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: prefersReducedMotion ? 0 : 0.22, ease: 'easeOut' }}
              className="fixed inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#141413] text-[#FAF8F5] border border-[#FF5218]/65 shadow-md text-[11px] font-bold"
              style={{ top: badgeTop, left: badgeLeft }}
            >
              <Sparkles className="w-3 h-3 text-[#FF5218] shrink-0" />
              <span className="max-w-[210px] truncate">{geometry.label}</span>
            </motion.div>
          )}
        </div>
      )}
    </div>
  );
}
