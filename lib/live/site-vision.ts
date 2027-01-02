'use client';

import { getDockReservedBottomPx } from '@/lib/live/illustrator-bus';

/**
 * Captures both structured viewport-aware DOM anchor context from the current Learnity LMS page
 * and JPEG video frames from screen/tab sharing or camera for Gemini Live multimodal vision.
 */

let sharedCaptureCanvas: HTMLCanvasElement | null = null;
let sharedDiffCanvas: HTMLCanvasElement | null = null;

function getSharedCanvas(width: number, height: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  if (!sharedCaptureCanvas) {
    sharedCaptureCanvas = document.createElement('canvas');
  }
  if (sharedCaptureCanvas.width !== width) sharedCaptureCanvas.width = width;
  if (sharedCaptureCanvas.height !== height) sharedCaptureCanvas.height = height;
  return sharedCaptureCanvas;
}

function computeFrameLumaFingerprint(video: HTMLVideoElement): Uint8Array | null {
  if (typeof document === 'undefined') return null;
  if (!sharedDiffCanvas) {
    sharedDiffCanvas = document.createElement('canvas');
    sharedDiffCanvas.width = 16;
    sharedDiffCanvas.height = 16;
  }
  const ctx = sharedDiffCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(video, 0, 0, 16, 16);
  const data = ctx.getImageData(0, 0, 16, 16).data;
  const luma = new Uint8Array(256);
  for (let i = 0; i < 256; i += 1) {
    const idx = i * 4;
    luma[i] = (data[idx] * 77 + data[idx + 1] * 150 + data[idx + 2] * 29) >> 8;
  }
  return luma;
}

function isExcludedNode(el: Element): boolean {
  return Boolean(
    el.closest(
      '[data-live-coach-panel], [data-live-illustrator-dock], [data-illustrator-dock], [data-illustrator-overlay]'
    )
  );
}

function extractCleanText(el: HTMLElement, maxLen: number): string {
  const raw = (el.innerText || el.textContent || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!raw) return '';
  return raw.length > maxLen ? `${raw.slice(0, maxLen - 1)}…` : raw;
}

function getSafeViewportBounds(): { top: number; bottom: number } {
  const reservedBottom = getDockReservedBottomPx();
  const top = 64;
  const bottom = Math.max(top + 120, window.innerHeight - reservedBottom);
  return { top, bottom };
}

function classifyVisibility(
  rect: DOMRect,
  bounds: { top: number; bottom: number }
): { status: 'VISIBLE' | 'HORS-ECRAN HAUT' | 'HORS-ECRAN BAS'; ratio: number } {
  if (rect.height <= 0 || rect.width <= 0) {
    return { status: 'HORS-ECRAN BAS', ratio: 0 };
  }
  const visibleTop = Math.max(rect.top, bounds.top);
  const visibleBottom = Math.min(rect.bottom, bounds.bottom);
  const overlap = Math.max(0, visibleBottom - visibleTop);
  const ratio = overlap / Math.min(rect.height, bounds.bottom - bounds.top);

  if (overlap > 12) {
    return { status: 'VISIBLE', ratio: Math.min(1, ratio) };
  }
  if (rect.bottom <= bounds.top + 12) {
    return { status: 'HORS-ECRAN HAUT', ratio: 0 };
  }
  return { status: 'HORS-ECRAN BAS', ratio: 0 };
}

function captureSelectionSummary(): string | null {
  if (typeof window === 'undefined' || !window.getSelection) return null;
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed) return null;
  const text = selection.toString().replace(/\s+/g, ' ').trim();
  if (!text) return null;

  let anchorId: string | null = null;
  const anchorNode = selection.anchorNode;
  if (anchorNode) {
    const parentEl =
      anchorNode.nodeType === Node.ELEMENT_NODE
        ? (anchorNode as Element)
        : anchorNode.parentElement;
    anchorId = parentEl?.closest('[data-anchor-id]')?.getAttribute('data-anchor-id') ?? null;
  }

  const clipped = text.length > 220 ? `${text.slice(0, 219)}…` : text;
  return anchorId
    ? `Sélection élève (dans ${anchorId}): "${clipped}"`
    : `Sélection élève: "${clipped}"`;
}

/**
 * Captures a viewport-aware semantic anchor map (`[data-anchor-id]`) with real
 * visibility status (`VISIBLE`, `HORS-ECRAN HAUT`, `HORS-ECRAN BAS`) and current
 * user text selection so Gemini Live knows exactly what the learner is looking at.
 */
export function captureLearnityAnchorMap(maxChars = 1800): string {
  if (typeof document === 'undefined' || typeof window === 'undefined') return '';

  const parts: string[] = [];
  const path = window.location.pathname;
  if (document.title) {
    parts.push(`Page: ${document.title} (${path})`);
  }

  const bounds = getSafeViewportBounds();
  const selectionLine = captureSelectionSummary();
  if (selectionLine) {
    parts.push(selectionLine);
  }

  const allAnchors = Array.from(
    document.querySelectorAll<HTMLElement>('[data-anchor-id]')
  ).filter((el) => {
    if (isExcludedNode(el)) return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  });

  if (allAnchors.length > 0) {
    const topLevelAnchors: HTMLElement[] = [];
    const subAnchorsByParent = new Map<string, string[]>();

    for (const el of allAnchors) {
      const id = el.getAttribute('data-anchor-id') ?? '';
      if (!id) continue;
      const colonIdx = id.indexOf(':');
      if (colonIdx > 0) {
        const parentId = id.slice(0, colonIdx);
        const list = subAnchorsByParent.get(parentId) ?? [];
        list.push(id);
        subAnchorsByParent.set(parentId, list);
      } else {
        topLevelAnchors.push(el);
      }
    }

    const entries = topLevelAnchors.map((el) => {
      const id = el.getAttribute('data-anchor-id') ?? '';
      const kind = el.getAttribute('data-anchor-kind') ?? 'block';
      const label = el.getAttribute('data-anchor-label') ?? '';
      const rect = el.getBoundingClientRect();
      const vis = classifyVisibility(rect, bounds);
      const subIds = subAnchorsByParent.get(id) ?? [];
      return { el, id, kind, label, vis, subIds };
    });

    const visibleEntries = entries.filter((e) => e.vis.status === 'VISIBLE');
    const aboveEntries = entries.filter((e) => e.vis.status === 'HORS-ECRAN HAUT').slice(-2);
    const belowEntries = entries.filter((e) => e.vis.status === 'HORS-ECRAN BAS').slice(0, 3);

    const lines: string[] = [];
    let budget = Math.max(400, maxChars - parts.join('\n').length - 120);

    const pushLine = (line: string) => {
      if (budget <= 0) return;
      const trimmed = line.length > budget ? `${line.slice(0, Math.max(0, budget - 1))}…` : line;
      lines.push(trimmed);
      budget -= trimmed.length + 1;
    };

    for (const entry of aboveEntries) {
      const titlePart = entry.label ? ` "${entry.label}"` : '';
      pushLine(`[${entry.id} | ${entry.kind} | HORS-ECRAN HAUT]${titlePart}`);
    }

    const perVisibleBudget =
      visibleEntries.length > 0
        ? Math.max(180, Math.floor((budget * 0.78) / visibleEntries.length))
        : 240;

    for (const entry of visibleEntries) {
      const pct = Math.round(entry.vis.ratio * 100);
      const excerpt = extractCleanText(entry.el, Math.min(340, perVisibleBudget));
      const subPart =
        entry.subIds.length > 0 ? ` (sous-ancres: ${entry.subIds.slice(0, 6).join(', ')})` : '';
      const labelPart = entry.label ? ` «${entry.label}»` : '';
      pushLine(
        `[${entry.id} | ${entry.kind} | VISIBLE ${pct}%]${labelPart}${subPart}: ${excerpt}`
      );
    }

    for (const entry of belowEntries) {
      const titlePart = entry.label ? ` "${entry.label}"` : '';
      const preview = extractCleanText(entry.el, 90);
      pushLine(`[${entry.id} | ${entry.kind} | HORS-ECRAN BAS]${titlePart}: ${preview}`);
    }

    if (lines.length > 0) {
      parts.push(`Carte des blocs de la page (ancres data-anchor-id):\n${lines.join('\n')}`);
      return parts.join('\n\n').slice(0, maxChars + 400);
    }
  }

  // Fallback for pages without explicit [data-anchor-id]:
  // Auto-tag top-level content sections/blocks inside <main> with stable `auto-sec-N` anchors
  // so focus_element can scroll, highlight, and display location on 100% of Learnity pages.
  const mainRoot = document.querySelector<HTMLElement>('main') ?? document.body;
  if (mainRoot) {
    const autoLines: string[] = [];
    const capturedElements = new Set<HTMLElement>();
    let collected = 0;
    let autoIndex = 0;
    const candidates = mainRoot.querySelectorAll<HTMLElement>(
      'section, article, [role="region"], h1, h2, h3, p, pre, blockquote'
    );

    for (const el of candidates) {
      if (collected >= maxChars || autoIndex >= 14) break;
      if (isExcludedNode(el)) continue;
      if (el.closest('nav, footer, script, style, svg')) continue;

      let ancestor = el.parentElement;
      let alreadyCaptured = false;
      while (ancestor && ancestor !== mainRoot) {
        if (capturedElements.has(ancestor)) {
          alreadyCaptured = true;
          break;
        }
        ancestor = ancestor.parentElement;
      }
      if (alreadyCaptured) continue;

      const rect = el.getBoundingClientRect();
      if (rect.width < 40 || rect.height < 16) continue;
      const txt = extractCleanText(el, Math.min(260, maxChars - collected));
      if (txt.length < 12) continue;

      const vis = classifyVisibility(rect, bounds);
      // Include visible blocks + up to 3 nearby offscreen sections so the coach can guide there
      if (vis.status !== 'VISIBLE' && autoIndex >= 10) continue;

      autoIndex += 1;
      const existingId = el.getAttribute('data-anchor-id');
      const anchorId = existingId || `auto-sec-${autoIndex}`;
      const headingText = el
        .querySelector<HTMLElement>('h1, h2, h3, h4')
        ?.textContent?.replace(/\s+/g, ' ')
        .trim();
      const autoLabel =
        el.getAttribute('data-anchor-label') ||
        (headingText && headingText.length >= 2
          ? headingText.slice(0, 48)
          : txt.slice(0, 44));

      if (!existingId) {
        el.setAttribute('data-anchor-id', anchorId);
        el.setAttribute('data-anchor-kind', 'section');
        el.setAttribute('data-anchor-label', autoLabel);
      }

      capturedElements.add(el);
      const visLabel =
        vis.status === 'VISIBLE'
          ? `VISIBLE ${Math.round(vis.ratio * 100)}%`
          : vis.status;
      const line = `[${anchorId} | section | ${visLabel}] «${autoLabel}»: ${txt}`;
      autoLines.push(line);
      collected += line.length + 1;
    }

    if (autoLines.length > 0) {
      parts.push(`Carte des sections de la page (ancres data-anchor-id):\n${autoLines.join('\n')}`);
    }
  }

  return parts.join('\n\n').slice(0, maxChars + 400);
}

/**
 * Backward-compatible alias delegating to the viewport-aware anchor map.
 */
export function captureLearnityPageSnapshot(maxChars = 1800): string {
  return captureLearnityAnchorMap(maxChars);
}

/**
 * Captures a single JPEG frame (base64, without data-url prefix) from a playing HTMLVideoElement.
 * Reuses a single offscreen canvas to avoid GC churn.
 */
export function captureVideoFrameBase64(
  video: HTMLVideoElement,
  options?: { maxWidth?: number; quality?: number }
): string | null {
  if (!video || video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
    return null;
  }

  const maxWidth = options?.maxWidth ?? 768;
  const quality = options?.quality ?? 0.65;

  const scale = Math.min(1, maxWidth / video.videoWidth);
  const width = Math.max(1, Math.round(video.videoWidth * scale));
  const height = Math.max(1, Math.round(video.videoHeight * scale));

  const canvas = getSharedCanvas(width, height);
  if (!canvas) return null;

  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(video, 0, 0, width, height);

  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  const commaIdx = dataUrl.indexOf(',');
  return commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : null;
}

/**
 * Stateful frame capturer that skips redundant identical frames to save bandwidth
 * and multimodal tokens while still sending a periodic refresh frame every ~12s.
 */
export function createAdaptiveVideoFrameCapturer(options?: {
  maxWidth?: number;
  quality?: number;
  minDiffThreshold?: number;
  forceRefreshMs?: number;
}) {
  const minDiffThreshold = options?.minDiffThreshold ?? 4.5;
  const forceRefreshMs = options?.forceRefreshMs ?? 12_000;
  let lastFingerprint: Uint8Array | null = null;
  let lastSentAt = 0;

  return {
    captureIfChanged(video: HTMLVideoElement, now = Date.now()): string | null {
      if (!video || video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
        return null;
      }

      const nextFingerprint = computeFrameLumaFingerprint(video);
      const shouldForce = now - lastSentAt >= forceRefreshMs;

      if (!shouldForce && lastFingerprint && nextFingerprint) {
        let totalDiff = 0;
        for (let i = 0; i < nextFingerprint.length; i += 1) {
          totalDiff += Math.abs(nextFingerprint[i] - lastFingerprint[i]);
        }
        const meanDiff = totalDiff / nextFingerprint.length;
        if (meanDiff < minDiffThreshold) {
          return null;
        }
      }

      const frame = captureVideoFrameBase64(video, {
        maxWidth: options?.maxWidth,
        quality: options?.quality,
      });
      if (frame) {
        lastFingerprint = nextFingerprint;
        lastSentAt = now;
      }
      return frame;
    },
    reset() {
      lastFingerprint = null;
      lastSentAt = 0;
    },
  };
}
