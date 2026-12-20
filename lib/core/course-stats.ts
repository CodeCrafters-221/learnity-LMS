import type { Course, CourseFormat } from './types';

export interface CourseRealStats {
  videoCount: number;
  textCount: number;
  lessonCount: number;
  quizCount: number;
  hasFinalTest: boolean;
  /** Display label reflecting actual lesson content: 'Vidéo', 'Texte', 'Vidéo & texte' */
  formatLabel: string;
  /** Storage-compatible format ('Vidéo' | 'Texte') derived from actual lessons */
  primaryFormat: CourseFormat;
  /** Formatted total duration computed from actual lessons, or fallback to stored totalDuration */
  totalDuration: string;
  /** Total duration in seconds parsed from actual lessons */
  totalDurationSeconds: number;
}

/**
 * Parses common lesson duration formats into seconds:
 * - "10:20" (MM:SS)
 * - "1:05:30" (HH:MM:SS)
 * - "1 h 20", "1h20", "2 h", "1 h 05 min"
 * - "12 min", "15m"
 * - "45 s", "45 sec"
 *
 * Non-duration labels such as "3 q." (question counts) return 0.
 */
export function parseLessonDurationSeconds(raw: string | undefined | null): number {
  if (!raw) return 0;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return 0;

  // Ignore question count labels like "3 q.", "12 q", "5 questions"
  if (/^\d+\s*(q\.?|questions?)$/.test(trimmed)) return 0;

  // HH:MM:SS or MM:SS
  const colonMatch = trimmed.match(/^(\d+):(\d{1,2})(?::(\d{1,2}))?$/);
  if (colonMatch) {
    if (colonMatch[3] !== undefined) {
      const h = Number(colonMatch[1]);
      const m = Number(colonMatch[2]);
      const s = Number(colonMatch[3]);
      return h * 3600 + m * 60 + s;
    }
    const m = Number(colonMatch[1]);
    const s = Number(colonMatch[2]);
    return m * 60 + s;
  }

  // Combined French/English units: e.g. "1 h 20 min", "2h30", "1 h 05", "12 min", "45 s"
  let total = 0;
  let matched = false;

  const hoursMatch = trimmed.match(/(\d+(?:[.,]\d+)?)\s*h(?:eures?|rs?)?/);
  if (hoursMatch) {
    total += Math.round(Number(hoursMatch[1].replace(',', '.')) * 3600);
    matched = true;
    // Handle trailing bare minutes like "1 h 20" or "2h15"
    const afterHours = trimmed.slice((hoursMatch.index ?? 0) + hoursMatch[0].length).trim();
    const bareMinutes = afterHours.match(/^(\d{1,2})(?!\s*(?:s|sec|q))/);
    if (bareMinutes) {
      total += Number(bareMinutes[1]) * 60;
      return total;
    }
  }

  const minsMatch = trimmed.match(/(\d+(?:[.,]\d+)?)\s*(?:min(?:utes?)?|m\b)/);
  if (minsMatch) {
    total += Math.round(Number(minsMatch[1].replace(',', '.')) * 60);
    matched = true;
  }

  const secsMatch = trimmed.match(/(\d+)\s*(?:s|sec(?:ondes?)?)\b/);
  if (secsMatch) {
    total += Number(secsMatch[1]);
    matched = true;
  }

  return matched ? total : 0;
}

/**
 * Formats a duration in seconds using the Learnity style (e.g. "3 h 45", "45 min", "2 h 00").
 * Returns an empty string when totalSeconds <= 0.
 */
export function formatTotalDuration(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) return '';
  const totalMinutes = Math.max(1, Math.round(totalSeconds / 60));
  if (totalMinutes < 60) {
    return `${totalMinutes} min`;
  }
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return `${hours} h ${String(mins).padStart(2, '0')}`;
}

/**
 * Computes real course statistics directly from `course.chapters` / `lessons`.
 * Falls back to stored metadata only when lessons don't carry the corresponding data.
 */
export function computeCourseRealStats(
  course: Pick<
    Course,
    'chapters' | 'format' | 'lessonCount' | 'quizCount' | 'hasFinalTest' | 'totalDuration'
  >
): CourseRealStats {
  let videoCount = 0;
  let textCount = 0;
  let quizCount = 0;
  let totalDurationSeconds = 0;
  let hasFinalTest = Boolean(course.hasFinalTest);

  for (const ch of course.chapters ?? []) {
    for (const lesson of ch.lessons ?? []) {
      totalDurationSeconds += parseLessonDurationSeconds(lesson.duration);
      if (lesson.type === 'Quiz') {
        quizCount += 1;
        if (lesson.title?.toLowerCase().includes('test final')) {
          hasFinalTest = true;
        }
      } else if (lesson.type === 'Vidéo') {
        videoCount += 1;
      } else {
        textCount += 1;
      }
    }
  }

  const lessonCount = videoCount + textCount;

  let formatLabel: string = course.format;
  let primaryFormat: CourseFormat = course.format;
  if (videoCount > 0 && textCount > 0) {
    formatLabel = 'Vidéo & texte';
    primaryFormat = 'Vidéo';
  } else if (videoCount > 0) {
    formatLabel = 'Vidéo';
    primaryFormat = 'Vidéo';
  } else if (textCount > 0) {
    formatLabel = 'Texte';
    primaryFormat = 'Texte';
  }

  const computedDuration = formatTotalDuration(totalDurationSeconds);

  return {
    videoCount,
    textCount,
    lessonCount: Math.max(lessonCount, 0),
    quizCount: Math.max(quizCount, 0),
    hasFinalTest,
    formatLabel,
    primaryFormat,
    totalDuration: computedDuration || course.totalDuration || '',
    totalDurationSeconds,
  };
}

/**
 * Formats the concise metadata line shown on course cards, e.g.:
 * "Vidéo & texte · 37 leçons · 19 quiz"
 * "Texte · 1 leçon"
 */
export function formatCourseMetaLine(params: {
  formatLabel: string;
  lessonCount: number;
  quizCount: number;
}): string {
  const parts: string[] = [];
  if (params.formatLabel) parts.push(params.formatLabel);
  parts.push(`${params.lessonCount} ${params.lessonCount <= 1 ? 'leçon' : 'leçons'}`);
  if (params.quizCount > 0) {
    parts.push(`${params.quizCount} quiz`);
  }
  return parts.join(' · ');
}
