import { computeCourseRealStats } from './course-stats';
import type { Course, CourseFormat, PaymentRecord } from './types';

export function slugifyCourseTitle(title: string): string {
  const base = title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
  return base || 'formation-learnity';
}

export function recomputeCourseCounts(course: Course): {
  lessonCount: number;
  quizCount: number;
  hasFinalTest: boolean;
  primaryFormat: CourseFormat;
  formatLabel: string;
  totalDuration: string;
  totalDurationSeconds: number;
} {
  const stats = computeCourseRealStats(course);
  return {
    lessonCount: stats.lessonCount,
    quizCount: stats.quizCount,
    hasFinalTest: stats.hasFinalTest,
    primaryFormat: stats.primaryFormat,
    formatLabel: stats.formatLabel,
    totalDuration: stats.totalDuration,
    totalDurationSeconds: stats.totalDurationSeconds,
  };
}

export function validateHttpUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('#')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const formulaSafe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  const escaped = formulaSafe.replace(/"/g, '""');
  return `"${escaped}"`;
}

export function buildPaymentsCsv(payments: PaymentRecord[]): string {
  const headers = [
    'Référence',
    'Date',
    'Apprenant',
    'Offre',
    'Méthode',
    'Montant (FCFA)',
    'Statut',
    'Contact',
  ];

  const methodLabels: Record<PaymentRecord['method'], string> = {
    paydunya: 'PayDunya',
    wave: 'Wave',
    orange_money: 'Orange Money',
    visa: 'Carte Visa',
    whatsapp: 'WhatsApp',
  };

  const statusLabels: Record<PaymentRecord['status'], string> = {
    paid: 'Payé',
    pending: 'En attente',
    expired: 'Expiré',
    failed: 'Échoué',
    refunded: 'Remboursé',
  };

  const rows = payments.map((p) =>
    [
      escapeCsvCell(p.reference),
      escapeCsvCell(p.date),
      escapeCsvCell(p.userName),
      escapeCsvCell(p.label),
      escapeCsvCell(methodLabels[p.method] ?? p.method),
      escapeCsvCell(p.amountFcfa),
      escapeCsvCell(statusLabels[p.status] ?? p.status),
      escapeCsvCell(p.phoneOrLast4 ?? ''),
    ].join(',')
  );

  return `\uFEFF${[headers.map(escapeCsvCell).join(','), ...rows].join('\n')}`;
}
