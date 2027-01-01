import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTechnologyCatalog,
  flattenTechnologyCatalog,
  FALLBACK_TECHNOLOGY_GROUPS,
  matchesAnyTechnology,
  normalizeTechnologyKey,
} from './technologies';
import { buildAdaptiveLearningPath, computeRecommendations } from './ai-analysis';
import type { Course, User } from './types';
import type { CodingExercise, GuidedProject } from './lab-types';

test('normalizeTechnologyKey and matchesAnyTechnology handle aliases cleanly', () => {
  assert.equal(normalizeTechnologyKey('JavaScript'), 'javascript');
  assert.equal(normalizeTechnologyKey('JS'), 'javascript');
  assert.equal(normalizeTechnologyKey('HTML / CSS'), 'html/css');
  assert.equal(matchesAnyTechnology('Next.js App Router', ['Next.js']), true);
  assert.equal(matchesAnyTechnology('DOM', ['JavaScript']), true);
  assert.equal(matchesAnyTechnology('Python', ['React', 'TypeScript']), false);
});

test('buildTechnologyCatalog merges categories and published training courses without duplicates', () => {
  const groups = buildTechnologyCatalog({
    categories: [
      { domain: 'Développement web', technologies: ['HTML/CSS', 'JavaScript', 'React'] },
    ],
    courses: [
      { domain: 'Développement web', technology: 'Next.js', kind: 'training', status: 'Publié' },
      { domain: 'Développement web', technology: 'javascript', kind: 'training', status: 'Publié' },
      { domain: 'UNCHK', technology: 'Algorithmique', kind: 'reinforcement', status: 'Publié' },
      { domain: 'Brouillons', technology: 'Rust', kind: 'training', status: 'Brouillon' },
    ],
  });

  assert.equal(groups.length, 1);
  assert.deepEqual(groups[0].technologies, ['HTML/CSS', 'JavaScript', 'React', 'Next.js']);
  assert.deepEqual(flattenTechnologyCatalog(groups), ['HTML/CSS', 'JavaScript', 'React', 'Next.js']);

  // Empty catalog falls back cleanly
  assert.deepEqual(buildTechnologyCatalog({ categories: [], courses: [] }), FALLBACK_TECHNOLOGY_GROUPS);
});

test('buildAdaptiveLearningPath prioritizes courses, exercises, and projects matching user.technologies', () => {
  const user: User = {
    id: 'u_flutter',
    name: 'Moussa',
    initials: 'MO',
    email: 'moussa@gmail.com',
    emailVerified: true,
    role: 'learner',
    goal: 'Créer des applications mobiles',
    level: 'Débutant',
    technologies: ['Flutter'],
    academic: { isStudent: false, university: '', filiere: '', level: 'L1', semester: 'S1' },
    streakDays: 1,
    notifications: {
      emailReminders: true,
      liveSessionAlerts: true,
      weeklyTip: false,
      questionReplies: true,
    },
  };

  const makeCourse = (id: string, slug: string, title: string, technology: string): Course => ({
    id,
    slug,
    kind: 'training',
    title,
    subtitle: title,
    domain: 'Tech',
    technology,
    level: 'Débutant',
    format: 'Vidéo',
    status: 'Publié',
    lessonCount: 1,
    quizCount: 0,
    totalDuration: '1h',
    lifetimePriceFcfa: 0,
    accentVariant: 'dark',
    iconText: 'T',
    prerequisites: '',
    objectives: [],
    tags: [technology],
    ownerId: 'admin',
    chapters: [
      {
        id: `ch_${id}`,
        courseId: id,
        order: 1,
        title: 'Chapitre 1',
        lessons: [
          {
            id: `l_${id}_1`,
            chapterId: `ch_${id}`,
            title: `Intro ${technology}`,
            type: 'Texte',
            duration: '10 min',
            previewRank: 1,
            xpReward: 15,
            summary: `Bases de ${technology}`,
          },
        ],
      },
    ],
  });

  const makeExercise = (
    id: string,
    slug: string,
    title: string,
    category: CodingExercise['category']
  ): CodingExercise => ({
    id,
    slug,
    title,
    description: title,
    category,
    primaryLanguage: category === 'TypeScript' ? 'typescript' : 'javascript',
    difficulty: 'Débutant',
    durationMinutes: 15,
    xpReward: 20,
    objectives: [],
    instructions: [],
    validationCriteria: [],
    starterFiles: { html: '', css: '', js: '', ts: '' },
    tests: [],
    solutionFiles: { html: '', css: '', js: '', ts: '' },
    solutionExplanation: '',
    isPublished: true,
  });

  const makeProject = (id: string, slug: string, title: string, skills: string[]): GuidedProject => ({
    id,
    slug,
    title,
    tagline: title,
    description: title,
    difficulty: 'Débutant',
    estimatedHours: '2h',
    xpReward: 80,
    skills,
    accentVariant: 'dark',
    objectives: [],
    instructions: [],
    validationCriteria: [],
    starterFiles: { html: '', css: '', js: '', ts: '' },
    tests: [],
    solutionFiles: { html: '', css: '', js: '', ts: '' },
    solutionExplanation: '',
    isPublished: true,
  });

  const path = buildAdaptiveLearningPath({
    user,
    entitlements: [],
    courses: [
      makeCourse('c_js', 'js-bases', 'JavaScript moderne', 'JavaScript'),
      makeCourse('c_fl', 'flutter-bases', 'Flutter pour débutants', 'Flutter'),
    ],
    quizzes: [],
    quizAttempts: [],
    completedLessonIds: [],
    favoriteCourseIds: [],
    codingExercises: [
      makeExercise('ex_js', 'js-ex', 'Boucles JS', 'JavaScript'),
      makeExercise('ex_fl', 'flutter-ex', 'Widgets Flutter', 'React'),
    ],
    codingChallenges: [],
    guidedProjects: [
      makeProject('p_js', 'proj-js', 'App JS', ['JavaScript']),
      makeProject('p_fl', 'proj-fl', 'App Mobile Flutter', ['Flutter']),
    ],
    exerciseSubmissions: [],
    projectSubmissions: [],
  });

  assert.ok(path.steps.length >= 1);
  assert.equal(path.steps[0].title, 'Intro Flutter');
  assert.ok(path.focusSkills.includes('Flutter'));
  assert.ok(path.summary.includes('Flutter'));

  const recs = computeRecommendations({
    user: { ...user, technologies: ['TypeScript'] },
    entitlements: [],
    courses: [
      makeCourse('c_js', 'js-bases', 'JavaScript moderne', 'JavaScript'),
      makeCourse('c_ts', 'ts-bases', 'TypeScript pratique', 'TypeScript'),
    ],
    quizzes: [],
    quizAttempts: [],
    completedLessonIds: [],
    favoriteCourseIds: [],
    codingExercises: [
      makeExercise('ex_js', 'js-ex', 'Boucles JS', 'JavaScript'),
      makeExercise('ex_ts', 'ts-ex', 'Types TS', 'TypeScript'),
    ],
    codingChallenges: [],
    guidedProjects: [
      makeProject('p_js', 'proj-js', 'App JS', ['JavaScript']),
      makeProject('p_ts', 'proj-ts', 'API Typée', ['TypeScript']),
    ],
    exerciseSubmissions: [],
    projectSubmissions: [],
  });

  assert.equal(recs[0].title, 'Intro TypeScript');
  assert.equal(recs.find((r) => r.kind === 'exercise')?.title, 'Types TS');
  assert.equal(recs.find((r) => r.kind === 'project')?.title, 'API Typée');
});
