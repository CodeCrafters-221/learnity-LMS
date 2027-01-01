import { getAccess } from './access';
import { canAccessQuizForCourse } from './quiz';
import { matchesAnyTechnology } from './technologies';
import type {
  AiLearningPath,
  AiLearningPathStep,
  AiRecommendationItem,
  AiStudentAnalysis,
  DropoutRiskLevel,
} from './ai-types';
import type {
  CodingChallenge,
  CodingExercise,
  ExerciseSubmission,
  GuidedProject,
  ProjectSubmission,
} from './lab-types';
import type {
  Course,
  Entitlement,
  Quiz,
  QuizAttempt,
  User,
} from './types';

export interface StudentAnalyticsInput {
  user: User;
  entitlements: Entitlement[];
  courses: Course[];
  quizzes: Quiz[];
  quizAttempts: QuizAttempt[];
  completedLessonIds: string[];
  favoriteCourseIds: string[];
  codingExercises: CodingExercise[];
  codingChallenges: CodingChallenge[];
  guidedProjects: GuidedProject[];
  exerciseSubmissions: ExerciseSubmission[];
  projectSubmissions: ProjectSubmission[];
  now?: Date;
}

export function computeStudentAnalysis(input: StudentAnalyticsInput): AiStudentAnalysis {
  const now = input.now ?? new Date();
  const completedSet = new Set(input.completedLessonIds);
  const publishedCourses = input.courses.filter((c) => c.status === 'Publié');

  // 1. Count lessons & mastered skills
  const masteredSkills = new Set<string>();
  const totalPublishedLessons = publishedCourses.reduce(
    (sum, course) => sum + course.chapters.flatMap((ch) => ch.lessons).length,
    0
  );

  const courseStats = publishedCourses.map((course) => {
    const lessons = course.chapters.flatMap((ch) =>
      ch.lessons.map((l) => ({ ...l, chapterTitle: ch.title }))
    );
    const completedInCourse = lessons.filter((l) => completedSet.has(l.id)).length;
    const pct = lessons.length > 0 ? Math.round((completedInCourse / lessons.length) * 100) : 0;
    if (pct >= 60) {
      masteredSkills.add(course.technology);
    }
    return { course, lessons, completedInCourse, pct };
  });

  // 2. Passed quizzes & average score
  const userAttempts = input.quizAttempts.filter((a) =>
    a.userId ? a.userId === input.user.id : true
  );
  const passedQuizzes = userAttempts.filter((a) => a.passed).length;
  const failedAttempts = userAttempts.filter((a) => !a.passed);
  const averageQuizScore =
    userAttempts.length > 0
      ? Math.round(
          userAttempts.reduce((sum, a) => sum + a.scorePercent, 0) / userAttempts.length
        )
      : 0;

  for (const attempt of userAttempts) {
    if (attempt.passed && attempt.scorePercent >= 75) {
      const quiz = input.quizzes.find((q) => q.id === attempt.quizId);
      const course = publishedCourses.find((c) => c.id === quiz?.courseId);
      if (course) masteredSkills.add(course.technology);
    }
  }

  // 3. Passed coding exercises & projects
  const passedExerciseIds = new Set(
    input.exerciseSubmissions.filter((s) => s.passed).map((s) => s.targetId)
  );
  for (const ex of input.codingExercises) {
    if (passedExerciseIds.has(ex.id)) {
      masteredSkills.add(ex.category);
    }
  }
  for (const sub of input.projectSubmissions) {
    if (sub.publishedToPortfolio) {
      for (const skill of sub.skills) {
        masteredSkills.add(skill);
      }
    }
  }

  // 4. Recurring difficulties
  const recurringDifficulties: AiStudentAnalysis['recurringDifficulties'] = [];

  for (const failed of failedAttempts.slice(0, 4)) {
    recurringDifficulties.push({
      topic: failed.quizTitle,
      evidence: `Score de ${failed.scorePercent}% obtenu sur « ${failed.courseTitle} »`,
      severity: failed.scorePercent < 45 ? 'high' : 'moderate',
    });
  }

  const failedCodingByTarget = new Map<string, number>();
  for (const sub of input.exerciseSubmissions) {
    if (!sub.passed) {
      failedCodingByTarget.set(sub.targetSlug, (failedCodingByTarget.get(sub.targetSlug) ?? 0) + 1);
    }
  }
  for (const [slug, failCount] of failedCodingByTarget.entries()) {
    if (failCount >= 2 && !input.exerciseSubmissions.some((s) => s.targetSlug === slug && s.passed)) {
      const target =
        input.codingExercises.find((e) => e.slug === slug) ??
        input.codingChallenges.find((c) => c.slug === slug);
      recurringDifficulties.push({
        topic: target?.title ?? slug,
        evidence: `${failCount} tentatives échouées dans le laboratoire de code`,
        severity: failCount >= 4 ? 'high' : 'moderate',
      });
    }
  }

  // 5. Uncomprehended lessons (quiz failed on course/chapter or started course with stuck lessons)
  const uncomprehendedLessons: AiStudentAnalysis['uncomprehendedLessons'] = [];
  const seenLessonIds = new Set<string>();

  for (const failed of failedAttempts) {
    const quiz = input.quizzes.find((q) => q.id === failed.quizId);
    const course = publishedCourses.find((c) => c.id === quiz?.courseId);
    if (!course) continue;
    const chapter = quiz?.chapterId
      ? course.chapters.find((ch) => ch.id === quiz.chapterId)
      : course.chapters[0];
    const lesson = chapter?.lessons.find((l) => l.type !== 'Quiz') ?? chapter?.lessons[0];
    if (lesson && !seenLessonIds.has(lesson.id)) {
      seenLessonIds.add(lesson.id);
      uncomprehendedLessons.push({
        courseId: course.id,
        courseTitle: course.title,
        lessonId: lesson.id,
        lessonTitle: lesson.title,
        reason: `Score insuffisant (${failed.scorePercent}%) au quiz associé « ${failed.quizTitle} »`,
        href: `/cours/${course.slug}/lecons/${lesson.id}`,
      });
    }
  }

  for (const stat of courseStats) {
    if (stat.completedInCourse > 0 && stat.pct < 100) {
      const access = getAccess(input.user, input.entitlements, stat.course, now);
      const nextUnfinished = stat.lessons.find(
        (l) => !completedSet.has(l.id) && access.canAccessLesson(l)
      );
      if (nextUnfinished && !seenLessonIds.has(nextUnfinished.id)) {
        seenLessonIds.add(nextUnfinished.id);
        uncomprehendedLessons.push({
          courseId: stat.course.id,
          courseTitle: stat.course.title,
          lessonId: nextUnfinished.id,
          lessonTitle: nextUnfinished.title,
          reason: `Leçon suivante en attente dans un cours commencé (${stat.pct}% complété)`,
          href: `/cours/${stat.course.slug}/lecons/${nextUnfinished.id}`,
        });
      }
    }
  }

  // 6. Dropout risk calculation
  let riskScore = 15;
  const signals: string[] = [];

  if (input.user.streakDays <= 1) {
    riskScore += 25;
    signals.push('Série quotidienne faible (<= 1 jour)');
  } else if (input.user.streakDays < 4) {
    riskScore += 10;
    signals.push('Régularité modérée cette semaine');
  } else {
    riskScore -= 10;
  }

  if (input.completedLessonIds.length === 0) {
    riskScore += 25;
    signals.push('Aucune leçon encore validée');
  }

  if (failedAttempts.length > passedQuizzes) {
    riskScore += 22;
    signals.push(`${failedAttempts.length} quiz échoué(s) contre ${passedQuizzes} réussi(s)`);
  }

  if (passedExerciseIds.size === 0 && input.exerciseSubmissions.length > 0) {
    riskScore += 12;
    signals.push('Exercices de code commencés mais aucun validé');
  }

  const startedIncomplete = courseStats.filter((c) => c.pct > 0 && c.pct < 30).length;
  if (startedIncomplete >= 2) {
    riskScore += 15;
    signals.push(`${startedIncomplete} formations commencées sans dépasser 30%`);
  }

  const clampedRiskScore = Math.max(5, Math.min(95, riskScore));
  const riskLevel: DropoutRiskLevel =
    clampedRiskScore >= 60 ? 'high' : clampedRiskScore >= 35 ? 'medium' : 'low';

  if (signals.length === 0) {
    signals.push('Progression régulière, bonne rétention aux quiz et pratique active.');
  }

  // 7. Next recommended steps
  const userTechs = input.user.technologies ?? [];
  const nextRecommendedSteps: string[] = [];
  if (uncomprehendedLessons[0]) {
    nextRecommendedSteps.push(
      `Revoir la leçon « ${uncomprehendedLessons[0].lessonTitle} » (${uncomprehendedLessons[0].courseTitle}).`
    );
  }
  const unpublishedExercises = input.codingExercises.filter(
    (ex) => ex.isPublished && !passedExerciseIds.has(ex.id)
  );
  const nextExercise =
    unpublishedExercises.find((ex) =>
      matchesAnyTechnology([ex.category, ex.primaryLanguage, ex.title], userTechs)
    ) ?? unpublishedExercises[0];
  if (nextExercise) {
    nextRecommendedSteps.push(
      `Valider l'exercice pratique « ${nextExercise.title} » dans le laboratoire Monaco.`
    );
  }
  const availableProjects = input.guidedProjects.filter(
    (p) =>
      p.isPublished &&
      !input.projectSubmissions.some((s) => s.projectSlug === p.slug && s.publishedToPortfolio)
  );
  const nextProject =
    availableProjects.find((p) => matchesAnyTechnology([...p.skills, p.title], userTechs)) ??
    availableProjects[0];
  if (nextProject) {
    nextRecommendedSteps.push(
      `Construire et publier le projet « ${nextProject.title} » sur votre portfolio.`
    );
  }
  if (nextRecommendedSteps.length === 0) {
    nextRecommendedSteps.push('Explorer un défi algorithmique avancé et solliciter le Tuteur IA pour une revue de code.');
  }

  return {
    userId: input.user.id,
    userName: input.user.name,
    computedAt: now.toISOString(),
    masteredSkills: Array.from(masteredSkills),
    recurringDifficulties,
    uncomprehendedLessons: uncomprehendedLessons.slice(0, 6),
    dropoutRisk: {
      level: riskLevel,
      score: clampedRiskScore,
      signals,
    },
    nextRecommendedSteps,
    metrics: {
      completedLessons: input.completedLessonIds.length,
      totalPublishedLessons,
      passedQuizzes,
      averageQuizScore,
      passedExercises: passedExerciseIds.size,
      streakDays: input.user.streakDays,
    },
  };
}

export function computeRecommendations(input: StudentAnalyticsInput): AiRecommendationItem[] {
  const analysis = computeStudentAnalysis(input);
  const userTechs = input.user.technologies ?? [];
  const completedSet = new Set(input.completedLessonIds);
  const passedExSet = new Set(
    input.exerciseSubmissions.filter((s) => s.passed).map((s) => s.targetId)
  );
  const publishedCourses = input.courses.filter((c) => c.status === 'Publié');
  const seenLessonIds = new Set<string>();

  const items: AiRecommendationItem[] = [];

  for (const lesson of analysis.uncomprehendedLessons.slice(0, 2)) {
    const course = publishedCourses.find((c) => c.id === lesson.courseId);
    const techMatch = course
      ? matchesAnyTechnology(
          [course.technology, course.domain, course.title, ...course.tags],
          userTechs
        )
      : false;
    seenLessonIds.add(lesson.lessonId);
    items.push({
      id: `rec_lesson_${lesson.lessonId}`,
      kind: 'lesson',
      title: lesson.lessonTitle,
      subtitle: lesson.courseTitle,
      reason: lesson.reason,
      impactXp: 15,
      priorityScore: techMatch ? 98 : 95,
      href: lesson.href,
    });
  }

  // Course / entry-lesson recommendations aligned with user.technologies and user.level
  const courseLessonCandidates: (AiRecommendationItem & { lessonId: string })[] = [];
  for (const course of publishedCourses) {
    const access = getAccess(input.user, input.entitlements, course, input.now);
    if (!access.canViewMeta) continue;
    const allLessons = course.chapters.flatMap((ch) => ch.lessons);
    const nextLesson =
      allLessons.find(
        (l) => l.type !== 'Quiz' && !completedSet.has(l.id) && access.canAccessLesson(l)
      ) ?? allLessons.find((l) => !completedSet.has(l.id) && access.canAccessLesson(l));
    if (!nextLesson || seenLessonIds.has(nextLesson.id)) continue;

    const techMatch = matchesAnyTechnology(
      [course.technology, course.domain, course.title, ...course.tags],
      userTechs
    );
    const levelMatch = course.level === input.user.level;
    const favBonus = input.favoriteCourseIds.includes(course.id) ? 1 : 0;
    const priorityScore = (techMatch && levelMatch ? 96 : techMatch ? 92 : 74) + favBonus;

    courseLessonCandidates.push({
      lessonId: nextLesson.id,
      id: `rec_course_${course.id}_${nextLesson.id}`,
      kind: 'lesson',
      title: nextLesson.title,
      subtitle: course.title,
      reason: techMatch
        ? `Aligné sur ton choix ${course.technology} (${input.user.level}).`
        : `Prochaine étape accessible pour progresser en ${course.technology}.`,
      impactXp: nextLesson.xpReward || 15,
      priorityScore,
      href: `/cours/${course.slug}/lecons/${nextLesson.id}`,
    });
  }

  for (const candidate of courseLessonCandidates
    .sort((a, b) => b.priorityScore - a.priorityScore)
    .slice(0, 2)) {
    seenLessonIds.add(candidate.lessonId);
    const { lessonId: _lessonId, ...rec } = candidate;
    items.push(rec);
  }

  const passedQuizIds = new Set(
    input.quizAttempts.filter((a) => a.passed).map((a) => a.quizId)
  );
  const quizCandidates: AiRecommendationItem[] = [];
  for (const quiz of input.quizzes) {
    if (passedQuizIds.has(quiz.id)) continue;
    const course = publishedCourses.find((c) => c.id === quiz.courseId);
    if (!course) continue;
    if (!canAccessQuizForCourse(input.user, input.entitlements, course, quiz, input.now)) continue;

    const techMatch = matchesAnyTechnology(
      [course.technology, course.domain, quiz.title, quiz.courseLabel, ...course.tags],
      userTechs
    );
    quizCandidates.push({
      id: `rec_quiz_${quiz.id}`,
      kind: 'quiz',
      title: quiz.title,
      subtitle: quiz.courseLabel,
      reason: techMatch
        ? `Aligné sur ton choix ${course.technology} pour valider tes acquis.`
        : 'Valider vos acquis et identifier les chapitres à renforcer.',
      impactXp: quiz.xpReward,
      priorityScore: 74 + (techMatch ? 15 : 0),
      href: `/quiz/${quiz.id}`,
    });
  }
  for (const quizRec of quizCandidates
    .sort((a, b) => b.priorityScore - a.priorityScore)
    .slice(0, 2)) {
    items.push(quizRec);
  }

  const exerciseCandidates: AiRecommendationItem[] = input.codingExercises
    .filter((ex) => ex.isPublished && !passedExSet.has(ex.id))
    .map((ex) => {
      const techMatch = matchesAnyTechnology(
        [ex.category, ex.primaryLanguage, ex.title],
        userTechs
      );
      return {
        id: `rec_ex_${ex.id}`,
        kind: 'exercise' as const,
        title: ex.title,
        subtitle: `${ex.category} · ${ex.difficulty}`,
        reason: techMatch
          ? `Pratique ciblée sur ${ex.category} (${input.user.level}) en lien avec tes technologies.`
          : 'Pratique guidée recommandée pour ancrer la syntaxe en conditions réelles.',
        impactXp: ex.xpReward,
        priorityScore: 72 + (techMatch ? 18 : 0),
        href: `/pratique/${ex.slug}`,
      };
    })
    .sort((a, b) => b.priorityScore - a.priorityScore)
    .slice(0, 2);
  items.push(...exerciseCandidates);

  const projectCandidate = input.guidedProjects
    .filter(
      (p) =>
        p.isPublished &&
        !input.projectSubmissions.some((s) => s.projectSlug === p.slug && s.publishedToPortfolio)
    )
    .map((p) => {
      const techMatch = matchesAnyTechnology([...p.skills, p.title], userTechs);
      return {
        id: `rec_proj_${p.id}`,
        kind: 'project' as const,
        title: p.title,
        subtitle: `${p.difficulty} · ${p.estimatedHours}`,
        reason: techMatch
          ? `Projet concret aligné sur ${p.skills.slice(0, 2).join(', ')} pour ton portfolio.`
          : 'Projet concret valorisable sur votre portfolio étudiant.',
        impactXp: p.xpReward,
        priorityScore: 68 + (techMatch ? 16 : 0),
        href: `/projets/${p.slug}`,
      };
    })
    .sort((a, b) => b.priorityScore - a.priorityScore)[0];
  if (projectCandidate) {
    items.push(projectCandidate);
  }

  return items.sort((a, b) => b.priorityScore - a.priorityScore).slice(0, 6);
}

export function buildAdaptiveLearningPath(input: StudentAnalyticsInput): AiLearningPath {
  const now = input.now ?? new Date();
  const analysis = computeStudentAnalysis(input);
  const recommendations = computeRecommendations(input);

  const steps: AiLearningPathStep[] = recommendations.map((rec, index) => ({
    id: `step_${index + 1}_${rec.id}`,
    order: index + 1,
    kind: rec.kind === 'challenge' ? 'exercise' : rec.kind,
    targetId: rec.id,
    title: rec.title,
    reason: rec.reason,
    estimatedMinutes: rec.kind === 'project' ? 90 : rec.kind === 'quiz' ? 15 : 25,
    priority: index === 0 ? 'critique' : index <= 2 ? 'recommandé' : 'consolidation',
    status: 'todo',
    href: rec.href,
  }));

  const focusSkills = Array.from(
    new Set([
      ...input.user.technologies,
      ...analysis.recurringDifficulties.map((d) => d.topic),
    ])
  ).slice(0, 5);

  const techSummary =
    input.user.technologies.length > 0
      ? ` centré sur ${input.user.technologies.slice(0, 3).join(', ')}`
      : '';

  return {
    id: `path_${input.user.id}`,
    userId: input.user.id,
    goal: input.user.goal,
    currentLevel: input.user.level,
    summary:
      analysis.recurringDifficulties.length > 0
        ? `Parcours ciblé${techSummary} pour consolider ${analysis.recurringDifficulties[0].topic} et progresser vers votre objectif « ${input.user.goal} ».`
        : `Parcours progressif${techSummary} aligné sur votre niveau ${input.user.level} et votre objectif « ${input.user.goal} ».`,
    focusSkills,
    steps,
    generatedBy: 'adaptive_engine',
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };
}
