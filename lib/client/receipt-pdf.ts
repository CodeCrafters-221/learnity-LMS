'use client';

import type { PaymentRecord } from '@/lib/core/types';
import { getContactEmail, getSiteHost, getSiteUrl } from '@/lib/seo/config';
import {
  fitTextFontSize,
  loadImageAsDataUrl,
  sanitizePdfText,
} from '@/lib/client/pdf-utils';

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
  // Regular spaces so jsPDF Helvetica never renders odd narrow-nbsp glyphs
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
      return sanitizePdfText(`${datePart} à ${timePart}`);
    }
  }

  const parsed = Date.parse(rawDate);
  if (!Number.isNaN(parsed)) {
    return sanitizePdfText(
      new Date(parsed).toLocaleDateString('fr-FR', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      })
    );
  }

  return sanitizePdfText(rawDate);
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

type RgbTuple = [number, number, number];

interface StatusVisualTheme {
  bannerBg: RgbTuple;
  bannerBorder: RgbTuple;
  accent: RgbTuple;
  subtitleColor: RgbTuple;
  bannerTitle: string;
  bannerSubtitle: string;
  tableStatusText: string;
  totalLabel: string;
  stampLabel: string;
  signatureCaption: string;
}

function resolveStatusTheme(
  status: PaymentRecord['status'],
  isWhatsApp: boolean
): StatusVisualTheme {
  if (status === 'refunded') {
    return {
      bannerBg: [254, 236, 238],
      bannerBorder: [245, 194, 199],
      accent: [200, 30, 30],
      subtitleColor: [148, 36, 36],
      bannerTitle: 'Paiement remboursé',
      bannerSubtitle:
        'Cette transaction a été remboursée et enregistrée par l\'équipe Learnity.',
      tableStatusText: 'Remboursé',
      totalLabel: 'TOTAL REMBOURSÉ',
      stampLabel: 'REMBOURSÉ',
      signatureCaption: 'Remboursement enregistré',
    };
  }

  if (status === 'pending') {
    return {
      bannerBg: [254, 243, 199],
      bannerBorder: [247, 211, 118],
      accent: [180, 83, 9],
      subtitleColor: [133, 68, 14],
      bannerTitle: 'Paiement en attente de validation',
      bannerSubtitle:
        'Votre règlement est en cours de vérification par l\'équipe Learnity.',
      tableStatusText: 'En attente de validation',
      totalLabel: 'MONTANT EN ATTENTE',
      stampLabel: 'EN ATTENTE',
      signatureCaption: 'En cours de vérification',
    };
  }

  return {
    bannerBg: [234, 247, 239],
    bannerBorder: [184, 228, 201],
    accent: [21, 128, 61],
    subtitleColor: [34, 96, 61],
    bannerTitle: isWhatsApp
      ? 'Paiement validé avec succès via WhatsApp'
      : 'Paiement validé avec succès',
    bannerSubtitle: isWhatsApp
      ? 'Règlement vérifié et confirmé par l\'équipe Learnity (Wave / Orange Money).'
      : 'Accès activé immédiatement sur votre compte apprenant Learnity.',
    tableStatusText: isWhatsApp
      ? 'Validé avec succès (WhatsApp)'
      : 'Validé avec succès (Payé)',
    totalLabel: 'TOTAL RÉGLÉ',
    stampLabel: 'PAYÉ',
    signatureCaption: 'Reçu certifié & validé',
  };
}

/**
 * Generates and downloads a branded A4 PDF receipt for a payment,
 * aligned with Learnity's dark-header identity, dynamic status styling,
 * vector validation stamp, and zero exposure of internal user IDs.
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
  const statusTheme = resolveStatusTheme(payment.status, isWhatsApp);
  const receiptDateLabel = formatReceiptDate(payment.date, payment.id);
  const safeReference = sanitizePdfText(payment.reference);
  const safeLabel = sanitizePdfText(payment.label);
  const displayName = sanitizePdfText(
    (options.userName || payment.userName || '').trim() || 'Apprenant Learnity'
  );
  const safeEmail = options.userEmail ? sanitizePdfText(options.userEmail.trim()) : '';
  const contactEmail = sanitizePdfText(getContactEmail());
  const siteUrl = getSiteUrl();
  const siteHost = sanitizePdfText(getSiteHost());

  doc.setProperties({
    title: `Reçu Learnity ${safeReference} - ${displayName}`,
    subject: `Reçu de paiement pour ${safeLabel}`,
    author: 'Learnity LMS',
    creator: 'Learnity LMS',
  });

  const [logoWhite, logoOrange, whatsAppIcon] = await Promise.all([
    loadImageAsDataUrl('/assets/aistudio/learnity-symbole-blanc_c5deaeab.png'),
    loadImageAsDataUrl('/assets/aistudio/learnity-symbole-orange_bec329c0.png'),
    isWhatsApp ? renderWhatsAppLogoPng(128) : Promise.resolve(null),
  ]);

  // Brand palette
  const INK: RgbTuple = [20, 20, 19];
  const DARK_MUTED: RgbTuple = [189, 184, 175];
  const MUTED: RgbTuple = [110, 107, 101];
  const SUBTLE: RgbTuple = [150, 146, 138];
  const CREAM: RgbTuple = [250, 248, 245];
  const BORDER: RgbTuple = [232, 229, 222];
  const ORANGE: RgbTuple = [255, 82, 24];
  const WHATSAPP_GREEN: RgbTuple = [37, 211, 102];

  // Clean white page canvas
  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, pageW, pageH, 'F');

  // ── 1. Dark Brand Header (matching site & Brevo emails) ──
  const headerH = 122;
  doc.setFillColor(...INK);
  doc.rect(0, 0, pageW, headerH, 'F');

  // Top orange accent strip & crisp bottom orange hairline
  doc.setFillColor(...ORANGE);
  doc.rect(0, 0, pageW, 6, 'F');
  doc.rect(0, headerH - 2, pageW, 2, 'F');

  // Header left: Learnity white logo + wordmark
  const headerLogo = logoWhite || logoOrange;
  if (headerLogo) {
    doc.addImage(headerLogo, 'PNG', marginX, 42, 38, 38);
  }
  const brandTextX = marginX + (headerLogo ? 50 : 0);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.setTextColor(255, 255, 255);
  doc.text('learnity', brandTextX, 62);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(...DARK_MUTED);
  doc.text('Plateforme LMS & Renforcement UNCHK', brandTextX, 78);

  // Header right: Receipt title, reference & emission date
  const rightX = pageW - marginX;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...ORANGE);
  doc.text('REÇU DE PAIEMENT OFFICIEL', rightX, 46, { align: 'right' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(255, 255, 255);
  doc.text(safeReference, rightX, 66, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(...DARK_MUTED);
  doc.text(`Émis le ${receiptDateLabel}`, rightX, 82, { align: 'right' });

  // ── 2. Dynamic Status Confirmation Banner ──
  let y = 144;
  const bannerH = 56;
  doc.setFillColor(...statusTheme.bannerBg);
  doc.setDrawColor(...statusTheme.bannerBorder);
  doc.setLineWidth(1);
  doc.roundedRect(marginX, y, contentW, bannerH, 12, 12, 'FD');

  if (isWhatsApp && payment.status === 'paid' && whatsAppIcon) {
    doc.addImage(whatsAppIcon, 'PNG', marginX + 16, y + 12, 32, 32);
  } else {
    const cx = marginX + 31;
    const cy = y + 28;
    doc.setFillColor(...statusTheme.accent);
    doc.circle(cx, cy, 12, 'F');
    doc.setDrawColor(255, 255, 255);
    doc.setLineWidth(2);
    if (payment.status === 'paid') {
      doc.line(cx - 5, cy, cx - 1.5, cy + 4);
      doc.line(cx - 1.5, cy + 4, cx + 5.5, cy - 4);
    } else if (payment.status === 'pending') {
      doc.line(cx, cy - 5, cx, cy + 1);
      doc.line(cx, cy + 1, cx + 4, cy + 3.5);
    } else {
      doc.line(cx - 4, cy - 4, cx + 4, cy + 4);
      doc.line(cx + 4, cy - 4, cx - 4, cy + 4);
    }
  }

  const bannerTextX =
    marginX + (isWhatsApp && payment.status === 'paid' && whatsAppIcon ? 60 : 54);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(...statusTheme.accent);
  doc.text(statusTheme.bannerTitle, bannerTextX, y + 24);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(...statusTheme.subtitleColor);
  const bannerSubLines = doc.splitTextToSize(
    statusTheme.bannerSubtitle,
    contentW - (bannerTextX - marginX) - 16
  ) as string[];
  doc.text(bannerSubLines[0] ?? statusTheme.bannerSubtitle, bannerTextX, y + 40);

  // ── 3. Two-Column Emitter & Client Cards (No internal user ID) ──
  y += bannerH + 22;
  const cardH = 96;
  const colGap = 16;
  const colW = (contentW - colGap) / 2;

  // Emitter card
  doc.setFillColor(...CREAM);
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(1);
  doc.roundedRect(marginX, y, colW, cardH, 12, 12, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...SUBTLE);
  doc.text('ÉMETTEUR', marginX + 16, y + 22);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(...INK);
  doc.text('Learnity LMS', marginX + 16, y + 42);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.2);
  doc.setTextColor(...MUTED);
  doc.text('Formation Tech & Renforcement UNCHK', marginX + 16, y + 59);
  doc.text(`Dakar, Sénégal · ${contactEmail}`, marginX + 16, y + 75);

  // Client card (displays full name only — internal userId is strictly hidden)
  const clientX = marginX + colW + colGap;
  doc.setFillColor(...CREAM);
  doc.setDrawColor(...BORDER);
  doc.roundedRect(clientX, y, colW, cardH, 12, 12, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...SUBTLE);
  doc.text('FACTURÉ À', clientX + 16, y + 22);

  doc.setFont('helvetica', 'bold');
  fitTextFontSize(doc, displayName, colW - 32, 12, 9.5);
  doc.setTextColor(...INK);
  const nameLines = doc.splitTextToSize(displayName, colW - 32) as string[];
  doc.text(nameLines[0] ?? displayName, clientX + 16, y + 42);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.2);
  doc.setTextColor(...MUTED);
  if (safeEmail) {
    fitTextFontSize(doc, safeEmail, colW - 32, 9.2, 8);
    const emailLines = doc.splitTextToSize(safeEmail, colW - 32) as string[];
    doc.text(emailLines[0] ?? safeEmail, clientX + 16, y + 59);
  } else {
    doc.text('Titulaire du compte Learnity', clientX + 16, y + 59);
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(21, 128, 61);
  doc.text('Compte apprenant vérifié', clientX + 16, y + 76);

  // ── 4. Transaction Details Table ──
  y += cardH + 26;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(...SUBTLE);
  doc.text('DÉTAIL DE LA TRANSACTION', marginX, y);

  y += 10;
  const tableH = 192;
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(1);
  doc.roundedRect(marginX, y, contentW, tableH, 12, 12, 'S');

  // Table header bar
  doc.setFillColor(...INK);
  doc.roundedRect(marginX, y, contentW, 34, 12, 12, 'F');
  doc.rect(marginX, y + 22, contentW, 12, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(255, 255, 255);
  doc.text('DÉSIGNATION', marginX + 16, y + 21);
  doc.text('MÉTHODE', marginX + 264, y + 21);
  doc.text('MONTANT', pageW - marginX - 16, y + 21, { align: 'right' });

  // Row 1: Main offer / course
  const row1Y = y + 58;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.8);
  doc.setTextColor(...INK);
  const labelLines = doc.splitTextToSize(safeLabel, 234) as string[];
  doc.text(labelLines.slice(0, 2), marginX + 16, row1Y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(...MUTED);
  if (isWhatsApp && whatsAppIcon) {
    doc.addImage(whatsAppIcon, 'PNG', marginX + 264, row1Y - 10, 14, 14);
    doc.text('WhatsApp', marginX + 283, row1Y + 1);
  } else {
    doc.text(sanitizePdfText(formatPaymentMethod(payment.method)), marginX + 264, row1Y);
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...INK);
  doc.text(formatFcfa(payment.amountFcfa), pageW - marginX - 16, row1Y, {
    align: 'right',
  });

  // Subtle divider
  doc.setDrawColor(240, 237, 230);
  doc.line(marginX + 16, y + 94, pageW - marginX - 16, y + 94);

  // Meta rows
  const metaY1 = y + 114;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.3);
  doc.setTextColor(...MUTED);
  doc.text('Référence · Date', marginX + 16, metaY1);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...INK);
  doc.text(`${safeReference}  ·  ${receiptDateLabel}`, pageW - marginX - 16, metaY1, {
    align: 'right',
  });

  const metaY2 = y + 134;
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...MUTED);
  doc.text('Statut du paiement', marginX + 16, metaY2);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...statusTheme.accent);
  doc.text(statusTheme.tableStatusText, pageW - marginX - 16, metaY2, {
    align: 'right',
  });

  // Total highlighted footer strip inside table card
  const totalStripY = y + 150;
  doc.setFillColor(...CREAM);
  doc.roundedRect(marginX + 1, totalStripY, contentW - 2, 41, 11, 11, 'F');
  doc.rect(marginX + 1, totalStripY, contentW - 2, 12, 'F');
  doc.setDrawColor(...BORDER);
  doc.line(marginX, totalStripY, pageW - marginX, totalStripY);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(...INK);
  doc.text(statusTheme.totalLabel, marginX + 16, totalStripY + 25);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15.5);
  doc.setTextColor(...(payment.status === 'paid' ? ORANGE : statusTheme.accent));
  doc.text(formatFcfa(payment.amountFcfa), pageW - marginX - 16, totalStripY + 26, {
    align: 'right',
  });

  // ── 5. Mentions, Official Signature & Vector Status Stamp ──
  y += tableH + 26;
  const sigBoxW = 228;
  const sigBoxH = 124;
  const sigBoxX = pageW - marginX - sigBoxW;
  const leftNoteW = contentW - sigBoxW - 24;

  // Left note
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...INK);
  doc.text('Mentions & authenticité', marginX, y + 16);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(...MUTED);
  const notesText = sanitizePdfText(
    `Ce document atteste du règlement de « ${safeLabel} » au nom de ${displayName}. Conservez la référence ${safeReference} pour toute demande de support.`
  );
  const notes = doc.splitTextToSize(notesText, leftNoteW) as string[];
  doc.text(notes, marginX, y + 33);

  if (isWhatsApp && payment.status === 'paid') {
    doc.setFillColor(242, 252, 246);
    doc.setDrawColor(187, 238, 208);
    doc.setLineWidth(1);
    doc.roundedRect(marginX, y + 84, leftNoteW, 34, 8, 8, 'FD');
    if (whatsAppIcon) {
      doc.addImage(whatsAppIcon, 'PNG', marginX + 10, y + 91, 20, 20);
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.6);
    doc.setTextColor(...WHATSAPP_GREEN);
    doc.text('Validé via WhatsApp Officiel', marginX + 36, y + 99);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(...MUTED);
    doc.text("Preuve vérifiée par l'administration Learnity", marginX + 36, y + 110);
  }

  // Right official signature box
  doc.setFillColor(...CREAM);
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(1);
  doc.roundedRect(sigBoxX, y, sigBoxW, sigBoxH, 12, 12, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...SUBTLE);
  doc.text('SIGNATURE & VALIDATION', sigBoxX + sigBoxW / 2, y + 20, {
    align: 'center',
  });

  // Learnity symbol stamp in signature area
  if (logoOrange) {
    doc.addImage(logoOrange, 'PNG', sigBoxX + sigBoxW / 2 - 17, y + 30, 34, 34);
  }

  // Vector official status seal (double-bordered badge at top-right of signature card)
  const stampW = payment.status === 'paid' ? 50 : 68;
  const stampH = 20;
  const stampX = sigBoxX + sigBoxW - stampW - 10;
  const stampY = y + 34;
  doc.setFillColor(...statusTheme.bannerBg);
  doc.setDrawColor(...statusTheme.accent);
  doc.setLineWidth(1.2);
  doc.roundedRect(stampX, stampY, stampW, stampH, 4, 4, 'FD');
  doc.setLineWidth(0.5);
  doc.roundedRect(stampX + 2, stampY + 2, stampW - 4, stampH - 4, 2.5, 2.5, 'S');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...statusTheme.accent);
  doc.text(statusTheme.stampLabel, stampX + stampW / 2, stampY + 12.8, {
    align: 'center',
  });

  // Orange accent signature line
  doc.setDrawColor(...ORANGE);
  doc.setLineWidth(0.8);
  doc.line(sigBoxX + 34, y + 76, sigBoxX + sigBoxW - 34, y + 76);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...INK);
  doc.text('Équipe Learnity', sigBoxX + sigBoxW / 2, y + 92, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(...statusTheme.accent);
  doc.text(statusTheme.signatureCaption, sigBoxX + sigBoxW / 2, y + 106, {
    align: 'center',
  });

  // ── 6. Support & Contact Bar (balances A4 vertical rhythm) ──
  const supportY = 724;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(1);
  doc.roundedRect(marginX, supportY, contentW, 46, 10, 10, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(...INK);
  doc.text("Besoin d'aide sur votre accès ou ce reçu ?", marginX + 16, supportY + 19);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.4);
  doc.setTextColor(...MUTED);
  doc.text(`Support apprenant : ${contactEmail}`, marginX + 16, supportY + 34);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(...ORANGE);
  doc.text(siteHost, pageW - marginX - 16, supportY + 19, { align: 'right' });
  const hostW = doc.getTextWidth(siteHost);
  doc.link(pageW - marginX - 16 - hostW, supportY + 10, hostW, 13, { url: siteUrl });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(...SUBTLE);
  doc.text('Dakar, Sénégal', pageW - marginX - 16, supportY + 34, { align: 'right' });

  // ── 7. Harmonized Page Footer ──
  const footerY = pageH - 42;
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.8);
  doc.line(marginX, footerY - 12, pageW - marginX, footerY - 12);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(...SUBTLE);
  doc.text(
    `Learnity LMS · ${contactEmail} · Réf. ${safeReference}`,
    marginX,
    footerY + 4
  );
  doc.text(
    `Document généré le ${new Date().toLocaleDateString('fr-FR')} · Page 1 / 1`,
    pageW - marginX,
    footerY + 4,
    { align: 'right' }
  );

  doc.save(`recu-learnity-${safeReference}.pdf`);
}
