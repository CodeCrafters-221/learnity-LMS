'use client';

/**
 * Captures both structured DOM context from the current Learnity LMS page
 * and JPEG video frames from screen/tab sharing or camera for Gemini Live multimodal vision.
 */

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

  return parts.join('\n\n').slice(0, maxChars + 400);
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
