import type { FiliereItem, UeDirectoryItem } from '@/lib/core/types';

export const DEFAULT_SEMESTERS: Array<{
  semCode: 'S1' | 'S2' | 'S3' | 'S4' | 'S5';
  level: 'L1' | 'L2' | 'L3';
}> = [
  { semCode: 'S1', level: 'L1' },
  { semCode: 'S2', level: 'L1' },
  { semCode: 'S3', level: 'L2' },
  { semCode: 'S4', level: 'L2' },
  { semCode: 'S5', level: 'L3' },
];

export const SEMESTER_OPTIONS = DEFAULT_SEMESTERS.map(
  (s) => `IDA · ${s.semCode} · ${s.level}`
).reverse();

export const DEFAULT_ACADEMIC_YEARS = (() => {
  const startYear = new Date().getFullYear();
  return Array.from({ length: 7 }, (_, i) => {
    const y = startYear - 1 + i;
    return `${y}-${y + 1}`;
  });
})();

export function normalizeAcademicYear(raw: string): string | null {
  const trimmed = raw.trim().replace(/\s+/g, '');
  const rangeMatch = trimmed.match(/^(\d{4})[-/](\d{4})$/);
  if (rangeMatch) {
    return `${rangeMatch[1]}-${rangeMatch[2]}`;
  }
  const singleMatch = trimmed.match(/^(\d{4})$/);
  if (singleMatch) {
    const y = Number(singleMatch[1]);
    return `${y}-${y + 1}`;
  }
  return null;
}

export function suggestUeCode(semLabel: string, ues: UeDirectoryItem[]): string {
  const filCode = (semLabel.split('·')[0] ?? 'IDA').trim().toUpperCase();
  const semMatch = semLabel.match(/S([1-6])/);
  const semDigit = semMatch?.[1] ?? '1';
  const prefix = filCode === 'IDA' ? 'INF' : filCode;
  const existing = new Set(ues.map((u) => u.code.toUpperCase()));
  for (let i = 1; i <= 99; i++) {
    const candidate = `${prefix}${semDigit}${String(i).padStart(2, '0')}`;
    if (!existing.has(candidate)) return candidate;
  }
  return `${prefix}${semDigit}99`;
}

export function ueBelongsToFiliere(ue: UeDirectoryItem, fil: FiliereItem): boolean {
  const ueFil = (ue.filiere ?? '').trim().toLowerCase();
  const filCode = fil.code.trim().toLowerCase();
  const filName = fil.name.trim().toLowerCase();
  if (!ueFil) return filCode === 'ida';
  if (ueFil === filCode || ueFil === filName) return true;
  if (ueFil.includes(`(${filCode})`)) return true;
  if (filName && ueFil.includes(filName)) return true;
  return false;
}

export function getFiliereSemesters(fil: FiliereItem) {
  const parsed: Array<{
    semCode: 'S1' | 'S2' | 'S3' | 'S4' | 'S5';
    level: 'L1' | 'L2' | 'L3';
  }> = [];
  for (const raw of fil.semesters ?? []) {
    const semMatch = raw.match(/S([1-5])/);
    if (!semMatch) continue;
    const semCode = `S${semMatch[1]}` as 'S1' | 'S2' | 'S3' | 'S4' | 'S5';
    const lvlMatch = raw.match(/L([1-3])/);
    const level = (
      lvlMatch
        ? `L${lvlMatch[1]}`
        : semCode === 'S1' || semCode === 'S2'
          ? 'L1'
          : semCode === 'S3' || semCode === 'S4'
            ? 'L2'
            : 'L3'
    ) as 'L1' | 'L2' | 'L3';
    if (!parsed.some((p) => p.semCode === semCode)) {
      parsed.push({ semCode, level });
    }
  }
  const byCode = new Map(DEFAULT_SEMESTERS.map((s) => [s.semCode, s]));
  for (const p of parsed) {
    byCode.set(p.semCode, p);
  }
  return Array.from(byCode.values()).sort((a, b) => a.semCode.localeCompare(b.semCode));
}
