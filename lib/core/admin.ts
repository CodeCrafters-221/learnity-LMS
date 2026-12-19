import type { Course, PaymentRecord } from './types';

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
} {
  let lessonCount = 0;
  let quizCount = 0;
  let hasFinalTest = Boolean(course.hasFinalTest);

  for (const ch of course.chapters) {
    for (const lesson of ch.lessons) {
      if (lesson.type === 'Quiz') {
        quizCount += 1;
        if (lesson.title.toLowerCase().includes('test final')) {
          hasFinalTest = true;
        }
      } else {
        lessonCount += 1;
      }
    }
  }

  return {
    lessonCount: Math.max(lessonCount, 0),
    quizCount: Math.max(quizCount, 0),
    hasFinalTest,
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
