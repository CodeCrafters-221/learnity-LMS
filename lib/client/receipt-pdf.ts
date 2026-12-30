'use client';

import type { PaymentRecord } from '@/lib/core/types';
import { getContactEmail } from '@/lib/seo/config';

function formatPaymentMethod(method: PaymentRecord['method']): string {
  switch (method) {
    case 'whatsapp':
      return 'WhatsApp (Wave / Orange Money)';
    case 'paydunya':
      return 'PayDunya';
    case 'wave':
      return 'Wave';
    case 'orange_money':
      return 'Orange Money';
    case 'visa':
      return 'Carte Visa';
  }
}

function formatFcfa(amount: number): string {
  // Use regular spaces so jsPDF Helvetica never renders odd narrow-nbsp glyphs
  return `${Math.round(amount)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} FCFA`;
}

function formatReceiptDate(rawDate: string, paymentId?: string): string {
  const normalized = (rawDate ?? '').trim().toLowerCase();
  const isTodayLabel = !normalized || normalized.includes('aujourd');

  if (isTodayLabel) {
    // Recover exact timestamp from payment id (e.g. pay_1734567890123) when available
    const match = paymentId?.match(/(\d{12,13})/);
    const dt = match ? new Date(Number(match[1])) : new Date();
    if (!Number.isNaN(dt.getTime())) {
      const datePart = dt.toLocaleDateString('fr-FR', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      });
      const timePart = dt.toLocaleTimeString('fr-FR', {
        hour: '2-digit',
        minute: '2-digit',
      });
      return `${datePart} à ${timePart}`;
    }
  }

  const parsed = Date.parse(rawDate);
  if (!Number.isNaN(parsed)) {
    return new Date(parsed).toLocaleDateString('fr-FR', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });
  }

  return rawDate;
}

async function loadImageAsDataUrl(url: string): Promise<string | null> {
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

async function renderWhatsAppLogoPng(size = 128): Promise<string | null> {
  if (typeof document === 'undefined') return null;
  try {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64">
      <circle cx="32" cy="32" r="30" fill="#25D366"/>
      <path fill="#FFFFFF" d="M32 13.5c-10.2 0-18.5 8.2-18.5 18.3 0 3.2.8 6.4 2.4 9.1L13.3 50l9.4-2.5c2.7 1.5 5.9 2.3 9.3 2.3 10.2 0 18.5-8.2 18.5-18.3S42.2 13.5 32 13.5zm0 33.1c-2.8 0-5.6-.8-8-2.2l-.6-.3-5.6 1.5 1.5-5.4-.4-.6c-1.5-2.4-2.3-5.1-2.3-8 0-8.4 6.9-15.2 15.4-15.2s15.4 6.8 15.4 15.2S40.5 46.6 32 46.6zm8.4-11.4c-.5-.2-2.7-1.3-3.1-1.5-.4-.1-.7-.2-1 .2-.3.5-1.2 1.5-1.4 1.8-.3.3-.5.3-1 .1-2.7-1.3-4.5-2.4-6.3-5.4-.5-.8.5-.7 1.3-2.5.1-.3.1-.6 0-.8-.1-.2-1-2.5-1.4-3.4-.4-.9-.7-.7-1-.8h-.9c-.3 0-.8.1-1.2.6-.4.5-1.6 1.6-1.6 3.8s1.6 4.4 1.9 4.7c.2.3 3.2 4.9 7.8 6.9 2.9 1.3 4 1.4 5.5 1.1.9-.1 2.7-1.1 3.1-2.2.4-1.1.4-2 .3-2.2-.2-.1-.5-.3-1-.5z"/>
    </svg>`;
    const img = new Image();
    const encoded = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('svg load failed'));
      img.src = encoded;
    });
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, size, size);
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

export interface DownloadReceiptOptions {
  userEmail?: string;
  userName?: string;
}

/**
 * Generates and downloads a harmonized A4 PDF receipt for a payment,
 * including the Learnity logo (header & official signature seal) and
 * the WhatsApp badge when paid via WhatsApp.
 */
export async function downloadPaymentReceiptPdf(
  payment: PaymentRecord,
  options: DownloadReceiptOptions = {}
): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'a4',
  });

  const pageW = doc.internal.pageSize.getWidth(); // 595.28
  const pageH = doc.internal.pageSize.getHeight(); // 841.89
  const marginX = 44;
  const contentW = pageW - marginX * 2;

  const isWhatsApp = payment.method === 'whatsapp';
  const receiptDateLabel = formatReceiptDate(payment.date, payment.id);
  const [logoInk, logoOrange, whatsAppIcon] = await Promise.all([
    loadImageAsDataUrl('/assets/aistudio/learnity-symbole-encre_d6a72ff1.png'),
    loadImageAsDataUrl('/assets/aistudio/learnity-symbole-orange_bec329c0.png'),
    isWhatsApp ? renderWhatsAppLogoPng(128) : Promise.resolve(null),
  ]);

  // Colors
  const INK: [number, number, number] = [20, 20, 19];
  const MUTED: [number, number, number] = [110, 107, 101];
  const SUBTLE: [number, number, number] = [150, 146, 138];
  const CREAM: [number, number, number] = [250, 248, 245];
  const BORDER: [number, number, number] = [232, 229, 222];
  const ORANGE: [number, number, number] = [255, 82, 24];
  const GREEN_BG: [number, number, number] = [234, 247, 239];
  const GREEN_BORDER: [number, number, number] = [184, 228, 201];
  const GREEN_TEXT: [number, number, number] = [21, 128, 61];
  const WHATSAPP_GREEN: [number, number, number] = [37, 211, 102];

  // Outer warm canvas background
  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, pageW, pageH, 'F');

  // Top brand accent strip
  doc.setFillColor(...ORANGE);
  doc.rect(0, 0, pageW, 8, 'F');

  // Soft outer frame card (harmonized A4 composition)
  doc.setFillColor(...CREAM);
  doc.roundedRect(marginX - 10, 32, contentW + 20, 108, 14, 14, 'F');
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(1);
  doc.roundedRect(marginX - 10, 32, contentW + 20, 108, 14, 14, 'S');

  // Header left: Learnity Logo + wordmark
  if (logoInk) {
    doc.addImage(logoInk, 'PNG', marginX + 12, 58, 38, 38);
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.setTextColor(...INK);
  doc.text('learnity', marginX + (logoInk ? 58 : 12), 81);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(...MUTED);
  doc.text('Plateforme LMS & Renforcement UNCHK', marginX + (logoInk ? 58 : 12), 96);

  // Header right: Receipt title & reference badge
  const rightX = pageW - marginX - 12;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...ORANGE);
  doc.text('REÇU DE PAIEMENT OFFICIEL', rightX, 62, { align: 'right' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(...INK);
  doc.text(payment.reference, rightX, 82, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.2);
  doc.setTextColor(...MUTED);
  doc.text(`Émis le ${receiptDateLabel}`, rightX, 98, { align: 'right' });

  // Status Confirmation Banner
  let y = 166;
  doc.setFillColor(...GREEN_BG);
  doc.setDrawColor(...GREEN_BORDER);
  doc.setLineWidth(1);
  doc.roundedRect(marginX, y, contentW, isWhatsApp ? 58 : 48, 12, 12, 'FD');

  // Checkmark circle on left (or WhatsApp logo if WhatsApp!)
  if (isWhatsApp && whatsAppIcon) {
    doc.addImage(whatsAppIcon, 'PNG', marginX + 16, y + 13, 32, 32);
  } else {
    doc.setFillColor(...GREEN_TEXT);
    doc.circle(marginX + 30, y + 24, 11, 'F');
    doc.setDrawColor(255, 255, 255);
    doc.setLineWidth(2);
    doc.line(marginX + 25, y + 24, marginX + 28.5, y + 28);
    doc.line(marginX + 28.5, y + 28, marginX + 35, y + 20);
  }

  const bannerTextX = marginX + (isWhatsApp && whatsAppIcon ? 60 : 52);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(...GREEN_TEXT);
  doc.text(
    isWhatsApp
      ? 'Paiement validé avec succès via WhatsApp'
      : 'Paiement validé avec succès',
    bannerTextX,
    y + (isWhatsApp ? 25 : 28)
  );
  if (isWhatsApp) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.2);
    doc.setTextColor(34, 96, 61);
    doc.text(
      'Règlement vérifié et confirmé par l’équipe Learnity (Wave / Orange Money).',
      bannerTextX,
      y + 41
    );
  }

  // Two-column details section (harmonized spacing)
  y += isWhatsApp ? 82 : 72;
  const colGap = 16;
  const colW = (contentW - colGap) / 2;

  // Emitter card
  doc.setFillColor(...CREAM);
  doc.setDrawColor(...BORDER);
  doc.roundedRect(marginX, y, colW, 92, 12, 12, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...SUBTLE);
  doc.text('ÉMETTEUR', marginX + 16, y + 22);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(...INK);
  doc.text('Learnity LMS', marginX + 16, y + 42);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(...MUTED);
  doc.text('Formation Tech & Renforcement UNCHK', marginX + 16, y + 58);
  doc.text(`Dakar, Sénégal · ${getContactEmail()}`, marginX + 16, y + 73);

  // Client card
  const clientX = marginX + colW + colGap;
  doc.setFillColor(...CREAM);
  doc.setDrawColor(...BORDER);
  doc.roundedRect(clientX, y, colW, 92, 12, 12, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...SUBTLE);
  doc.text('FACTURÉ À', clientX + 16, y + 22);

  const rawName = (options.userName || payment.userName || '').trim();
  const displayName = rawName || 'Apprenant Learnity';

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(...INK);
  const nameLines = doc.splitTextToSize(displayName, colW - 32) as string[];
  doc.text(nameLines[0] ?? displayName, clientX + 16, y + 42);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(...MUTED);
  if (options.userEmail) {
    const emailLines = doc.splitTextToSize(options.userEmail, colW - 32) as string[];
    doc.text(emailLines[0] ?? options.userEmail, clientX + 16, y + 58);
    doc.text('Compte apprenant vérifié', clientX + 16, y + 73);
  } else {
    doc.text('Compte apprenant vérifié', clientX + 16, y + 58);
  }

  // Transaction details table
  y += 118;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...SUBTLE);
  doc.text('DÉTAIL DE LA TRANSACTION', marginX, y);

  y += 10;
  doc.setDrawColor(...BORDER);
  doc.roundedRect(marginX, y, contentW, 186, 12, 12, 'S');

  // Table Header
  doc.setFillColor(...INK);
  doc.roundedRect(marginX, y, contentW, 34, 12, 12, 'F');
  // Square off bottom corners of header bar
  doc.rect(marginX, y + 22, contentW, 12, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(255, 255, 255);
  doc.text('DÉSIGNATION', marginX + 16, y + 21);
  doc.text('MÉTHODE', marginX + 260, y + 21);
  doc.text('MONTANT', pageW - marginX - 16, y + 21, { align: 'right' });

  // Row 1: Main offer / course
  const row1Y = y + 60;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...INK);
  const labelLines = doc.splitTextToSize(payment.label, 225) as string[];
  doc.text(labelLines.slice(0, 2), marginX + 16, row1Y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(...MUTED);
  if (isWhatsApp && whatsAppIcon) {
    doc.addImage(whatsAppIcon, 'PNG', marginX + 260, row1Y - 10, 14, 14);
    doc.text('WhatsApp', marginX + 279, row1Y + 1);
  } else {
    doc.text(formatPaymentMethod(payment.method), marginX + 260, row1Y);
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...INK);
  doc.text(formatFcfa(payment.amountFcfa), pageW - marginX - 16, row1Y, {
    align: 'right',
  });

  // Divider
  doc.setDrawColor(240, 237, 230);
  doc.line(marginX + 16, y + 92, pageW - marginX - 16, y + 92);

  // Meta rows
  const metaY1 = y + 114;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(...MUTED);
  doc.text('Référence · Date', marginX + 16, metaY1);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...INK);
  doc.text(`${payment.reference}  ·  ${receiptDateLabel}`, pageW - marginX - 16, metaY1, {
    align: 'right',
  });

  const metaY2 = y + 134;
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...MUTED);
  doc.text('Statut du paiement', marginX + 16, metaY2);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...GREEN_TEXT);
  doc.text(
    isWhatsApp ? 'Validé avec succès (WhatsApp)' : 'Validé avec succès (Payé)',
    pageW - marginX - 16,
    metaY2,
    { align: 'right' }
  );

  // Total highlighted footer strip inside table card
  doc.setFillColor(...CREAM);
  doc.roundedRect(marginX + 1, y + 148, contentW - 2, 37, 11, 11, 'F');
  doc.rect(marginX + 1, y + 148, contentW - 2, 12, 'F');
  doc.setDrawColor(...BORDER);
  doc.line(marginX, y + 148, pageW - marginX, y + 148);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(...INK);
  doc.text('TOTAL RÉGLÉ', marginX + 16, y + 171);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(...ORANGE);
  doc.text(formatFcfa(payment.amountFcfa), pageW - marginX - 16, y + 172, {
    align: 'right',
  });

  // Signature & Official Validation Block
  y += 224;
  const sigBoxW = 228;
  const sigBoxX = pageW - marginX - sigBoxW;

  // Left note
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...INK);
  doc.text('Mentions & authenticité', marginX, y + 16);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(...MUTED);
  const notes = doc.splitTextToSize(
    `Ce document atteste du règlement intégral de « ${payment.label} ». Conservez la référence ${payment.reference} pour toute demande de support.`,
    contentW - sigBoxW - 28
  ) as string[];
  doc.text(notes, marginX, y + 34);

  if (isWhatsApp) {
    doc.setFillColor(242, 252, 246);
    doc.setDrawColor(187, 238, 208);
    doc.roundedRect(marginX, y + 74, contentW - sigBoxW - 28, 34, 8, 8, 'FD');
    if (whatsAppIcon) {
      doc.addImage(whatsAppIcon, 'PNG', marginX + 10, y + 81, 20, 20);
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.6);
    doc.setTextColor(...WHATSAPP_GREEN);
    doc.text('Validé via WhatsApp Officiel', marginX + 36, y + 90);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(...MUTED);
    doc.text('Preuve vérifiée par l’administration Learnity', marginX + 36, y + 100);
  }

  // Right official signature box with Learnity Logo
  doc.setFillColor(...CREAM);
  doc.setDrawColor(...BORDER);
  doc.roundedRect(sigBoxX, y, sigBoxW, 118, 12, 12, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...SUBTLE);
  doc.text('SIGNATURE & VALIDATION', sigBoxX + sigBoxW / 2, y + 20, {
    align: 'center',
  });

  // Learnity symbol stamp in signature area
  if (logoOrange) {
    doc.addImage(logoOrange, 'PNG', sigBoxX + sigBoxW / 2 - 18, y + 29, 36, 36);
  } else if (logoInk) {
    doc.addImage(logoInk, 'PNG', sigBoxX + sigBoxW / 2 - 18, y + 29, 36, 36);
  }

  // Small official seal pill
  doc.setDrawColor(...ORANGE);
  doc.setLineWidth(0.8);
  doc.line(sigBoxX + 34, y + 74, sigBoxX + sigBoxW - 34, y + 74);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...INK);
  doc.text('Équipe Learnity', sigBoxX + sigBoxW / 2, y + 89, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...GREEN_TEXT);
  doc.text('Reçu certifié & validé', sigBoxX + sigBoxW / 2, y + 103, {
    align: 'center',
  });

  // Harmonized Footer at bottom of A4 page
  const footerY = pageH - 54;
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.8);
  doc.line(marginX, footerY - 12, pageW - marginX, footerY - 12);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(...SUBTLE);
  doc.text(
    `Learnity LMS · ${getContactEmail()} · Réf. ${payment.reference}`,
    marginX,
    footerY + 4
  );
  doc.text(
    `Document généré le ${new Date().toLocaleDateString('fr-FR')} · Page 1 / 1`,
    pageW - marginX,
    footerY + 4,
    { align: 'right' }
  );

  doc.save(`recu-learnity-${payment.reference}.pdf`);
}
