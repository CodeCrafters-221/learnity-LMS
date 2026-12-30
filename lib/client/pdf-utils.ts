'use client';

import type { jsPDF } from 'jspdf';

/**
 * Normalizes typography characters that jsPDF's built-in WinAnsi Helvetica
 * font can render poorly (curly apostrophes, narrow no-break spaces, dashes).
 */
export function sanitizePdfText(value: string): string {
  return (value ?? '')
    .replace(/[\u2018\u2019\u201A\u201B]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
    .replace(/[\u00A0\u202F\u2007]/g, ' ')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
}

/**
 * Fetches a same-origin image asset and converts it to a base64 Data URL for jsPDF.
 */
export async function loadImageAsDataUrl(url: string): Promise<string | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('read failed'));
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

/**
 * Generates a crisp PNG QR code Data URL for embedding in jsPDF documents.
 */
export async function generateQrDataUrl(
  text: string,
  size = 180
): Promise<string | null> {
  try {
    const QRCode = await import('qrcode');
    return await QRCode.toDataURL(text, {
      width: size,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#141413',
        light: '#FFFFFF',
      },
    });
  } catch {
    return null;
  }
}

/**
 * Computes the largest font size (between minSize and maxSize) at which `text`
 * fits within `maxWidth` using the document's currently selected font style.
 */
export function fitTextFontSize(
  doc: jsPDF,
  text: string,
  maxWidth: number,
  maxSize: number,
  minSize: number
): number {
  let size = maxSize;
  while (size > minSize) {
    doc.setFontSize(size);
    if (doc.getTextWidth(text) <= maxWidth) {
      return size;
    }
    size -= 0.5;
  }
  doc.setFontSize(minSize);
  return minSize;
}
