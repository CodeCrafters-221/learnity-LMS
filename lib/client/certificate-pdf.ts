'use client';

import { getSiteUrl } from '@/lib/seo/config';

export interface CertificatePdfInput {
  certificateNumber: string;
  userName: string;
  courseTitle: string;
  level: string;
  finalScorePercent: number;
  issuedAt: number | string;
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

/**
 * Generates and downloads a branded landscape A4 PDF certificate for Learnity LMS.
 */
export async function downloadCertificatePdf(cert: CertificatePdfInput): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'pt',
    format: 'a4',
  });

  const pageW = doc.internal.pageSize.getWidth(); // 841.89
  const pageH = doc.internal.pageSize.getHeight(); // 595.28

  const [logoInk, logoOrange] = await Promise.all([
    loadImageAsDataUrl('/assets/aistudio/learnity-symbole-encre_d6a72ff1.png'),
    loadImageAsDataUrl('/assets/aistudio/learnity-symbole-orange_bec329c0.png'),
  ]);

  const INK: [number, number, number] = [20, 20, 19];
  const MUTED: [number, number, number] = [102, 98, 91];
  const CREAM: [number, number, number] = [250, 248, 244];
  const BORDER: [number, number, number] = [223, 218, 206];
  const ORANGE: [number, number, number] = [255, 82, 24];
  const GOLD: [number, number, number] = [243, 215, 182];
  const GREEN: [number, number, number] = [29, 154, 86];

  // Warm cream background
  doc.setFillColor(...CREAM);
  doc.rect(0, 0, pageW, pageH, 'F');

  // Outer decorative frame
  doc.setDrawColor(...INK);
  doc.setLineWidth(2);
  doc.roundedRect(24, 24, pageW - 48, pageH - 48, 16, 16, 'S');

  // Inner gold/sand accent border
  doc.setDrawColor(...GOLD);
  doc.setLineWidth(1.2);
  doc.roundedRect(36, 36, pageW - 72, pageH - 72, 12, 12, 'S');

  // Top orange accent ribbon
  doc.setFillColor(...ORANGE);
  doc.roundedRect(pageW / 2 - 90, 20, 180, 8, 4, 4, 'F');

  // Header brand
  if (logoInk) {
    doc.addImage(logoInk, 'PNG', pageW / 2 - 64, 58, 28, 28);
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.setTextColor(...INK);
  doc.text('learnity', pageW / 2 + (logoInk ? 12 : 0), 79, { align: 'center' });

  // Eyebrow
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...ORANGE);
  doc.text('CERTIFICAT OFFICIEL DE RÉUSSITE · UNCHK × LEARNITY', pageW / 2, 118, {
    align: 'center',
  });

  // Main title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(30);
  doc.setTextColor(...INK);
  doc.text('Attestation de Compétences', pageW / 2, 158, { align: 'center' });

  // Subtitle
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(12);
  doc.setTextColor(...MUTED);
  doc.text('Ce certificat est officiellement décerné à', pageW / 2, 194, { align: 'center' });

  // Learner Name
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(28);
  doc.setTextColor(...INK);
  doc.text(cert.userName, pageW / 2, 236, { align: 'center' });

  // Accent divider under name
  doc.setDrawColor(...ORANGE);
  doc.setLineWidth(1.5);
  doc.line(pageW / 2 - 120, 250, pageW / 2 + 120, 250);

  // Course completion text
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(12);
  doc.setTextColor(...MUTED);
  doc.text('pour avoir complété avec succès la formation', pageW / 2, 282, { align: 'center' });

  // Course Title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.setTextColor(...INK);
  const titleLines = doc.splitTextToSize(cert.courseTitle, pageW - 180) as string[];
  doc.text(titleLines.slice(0, 2), pageW / 2, 314, { align: 'center' });

  // Metrics strip (Level, Score, Date)
  const issuedDate = new Date(cert.issuedAt).toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  const stripY = 364;
  const stripW = 540;
  const stripX = (pageW - stripW) / 2;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(1);
  doc.roundedRect(stripX, stripY, stripW, 56, 10, 10, 'FD');

  const colW = stripW / 3;
  const cols = [
    { label: 'NIVEAU', value: cert.level },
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
    doc.setFontSize(12);
    doc.setTextColor(...INK);
    doc.text(col.value, cx, stripY + 40, { align: 'center' });
  });

  // Footer: Verification URL left, Official Seal right
  const footerY = 456;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...INK);
  doc.text(`N° ${cert.certificateNumber}`, 68, footerY + 14);

  const verifyUrl = `${getSiteUrl().replace(/\/$/, '')}/verifier/${cert.certificateNumber}`;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...MUTED);
  doc.text('Vérification publique :', 68, footerY + 30);
  doc.setTextColor(...ORANGE);
  doc.text(verifyUrl, 68, footerY + 44);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...GREEN);
  doc.text('Certificat authentique & vérifiable en ligne', 68, footerY + 62);

  // Right seal
  const sealX = pageW - 220;
  if (logoOrange) {
    doc.addImage(logoOrange, 'PNG', sealX + 54, footerY - 6, 36, 36);
  }
  doc.setDrawColor(...INK);
  doc.setLineWidth(0.8);
  doc.line(sealX, footerY + 40, sealX + 144, footerY + 40);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...INK);
  doc.text('Direction Pédagogique Learnity', sealX + 72, footerY + 55, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...MUTED);
  doc.text('Dakar, Sénégal', sealX + 72, footerY + 68, { align: 'center' });

  doc.save(`certificat-learnity-${cert.certificateNumber}.pdf`);
}
