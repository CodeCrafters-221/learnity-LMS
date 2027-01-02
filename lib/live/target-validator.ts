import type { ParsedIllustratorToolCall } from './illustrator-tools';

export interface TargetValidationResult {
  ok: boolean;
  resolved?: 'exact' | 'fuzzy' | 'block_fallback' | 'offscreen' | 'n/a';
  reason?: 'anchor_not_found' | 'file_not_open';
  activeFile?: string;
  visibleAnchors?: string[];
}

function escapeAnchorAttr(anchorId: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
    return CSS.escape(anchorId);
  }
  return anchorId.replace(/"/g, '\\"');
}

function normalizeForExcerptCheck(text: string): string {
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u00AB\u00BB\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function tokenizeWords(normalized: string): string[] {
  return normalized.match(/[\p{L}\p{N}_]+/gu) ?? [];
}

function matchesCodeFilePath(
  requestedFilePath: string | undefined,
  activeCodeFile: string | null | undefined
): boolean {
  if (!requestedFilePath || !activeCodeFile) return true;
  const reqNorm = requestedFilePath
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .toLowerCase();
  const curNorm = activeCodeFile
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .toLowerCase();
  if (!reqNorm || !curNorm) return true;
  if (
    curNorm === reqNorm ||
    curNorm.endsWith(`/${reqNorm}`) ||
    reqNorm.endsWith(`/${curNorm}`)
  ) {
    return true;
  }
  const reqBase = reqNorm.split('/').pop() ?? '';
  const curBase = curNorm.split('/').pop() ?? '';
  return Boolean(reqBase) && reqBase === curBase;
}

function collectVisibleAnchorIds(maxCount = 8): string[] {
  if (typeof document === 'undefined' || typeof window === 'undefined') return [];
  const nodes = Array.from(document.querySelectorAll<HTMLElement>('[data-anchor-id]'));
  const visible: string[] = [];
  const seen = new Set<string>();
  const viewportHeight = window.innerHeight || 800;

  for (const el of nodes) {
    if (visible.length >= maxCount) break;
    const id = el.getAttribute('data-anchor-id')?.trim();
    if (!id || seen.has(id)) continue;
    const rect = el.getBoundingClientRect();
    if (
      rect.width > 0 &&
      rect.height > 0 &&
      rect.bottom > 48 &&
      rect.top < viewportHeight - 16
    ) {
      seen.add(id);
      visible.push(id);
    }
  }
  return visible;
}

function checkExcerptResolution(
  targetEl: HTMLElement,
  excerpt: string
): 'exact' | 'fuzzy' | 'block_fallback' {
  const blockNorm = normalizeForExcerptCheck(
    targetEl.innerText || targetEl.textContent || ''
  );
  const excerptNorm = normalizeForExcerptCheck(excerpt);
  if (!excerptNorm) return 'block_fallback';
  if (blockNorm.includes(excerptNorm)) return 'exact';

  const rawTargetTokens = tokenizeWords(excerptNorm);
  const targetTokens =
    rawTargetTokens.length > 2
      ? rawTargetTokens.filter((t) => t.length >= 2)
      : rawTargetTokens;
  if (targetTokens.length === 0) return 'block_fallback';

  const blockTokenSet = new Set(tokenizeWords(blockNorm));
  let hits = 0;
  for (const tok of targetTokens) {
    if (blockTokenSet.has(tok)) hits += 1;
  }
  return hits / targetTokens.length >= 0.55 ? 'fuzzy' : 'block_fallback';
}

/**
 * Synchronously validates that a parsed illustrator tool call targets an existing
 * DOM anchor or open code file before acknowledging Gemini Live.
 * Safe in SSR/Node environments (`typeof document === 'undefined'`).
 */
export function validateIllustratorToolTarget(
  call: ParsedIllustratorToolCall,
  options?: { activeCodeFile?: string | null }
): TargetValidationResult {
  switch (call.name) {
    case 'clear_focus':
    case 'clear_in_situ':
    case 'open_sketch_card':
    case 'advance_sketch_step':
    case 'close_sketch_card':
      return { ok: true, resolved: 'n/a' };

    case 'highlight_code_lines': {
      const activeFile = options?.activeCodeFile?.trim() || undefined;
      if (call.gesture.filePath && activeFile) {
        if (!matchesCodeFilePath(call.gesture.filePath, activeFile)) {
          return {
            ok: false,
            reason: 'file_not_open',
            activeFile,
          };
        }
      }
      return {
        ok: true,
        resolved: 'exact',
        ...(activeFile ? { activeFile } : {}),
      };
    }

    case 'frame_block':
    case 'underline_excerpt':
    case 'point_at': {
      if (typeof document === 'undefined' || typeof window === 'undefined') {
        return { ok: true, resolved: 'n/a' };
      }

      const selector = `[data-anchor-id="${escapeAnchorAttr(call.gesture.anchorId)}"]`;
      const targetEl = document.querySelector<HTMLElement>(selector);
      if (!targetEl) {
        return {
          ok: false,
          reason: 'anchor_not_found',
          visibleAnchors: collectVisibleAnchorIds(8),
        };
      }

      const rect = targetEl.getBoundingClientRect();
      const viewportHeight = window.innerHeight || 800;
      const isVisible =
        rect.width > 0 &&
        rect.height > 0 &&
        rect.bottom > 64 &&
        rect.top < viewportHeight - 24;

      if (!isVisible) {
        return { ok: true, resolved: 'offscreen' };
      }

      if (call.name === 'underline_excerpt') {
        return {
          ok: true,
          resolved: checkExcerptResolution(targetEl, call.gesture.excerpt),
        };
      }

      if (call.name === 'point_at' && call.gesture.excerpt) {
        return {
          ok: true,
          resolved: checkExcerptResolution(targetEl, call.gesture.excerpt),
        };
      }

      return { ok: true, resolved: 'exact' };
    }
  }
}
