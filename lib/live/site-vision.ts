'use client';

/**
 * Captures both structured DOM context (including data-section-id anchors)
 * from the current Learnity LMS page and JPEG video frames from screen/tab
 * sharing or camera for Gemini Live multimodal vision & visual guidance.
 */

export interface PageSectionSummary {
  sectionId: string;
  label: string;
  excerpt: string;
}

/**
 * Lists all focusable lesson/page sections carrying a `data-section-id` attribute.
 */
export function listPageSections(maxSections = 24): PageSectionSummary[] {
  if (typeof document === 'undefined') return [];

  const nodes = Array.from(document.querySelectorAll<HTMLElement>('[data-section-id]')).filter(
    (el) => !el.closest('[data-live-coach-panel]') && !el.closest('[aria-hidden="true"]')
  );

  const seen = new Set<string>();
  const results: PageSectionSummary[] = [];

  for (const el of nodes) {
    const sectionId = el.getAttribute('data-section-id')?.trim();
    if (!sectionId || seen.has(sectionId)) continue;
    seen.add(sectionId);

    const explicitLabel = el.getAttribute('data-section-label')?.trim();
    const heading = el.querySelector('h1, h2, h3, h4, p')?.textContent?.trim();
    const rawText = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
    const label = (explicitLabel || heading || sectionId).slice(0, 80);
    const excerpt = rawText.slice(0, 140);

    results.push({ sectionId, label, excerpt });
    if (results.length >= maxSections) break;
  }

  return results;
}

export function captureLearnityPageSnapshot(maxChars = 1800): string {
  if (typeof document === 'undefined') return '';

  const parts: string[] = [];
  const path = window.location.pathname;
  if (document.title) {
    parts.push(`Page: ${document.title} (${path})`);
  }

  const headings = Array.from(document.querySelectorAll('h1, h2'))
    .filter((el) => !el.closest('[data-live-coach-panel]'))
    .map((el) => el.textContent?.trim() ?? '')
    .filter(Boolean)
    .slice(0, 6);

  if (headings.length > 0) {
    parts.push(`Titres visibles: ${headings.join(' | ')}`);
  }

  const sections = listPageSections(20);
  if (sections.length > 0) {
    const sectionLines = sections.map(
      (s) => `- ${s.sectionId} ("${s.label}"): ${s.excerpt.slice(0, 90)}`
    );
    parts.push(`[Sections disponibles pour focus_lesson_section]\n${sectionLines.join('\n')}`);
  }

  const mainRoot = document.querySelector('main') ?? document.body;
  if (mainRoot) {
    const clone = mainRoot.cloneNode(true) as HTMLElement;
    clone
      .querySelectorAll('[data-live-coach-panel], script, style, svg, nav, footer')
      .forEach((node) => node.remove());
    const text = (clone.innerText || clone.textContent || '')
      .replace(/\s+/g, ' ')
      .trim();
    if (text) {
      parts.push(`Contenu visible sur la page:\n${text.slice(0, maxChars)}`);
    }
  }

  return parts.join('\n\n').slice(0, maxChars + 1400);
}

/**
 * Captures a single JPEG frame (base64, without data-url prefix) from a playing HTMLVideoElement.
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

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(video, 0, 0, width, height);

  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  const commaIdx = dataUrl.indexOf(',');
  return commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : null;
}
