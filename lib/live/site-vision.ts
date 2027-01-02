'use client';

/**
 * Captures both structured DOM context from the current Learnity LMS page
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
