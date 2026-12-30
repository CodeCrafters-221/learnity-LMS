'use client';

import { getSiteUrl } from '@/lib/seo/config';
import {
  fitTextFontSize,
  generateQrDataUrl,
  loadImageAsDataUrl,
  sanitizePdfText,
} from '@/lib/client/pdf-utils';

export interface CertificatePdfInput {
  certificateNumber: string;
  userName: string;
  courseTitle: string;
  level: string;
  finalScorePercent: number;
  issuedAt: number | string;
}

type RgbTuple = [number, number, number];

/**
 * Generates and downloads a branded landscape A4 PDF certificate for Learnity LMS
 * featuring a subtle center watermark, ornamental corners, auto-scaled typography,
 * and a scannable clickable verification QR code.
 */
export async function downloadCertificatePdf(cert: CertificatePdfInput): Promise<void> {
  const { jsPDF, GState } = await import('jspdf');
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'pt',
    format: 'a4',
  });

  const pageW = doc.internal.pageSize.getWidth(); // 841.89
  const pageH = doc.internal.pageSize.getHeight(); // 595.28

  const safeCertNumber = sanitizePdfText(cert.certificateNumber);
  const safeUserName = sanitizePdfText(cert.userName.trim() || 'Apprenant Learnity');
  const safeCourseTitle = sanitizePdfText(cert.courseTitle);
  const safeLevel = sanitizePdfText(cert.level);
  const verifyUrl = `${getSiteUrl().replace(/\/$/, '')}/verifier/${safeCertNumber}`;

  doc.setProperties({
    title: `Certificat Learnity - ${safeUserName}`,
    subject: `Attestation de réussite : ${safeCourseTitle}`,
    author: 'Learnity LMS',
    creator: 'Learnity LMS',
  });

  const [logoInk, logoOrange, qrDataUrl] = await Promise.all([
    loadImageAsDataUrl('/assets/aistudio/learnity-symbole-encre_d6a72ff1.png'),
    loadImageAsDataUrl('/assets/aistudio/learnity-symbole-orange_bec329c0.png'),
    generateQrDataUrl(verifyUrl, 220),
  ]);

  const INK: RgbTuple = [20, 20, 19];
  const MUTED: RgbTuple = [102, 98, 91];
  const CREAM: RgbTuple = [250, 248, 244];
  const BORDER: RgbTuple = [223, 218, 206];
  const ORANGE: RgbTuple = [255, 82, 24];
  const GOLD: RgbTuple = [222, 189, 146];
  const GREEN: RgbTuple = [29, 154, 86];

  // Warm cream background
  doc.setFillColor(...CREAM);
  doc.rect(0, 0, pageW, pageH, 'F');

  // Subtle centered Learnity watermark (5% opacity)
  if (logoInk) {
    try {
      doc.saveGraphicsState();
      doc.setGState(new GState({ opacity: 0.045 }));
      const wmSize = 260;
      doc.addImage(
        logoInk,
        'PNG',
        (pageW - wmSize) / 2,
        (pageH - wmSize) / 2 + 8,
        wmSize,
        wmSize
      );
      doc.restoreGraphicsState();
    } catch {
      // Fallback gracefully if GState is unsupported in a custom viewer
    }
  }

  // Outer decorative frame
  doc.setDrawColor(...INK);
  doc.setLineWidth(2);
  doc.roundedRect(24, 24, pageW - 48, pageH - 48, 16, 16, 'S');

  // Inner gold/sand accent border
  doc.setDrawColor(...GOLD);
  doc.setLineWidth(1.2);
  doc.roundedRect(36, 36, pageW - 72, pageH - 72, 12, 12, 'S');

  // Ornamental corner accents inside the inner frame
  const cornerInset = 48;
  const cornerLen = 18;
  doc.setDrawColor(...ORANGE);
  doc.setLineWidth(1.6);
  // Top-left
  doc.line(cornerInset, cornerInset, cornerInset + cornerLen, cornerInset);
  doc.line(cornerInset, cornerInset, cornerInset, cornerInset + cornerLen);
  // Top-right
  doc.line(pageW - cornerInset, cornerInset, pageW - cornerInset - cornerLen, cornerInset);
  doc.line(pageW - cornerInset, cornerInset, pageW - cornerInset, cornerInset + cornerLen);
  // Bottom-left
  doc.line(cornerInset, pageH - cornerInset, cornerInset + cornerLen, pageH - cornerInset);
  doc.line(cornerInset, pageH - cornerInset, cornerInset, pageH - cornerInset - cornerLen);
  // Bottom-right
  doc.line(
    pageW - cornerInset,
    pageH - cornerInset,
    pageW - cornerInset - cornerLen,
    pageH - cornerInset
  );
  doc.line(
    pageW - cornerInset,
    pageH - cornerInset,
    pageW - cornerInset,
    pageH - cornerInset - cornerLen
  );

  // Top orange accent ribbon
  doc.setFillColor(...ORANGE);
  doc.roundedRect(pageW / 2 - 90, 20, 180, 8, 4, 4, 'F');

  // Header brand
  if (logoInk) {
    doc.addImage(logoInk, 'PNG', pageW / 2 - 64, 56, 28, 28);
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.setTextColor(...INK);
  doc.text('learnity', pageW / 2 + (logoInk ? 12 : 0), 77, { align: 'center' });

  // Eyebrow
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...ORANGE);
  doc.text('CERTIFICAT OFFICIEL DE RÉUSSITE · UNCHK × LEARNITY', pageW / 2, 114, {
    align: 'center',
  });

  // Main title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(30);
  doc.setTextColor(...INK);
  doc.text('Attestation de Compétences', pageW / 2, 154, { align: 'center' });

  // Subtitle
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(12);
  doc.setTextColor(...MUTED);
  doc.text('Ce certificat est officiellement décerné à', pageW / 2, 188, { align: 'center' });

  // Learner Name (auto-fitted so long names never overflow)
  doc.setFont('helvetica', 'bold');
  const maxNameW = pageW - 180;
  fitTextFontSize(doc, safeUserName, maxNameW, 29, 17);
  doc.setTextColor(...INK);
  const nameLines = doc.splitTextToSize(safeUserName, maxNameW) as string[];
  doc.text(nameLines[0] ?? safeUserName, pageW / 2, 230, { align: 'center' });

  // Accent divider under name
  doc.setDrawColor(...ORANGE);
  doc.setLineWidth(1.5);
  doc.line(pageW / 2 - 120, 244, pageW / 2 + 120, 244);

  // Course completion text
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(12);
  doc.setTextColor(...MUTED);
  doc.text('pour avoir complété avec succès la formation', pageW / 2, 274, { align: 'center' });

  // Course Title (auto-scaled if long, up to 2 centered lines)
  doc.setFont('helvetica', 'bold');
  const maxCourseW = pageW - 190;
  doc.setFontSize(20);
  let titleLines = doc.splitTextToSize(safeCourseTitle, maxCourseW) as string[];
  if (titleLines.length > 2) {
    doc.setFontSize(16.5);
    titleLines = doc.splitTextToSize(safeCourseTitle, maxCourseW) as string[];
  }
  doc.setTextColor(...INK);
  doc.text(titleLines.slice(0, 2), pageW / 2, 306, { align: 'center' });

  // Metrics strip (Level, Score, Date)
  const issuedDate = sanitizePdfText(
    new Date(cert.issuedAt).toLocaleDateString('fr-FR', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    })
  );

  const stripY = 356;
  const stripW = 556;
  const stripX = (pageW - stripW) / 2;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(1);
  doc.roundedRect(stripX, stripY, stripW, 56, 10, 10, 'FD');

  const colW = stripW / 3;
  const cols = [
    { label: 'NIVEAU', value: safeLevel },
    { label: 'ÉVALUATION FINALE', value: `${cert.finalScorePercent}%` },
    { label: 'DATE DE DÉLIVRANCE', value: issuedDate },
  ];

  cols.forEach((col, i) => {
    const cx = stripX + colW * i + colW / 2;
    if (i > 0) {
      doc.setDrawColor(...BORDER);
      doc.line(stripX + colW * i, stripY + 12, stripX + colW * i, stripY + 44);
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...MUTED);
    doc.text(col.label, cx, stripY + 21, { align: 'center' });

    doc.setFont('helvetica', 'bold');
    fitTextFontSize(doc, col.value, colW - 18, 12, 9.5);
    doc.setTextColor(...INK);
    doc.text(col.value, cx, stripY + 40, { align: 'center' });
  });

  // ── Footer: Scannable Verification QR + Clickable URL left, Official Seal right ──
  const footerY = 446;

  let textStartX = 68;
  if (qrDataUrl) {
    const qrCardX = 64;
    const qrCardY = footerY + 2;
    const qrCardSize = 72;
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(...BORDER);
    doc.setLineWidth(1);
    doc.roundedRect(qrCardX, qrCardY, qrCardSize, qrCardSize, 8, 8, 'FD');
    doc.addImage(qrDataUrl, 'PNG', qrCardX + 5, qrCardY + 5, qrCardSize - 10, qrCardSize - 10);
    doc.link(qrCardX, qrCardY, qrCardSize, qrCardSize, { url: verifyUrl });
    textStartX = qrCardX + qrCardSize + 14;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...INK);
  doc.text(`N° ${safeCertNumber}`, textStartX, footerY + 18);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...MUTED);
  doc.text('Vérification publique (cliquez ou scannez le QR) :', textStartX, footerY + 34);

  doc.setFont('helvetica', 'bold');
  const maxUrlW = pageW - textStartX - 246;
  fitTextFontSize(doc, verifyUrl, maxUrlW, 8.5, 6.8);
  doc.setTextColor(...ORANGE);
  doc.text(verifyUrl, textStartX, footerY + 48);
  const urlWidth = doc.getTextWidth(verifyUrl);
  doc.link(textStartX, footerY + 39, urlWidth, 12, { url: verifyUrl });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...GREEN);
  doc.text('Certificat authentique & vérifiable en ligne', textStartX, footerY + 66);

  // Right official seal
  const sealX = pageW - 224;
  if (logoOrange) {
    doc.addImage(logoOrange, 'PNG', sealX + 56, footerY - 2, 36, 36);
  }
  doc.setDrawColor(...INK);
  doc.setLineWidth(0.8);
  doc.line(sealX, footerY + 44, sealX + 148, footerY + 44);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...INK);
  doc.text('Direction Pédagogique Learnity', sealX + 74, footerY + 59, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...MUTED);
  doc.text('Dakar, Sénégal', sealX + 74, footerY + 72, { align: 'center' });

  doc.save(`certificat-learnity-${safeCertNumber}.pdf`);
}
