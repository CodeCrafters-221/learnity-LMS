import type { Course, CourseStatus } from '@/lib/core/types';

export const DEFAULT_LANDING_IDS = new Set([
  'course_html_css',
  'course_react',
  'course_nextjs',
  'course_flutter',
]);

export function isCourseOnLanding(course: Course): boolean {
  return course.showOnLanding !== undefined
    ? course.showOnLanding
    : DEFAULT_LANDING_IDS.has(course.id);
}

export interface HealthCheckItem {
  id: string;
  label: string;
  passed: boolean;
  hint: string;
}

export interface CourseHealth {
  score: number;
  passedCount: number;
  totalCount: number;
  level: 'ready' | 'warning' | 'draft';
  label: 'Prête' | 'À compléter' | 'Ébauche';
  checks: HealthCheckItem[];
  missingLabels: string[];
}

export function getCourseHealth(course: Course): CourseHealth {
  const allLessons = course.chapters.flatMap((ch) => ch.lessons);
  const hasChapters = course.chapters.length > 0;
  const hasLessons = course.lessonCount > 0 || allLessons.length > 0;
  const hasPreview = allLessons.some((l) => l.previewRank === 1);
  const hasQuiz = course.quizCount > 0;
  const hasPrice = course.lifetimePriceFcfa > 0;
  const hasObjectives = (course.objectives?.length ?? 0) > 0;

  const checks: HealthCheckItem[] = [
    {
      id: 'chapters',
      label: 'Structure en chapitres',
      passed: hasChapters,
      hint: hasChapters
        ? `${course.chapters.length} chapitre${course.chapters.length > 1 ? 's' : ''}`
        : 'Ajoute au moins un chapitre',
    },
    {
      id: 'lessons',
      label: 'Leçons publiables',
      passed: hasLessons,
      hint: hasLessons
        ? `${course.lessonCount} leçon${course.lessonCount > 1 ? 's' : ''}`
        : 'Aucune leçon créée',
    },
    {
      id: 'preview',
      label: 'Leçon d’aperçu gratuit',
      passed: hasPreview,
      hint: hasPreview ? 'Aperçu public actif' : 'Recommandé pour convertir',
    },
    {
      id: 'quiz',
      label: 'Évaluation / Quiz',
      passed: hasQuiz,
      hint: hasQuiz
        ? `${course.quizCount} quiz associé${course.quizCount > 1 ? 's' : ''}`
        : 'Aucun quiz configuré',
    },
    {
      id: 'price',
      label: 'Tarif à vie défini',
      passed: hasPrice,
      hint: hasPrice
        ? `${course.lifetimePriceFcfa.toLocaleString('fr-FR')} FCFA`
        : 'Prix à 0 FCFA',
    },
    {
      id: 'objectives',
      label: 'Objectifs pédagogiques',
      passed: hasObjectives,
      hint: hasObjectives
        ? `${course.objectives.length} objectif${course.objectives.length > 1 ? 's' : ''}`
        : 'Objectifs manquants',
    },
  ];

  const passedCount = checks.filter((c) => c.passed).length;
  const totalCount = checks.length;
  const score = Math.round((passedCount / totalCount) * 100);
  const missingLabels = checks.filter((c) => !c.passed).map((c) => c.label);

  if (score === 100 || (hasChapters && hasLessons && hasPrice && score >= 80)) {
    return {
      score,
      passedCount,
      totalCount,
      level: 'ready',
      label: 'Prête',
      checks,
      missingLabels,
    };
  }

  if (passedCount <= 2) {
    return {
      score,
      passedCount,
      totalCount,
      level: 'draft',
      label: 'Ébauche',
      checks,
      missingLabels,
    };
  }

  return {
    score,
    passedCount,
    totalCount,
    level: 'warning',
    label: 'À compléter',
    checks,
    missingLabels,
  };
}

export function getAccentTheme(variant: Course['accentVariant']) {
  switch (variant) {
    case 'orange':
      return {
        banner: 'bg-gradient-to-br from-[#FF5218] to-[#D93F0C] text-white',
        iconBg: 'bg-white/20 text-white border-white/25',
        subText: 'text-white/85',
        chip: 'bg-white/20 text-white border-white/20',
      };
    case 'yellow':
      return {
        banner:
          'bg-gradient-to-br from-[#FEF3C7] to-[#FDE68A] text-[#141413] dark:from-[#3B331C] dark:to-[#2C2618] dark:text-foreground',
        iconBg:
          'bg-[#141413] text-[#FDE68A] border-[#141413] dark:bg-[#F5DC70]/15 dark:text-[#F5DC70] dark:border-[#F5DC70]/30',
        subText: 'text-[#6B5A1E] dark:text-[#E8D27C]',
        chip: 'bg-[#141413]/10 text-[#141413] border-[#141413]/10 dark:bg-[#F5DC70]/15 dark:text-[#F5DC70] dark:border-[#F5DC70]/25',
      };
    case 'peach':
      return {
        banner:
          'bg-gradient-to-br from-[#FFEFE8] to-[#FFD8C7] text-[#141413] dark:from-[#3B261E] dark:to-[#2C1F1A] dark:text-foreground',
        iconBg: 'bg-[#FF5218] text-white border-[#FF5218]',
        subText: 'text-[#8C3D23] dark:text-[#F48E68]',
        chip: 'bg-[#FF5218]/12 text-[#B8320A] border-[#FF5218]/15 dark:bg-[#FF5218]/20 dark:text-[#FF9C78] dark:border-[#FF5218]/30',
      };
    case 'cream':
      return {
        banner:
          'bg-gradient-to-br from-[#F4F1EA] to-[#EAE5DA] text-[#141413] dark:from-[#312E2A] dark:to-[#262320] dark:text-foreground',
        iconBg: 'bg-card text-foreground border-border',
        subText: 'text-muted-foreground',
        chip: 'bg-card/80 text-foreground border-border',
      };
    case 'dark':
    default:
      return {
        banner: 'bg-gradient-to-br from-[#1C1B19] to-[#2F2D29] text-white',
        iconBg: 'bg-[#FF5218] text-white border-[#FF5218]',
        subText: 'text-[#C9C4BB]',
        chip: 'bg-white/12 text-white border-white/15',
      };
  }
}

export function getStatusBadgeClass(status: CourseStatus): string {
  switch (status) {
    case 'Publié':
      return 'bg-success-subtle text-success-foreground border-success-border';
    case 'Bientôt':
      return 'bg-warning-subtle text-warning-foreground border-warning-border';
    case 'Archivé':
      return 'bg-secondary text-muted-foreground border-border';
    case 'Brouillon':
    default:
      return 'bg-muted text-muted-foreground border-border';
  }
}
