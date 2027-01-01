import type { NextRequest, NextResponse } from 'next/server';
import { cookies, headers } from 'next/headers';
import { getAccess } from '@/lib/core/access';
import {
  computeRecommendations,
  computeStudentAnalysis,
} from '@/lib/core/ai-analysis';
import { buildAiQuotaSummary } from '@/lib/core/ai-quota';
import { sanitizeQuizForClient } from '@/lib/core/quiz';
import { computeTotalXp, computeLeaderboard } from '@/lib/core/xp';
import { getSubscriptionStatus } from '@/lib/core/subscription';
import { isAdminRole, isStaffRole } from '@/lib/core/rbac';
import {
  canAccessUnchk,
  isReinforcementPlan,
  isUnchkEmail,
} from '@/lib/core/unchk-access';
import type { Course, User } from '@/lib/core/types';
import type {
  PortfolioAchievement,
  StudentPortfolioProfile,
} from '@/lib/core/lab-types';
import { signValue, verifySignedValue } from './security';
import { saveStoreAsync, type ServerStore } from './store';
import { isConvexAuthConfigured, isConvexConfigured, getConvexSiteUrl } from '@/lib/convex/config';
import { getConvexAuthNextServer } from '@/lib/convex/server';
import { api } from '@/convex/_generated/api';

export const SESSION_COOKIE_NAME = 'learnity_uid';

export function setSessionCookie(
  res: NextResponse,
  req: NextRequest,
  value: string
): void {
  const isHttps =
    req.nextUrl.protocol === 'https:' ||
    req.headers.get('x-forwarded-proto') === 'https';

  const signed = signValue(value);

  res.cookies.set(SESSION_COOKIE_NAME, signed, {
    httpOnly: true,
    sameSite: isHttps ? 'none' : 'lax',
    secure: isHttps,
    partitioned: isHttps ? true : undefined,
    path: '/',
    maxAge: 60 * 60 * 24 * 7,
  });
}

export async function hasActiveSession(): Promise<boolean> {
  try {
    if (isConvexAuthConfigured()) {
      const convexServer = getConvexAuthNextServer();
      if (!convexServer) return false;
      return await convexServer.isAuthenticated().catch(() => false);
    }

    const cookieStore = await cookies();
    const rawCookie = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    const uid = verifySignedValue(rawCookie);
    return Boolean(uid && uid !== 'guest');
  } catch {
    return false;
  }
}

function mergeStringArrayMapKey(
  map: Record<string, string[]> | undefined,
  oldId: string,
  nextId: string
): void {
  if (!map || !Object.prototype.hasOwnProperty.call(map, oldId)) return;
  const merged = Array.from(new Set([...(map[nextId] ?? []), ...(map[oldId] ?? [])]));
  map[nextId] = merged;
  delete map[oldId];
}

function reconcileUserIdInStore(
  store: ServerStore,
  oldId: string,
  nextId: string
): void {
  if (!oldId || !nextId || oldId === nextId) return;

  mergeStringArrayMapKey(store.completedLessonIds, oldId, nextId);
  mergeStringArrayMapKey(store.completedExerciseIds, oldId, nextId);
  mergeStringArrayMapKey(store.favoriteCourseIds, oldId, nextId);
  mergeStringArrayMapKey(store.knownQuestionIds, oldId, nextId);
  mergeStringArrayMapKey(store.reviewQuestionIds, oldId, nextId);
  mergeStringArrayMapKey(store.prepaChecklistIds, oldId, nextId);

  if (store.passwordHashes?.[oldId] && !store.passwordHashes[nextId]) {
    store.passwordHashes[nextId] = store.passwordHashes[oldId];
    delete store.passwordHashes[oldId];
  }
  if (store.labDrafts?.[oldId]) {
    store.labDrafts[nextId] = store.labDrafts[nextId] ?? store.labDrafts[oldId];
    delete store.labDrafts[oldId];
  }
  if (store.courseWorkspaces?.[oldId]) {
    store.courseWorkspaces[nextId] =
      store.courseWorkspaces[nextId] ?? store.courseWorkspaces[oldId];
    delete store.courseWorkspaces[oldId];
  }
  if (store.portfolioProfiles?.[oldId]) {
    if (!store.portfolioProfiles[nextId]) {
      store.portfolioProfiles[nextId] = {
        ...store.portfolioProfiles[oldId],
        userId: nextId,
      };
    }
    delete store.portfolioProfiles[oldId];
  }
  if (store.aiPreferences?.[oldId]) {
    if (!store.aiPreferences[nextId]) {
      store.aiPreferences[nextId] = {
        ...store.aiPreferences[oldId],
        userId: nextId,
      };
    }
    delete store.aiPreferences[oldId];
  }
  if (store.aiLearningPaths?.[oldId]) {
    if (!store.aiLearningPaths[nextId]) {
      store.aiLearningPaths[nextId] = {
        ...store.aiLearningPaths[oldId],
        userId: nextId,
      };
    }
    delete store.aiLearningPaths[oldId];
  }
  if (store.aiStudentAnalyses?.[oldId]) {
    if (!store.aiStudentAnalyses[nextId]) {
      store.aiStudentAnalyses[nextId] = {
        ...store.aiStudentAnalyses[oldId],
        userId: nextId,
      };
    }
    delete store.aiStudentAnalyses[oldId];
  }

  for (const ent of store.entitlements ?? []) {
    if (ent.userId === oldId) ent.userId = nextId;
  }
  for (const qa of store.quizAttempts ?? []) {
    if (qa.userId === oldId) qa.userId = nextId;
  }
  for (const ev of store.xpEvents ?? []) {
    if (ev.userId === oldId) ev.userId = nextId;
  }
  for (const p of store.payments ?? []) {
    if (p.userId === oldId) p.userId = nextId;
  }
  for (const s of store.exerciseSubmissions ?? []) {
    if (s.userId === oldId) s.userId = nextId;
  }
  for (const p of store.projectSubmissions ?? []) {
    if (p.userId === oldId) p.userId = nextId;
  }
  for (const c of store.aiConversations ?? []) {
    if (c.userId === oldId) c.userId = nextId;
  }
  for (const u of store.aiUsageQuotas ?? []) {
    if (u.userId === oldId) u.userId = nextId;
  }
  if (store.currentUserId === oldId) {
    store.currentUserId = nextId;
  }
}

export async function getSessionUser(store: ServerStore): Promise<User | null> {
  try {
    // When Convex Auth is configured, it is the single source of truth for sessions.
    // Never fall back to the legacy demo cookie (`learnity_uid` / user_aminata).
    if (isConvexAuthConfigured()) {
      const convexServer = getConvexAuthNextServer();
      if (!convexServer || !(await convexServer.isAuthenticated())) {
        return null;
      }

      const convexUser = await convexServer
        .fetchAuthQuery(api.users.me, {})
        .catch(() => null);

      if (convexUser) {
        const email = convexUser.email.trim().toLowerCase();
        const roleMap: Record<string, User['role']> = {
          Student: 'learner',
          Instructor: 'Instructor',
          Admin: 'admin',
          SuperAdmin: 'SuperAdmin',
        };
        const mappedRole = roleMap[convexUser.roleName] ?? 'learner';

        let existing = store.users.find(
          (u) => u.email.toLowerCase() === email || u.id === String(convexUser._id)
        );
        let dirty = false;

        if (!existing) {
          existing = {
            id: String(convexUser._id),
            name: convexUser.name,
            initials: convexUser.initials,
            avatarColor: convexUser.avatarColor || '#141413',
            ...(convexUser.avatarUrl ? { avatarUrl: convexUser.avatarUrl } : {}),
            email,
            emailVerified: convexUser.emailVerified,
            role: mappedRole,
            goal: convexUser.goal,
            level: convexUser.level,
            technologies: convexUser.technologies,
            academic: convexUser.academic,
            streakDays: convexUser.streakDays,
            notifications: convexUser.notifications,
            onboardingCompleted: convexUser.onboardingCompleted,
          };
          store.users.push(existing);
          store.completedLessonIds[existing.id] = store.completedLessonIds[existing.id] ?? [];
          store.completedExerciseIds[existing.id] = store.completedExerciseIds[existing.id] ?? [];
          store.favoriteCourseIds[existing.id] = store.favoriteCourseIds[existing.id] ?? [];
          store.knownQuestionIds[existing.id] = store.knownQuestionIds[existing.id] ?? [];
          store.reviewQuestionIds[existing.id] = store.reviewQuestionIds[existing.id] ?? [];
          store.prepaChecklistIds[existing.id] = store.prepaChecklistIds[existing.id] ?? [];
          dirty = true;
        } else {
          const nextId = String(convexUser._id);
          if (existing.id !== nextId) {
            reconcileUserIdInStore(store, existing.id, nextId);
            existing.id = nextId;
            dirty = true;
          }
          const technologiesChanged =
            JSON.stringify(existing.technologies) !==
            JSON.stringify(convexUser.technologies);
          const academicChanged =
            JSON.stringify(existing.academic) !== JSON.stringify(convexUser.academic);
          if (
            existing.role !== mappedRole ||
            existing.name !== convexUser.name ||
            existing.emailVerified !== convexUser.emailVerified ||
            existing.onboardingCompleted !== convexUser.onboardingCompleted ||
            existing.goal !== convexUser.goal ||
            existing.level !== convexUser.level ||
            technologiesChanged ||
            academicChanged ||
            (convexUser.avatarColor && existing.avatarColor !== convexUser.avatarColor) ||
            (convexUser.avatarUrl && existing.avatarUrl !== convexUser.avatarUrl)
          ) {
            existing.role = mappedRole;
            existing.name = convexUser.name;
            existing.emailVerified = convexUser.emailVerified;
            existing.onboardingCompleted = convexUser.onboardingCompleted;
            existing.goal = convexUser.goal;
            existing.level = convexUser.level;
            existing.technologies = [...convexUser.technologies];
            existing.academic = { ...convexUser.academic };
            if (convexUser.avatarColor) existing.avatarColor = convexUser.avatarColor;
            if (convexUser.avatarUrl) existing.avatarUrl = convexUser.avatarUrl;
            dirty = true;
          }
        }

        if (dirty) {
          await saveStoreAsync(store);
        }
        return existing;
      }

      // Fallback 1: read Better Auth user via Convex query
      const authUser = await convexServer
        .fetchAuthQuery(api.auth.getAuthUser, {})
        .catch(() => null);

      if (authUser && typeof authUser === 'object' && 'email' in authUser && authUser.email) {
        const upserted = upsertExternalAuthUser(store, {
          email: String(authUser.email),
          name: 'name' in authUser && authUser.name ? String(authUser.name) : undefined,
          avatarUrl:
            'image' in authUser && typeof authUser.image === 'string'
              ? authUser.image
              : undefined,
          emailVerified:
            'emailVerified' in authUser ? Boolean(authUser.emailVerified) : false,
        });
        await saveStoreAsync(store);
        return upserted;
      }

      // Fallback 2: query Better Auth /get-session directly with incoming cookies
      const convexSiteUrl = getConvexSiteUrl();
      if (convexSiteUrl) {
        const reqHeaders = await headers();
        const cookieHeader = reqHeaders.get('cookie') ?? '';
        for (const basePath of ['/api/better-auth', '/api/auth']) {
          try {
            const res = await fetch(`${convexSiteUrl}${basePath}/get-session`, {
              headers: { cookie: cookieHeader },
              cache: 'no-store',
              signal: AbortSignal.timeout(8_000),
            });
            if (res.ok) {
              const data = (await res.json()) as {
                user?: {
                  email?: string;
                  name?: string;
                  image?: string | null;
                  emailVerified?: boolean;
                } | null;
              } | null;
              if (data?.user?.email) {
                const upserted = upsertExternalAuthUser(store, {
                  email: data.user.email,
                  name: data.user.name,
                  avatarUrl: data.user.image ?? undefined,
                  emailVerified: Boolean(data.user.emailVerified),
                });
                await saveStoreAsync(store);
                return upserted;
              }
            }
          } catch {
            // try next basePath
          }
        }
      }

      return null;
    }

    // Legacy local demo mode (when Convex is not configured)
    const cookieStore = await cookies();
    const rawCookie = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    const uid = verifySignedValue(rawCookie);
    if (!uid || uid === 'guest') return null;
    return store.users.find((u) => u.id === uid) ?? null;
  } catch {
    // cookies() unavailable outside request context
    return null;
  }
}

export function serializeClientState(store: ServerStore, user: User | null) {
  const isAdmin = isAdminRole(user?.role);
  const isStaff = isStaffRole(user?.role);
  const allowUnchk = canAccessUnchk(user);
  const scopedRenforcementCourses = allowUnchk
    ? isStaff
      ? store.renforcementCourses
      : store.renforcementCourses.filter(
          (c) => c.status !== 'Brouillon' && c.status !== 'Archivé'
        )
    : [];

  // Sanitize courses & lessons server-side via getAccess() (BR-01 / BR-03)
  const sanitizeCourse = (course: Course) => {
    const access = getAccess(user, store.entitlements, course);
    return {
      ...course,
      accessInfo: {
        hasPaidEntitlement: access.hasPaidEntitlement,
        canAccessQuiz: access.canAccessQuiz,
        canDownloadResources: access.canDownloadResources,
        canEarnXp: access.canEarnXp,
        canAskQuestion: access.canAskQuestion,
        reason: access.reason,
      },
      chapters: course.chapters.map((ch) => ({
        ...ch,
        lessons: ch.lessons.map((l) => {
          const unlocked = access.canAccessLesson(l);
          return {
            ...l,
            unlocked,
            videoFileName: unlocked ? l.videoFileName : undefined,
            videoUrl: unlocked ? l.videoUrl : undefined,
            videoSourceType: unlocked ? l.videoSourceType : undefined,
            resources: access.canDownloadResources
              ? l.resources
              : l.resources?.map((r) => ({
                  ...r,
                  fileUrl: undefined,
                  sourceType: undefined,
                  locked: true,
                })),
            summary: unlocked
              ? l.summary
              : 'Contenu réservé aux membres disposant d’un accès actif.',
            contentMarkdown: unlocked ? l.contentMarkdown : undefined,
            contentBlocks: unlocked ? l.contentBlocks : undefined,
            codeSnippet: unlocked ? l.codeSnippet : undefined,
            sandboxUrl: unlocked ? l.sandboxUrl : undefined,
            keyTakeaway: unlocked ? l.keyTakeaway : undefined,
            exercise:
              unlocked && l.exercise
                ? {
                    ...l.exercise,
                    solutionCode: isStaff ? l.exercise.solutionCode : '',
                  }
                : undefined,
          };
        }),
      })),
    };
  };

  const uid = user?.id ?? null;
  const totalXp = user ? computeTotalXp(store.xpEvents, user.id) : 0;

  const userEntitlements = user
    ? store.entitlements.filter((e) => e.userId === user.id)
    : [];

  const primaryTrainingEnt =
    userEntitlements.find((e) => e.scope === 'all_courses' && e.active) ?? null;
  const primaryRenfoEnt =
    userEntitlements.find((e) => e.scope === 'reinforcement' && e.active) ?? null;

  const trainingSubStatus = getSubscriptionStatus(primaryTrainingEnt);
  const renfoSubStatus = getSubscriptionStatus(primaryRenfoEnt);

  const validCourseIds = new Set(
    [...(store.courses ?? []), ...scopedRenforcementCourses].map((c) => c.id)
  );
  const reinforcementLessonIds = allowUnchk
    ? new Set<string>()
    : new Set(
        (store.renforcementCourses ?? []).flatMap((c) =>
          c.chapters.flatMap((ch) => ch.lessons.map((l) => l.id))
        )
      );
  const validQuizzes = store.quizzes.filter((q) => validCourseIds.has(q.courseId));
  const sanitizedQuizzes = validQuizzes.map((q) => sanitizeQuizForClient(q));

  // Compute per-course XP earned by current user for course-filtered leaderboard & progress
  const courseXpByCourseId: Record<string, number> = {};
  if (uid) {
    for (const ev of store.xpEvents) {
      if (ev.userId === uid && ev.courseId) {
        courseXpByCourseId[ev.courseId] = (courseXpByCourseId[ev.courseId] ?? 0) + ev.amount;
      }
    }
  }

  // When Convex is configured, the leaderboard is fetched live from Convex on the client
  // (never leak static demo peers into the live app state).
  const leaderboard = isConvexConfigured()
    ? []
    : computeLeaderboard(
        store.leaderboardPeers.map((p) =>
          p.isCurrentUser
            ? {
                ...p,
                name: user ? user.name : p.name,
                xp: user ? totalXp : p.xp,
              }
            : p
        )
      );

  // Scope sensitive/global records by role so non-admins never receive peer PII or hidden records
  const scopedPayments = isAdmin
    ? store.payments
    : user
      ? store.payments.filter((p) => p.userId === user.id)
      : [];

  const scopedQuizAttempts = user
    ? store.quizAttempts.filter((qa) => qa.userId === user.id)
    : [];

  const scopedExerciseSubmissions = uid
    ? store.exerciseSubmissions.filter((s) => s.userId === uid)
    : [];
  const scopedProjectSubmissions = uid
    ? store.projectSubmissions.filter((p) => p.userId === uid)
    : [];
  const scopedLabDrafts = uid ? (store.labDrafts?.[uid] ?? []) : [];

  const defaultPortfolio: StudentPortfolioProfile | null = user
    ? (store.portfolioProfiles?.[user.id] ?? {
        userId: user.id,
        headline: `${user.goal} · Apprenant Learnity`,
        bio: 'Portfolio généré à partir des exercices, projets guidés et formations Learnity.',
        location: 'Sénégal',
        githubUrl: '',
        linkedinUrl: '',
        websiteUrl: '',
        availableForWork: false,
        customSkills: [...user.technologies],
        updatedAt: new Date().toISOString(),
      })
    : null;

  const passedExercisesCount = new Set(
    scopedExerciseSubmissions
      .filter((s) => s.targetType === 'exercise' && s.passed)
      .map((s) => s.targetSlug || s.targetId)
  ).size;
  const passedChallengesCount = new Set(
    scopedExerciseSubmissions
      .filter((s) => s.targetType === 'challenge' && s.passed)
      .map((s) => s.targetSlug || s.targetId)
  ).size;
  const publishedProjectsCount = scopedProjectSubmissions.filter(
    (p) => p.publishedToPortfolio
  ).length;

  const achievements: PortfolioAchievement[] = [];
  if (passedExercisesCount >= 1) {
    achievements.push({
      id: 'ach_first_code',
      title: 'Premier code validé',
      description: 'Au moins un exercice pratique validé par les tests automatisés.',
      earnedAt: new Date().toISOString(),
      category: 'exercise',
    });
  }
  if (passedChallengesCount >= 1) {
    achievements.push({
      id: 'ach_challenger',
      title: 'Esprit algorithmique',
      description: 'Défi de code résolu dans la sandbox sécurisée.',
      earnedAt: new Date().toISOString(),
      category: 'challenge',
    });
  }
  if (publishedProjectsCount >= 1) {
    achievements.push({
      id: 'ach_builder',
      title: 'Bâtisseur de projets',
      description: 'Premier projet concret publié dans le portfolio étudiant.',
      earnedAt: new Date().toISOString(),
      category: 'project',
    });
  }
  if (uid && (store.completedLessonIds[uid]?.length ?? 0) >= 3) {
    achievements.push({
      id: 'ach_consistent',
      title: 'Progression régulière',
      description: 'Plusieurs leçons complétées sur le parcours Learnity.',
      earnedAt: new Date().toISOString(),
      category: 'course',
    });
  }

  // Phase 3 AI Ecosystem (scoped strictly to authenticated user or staff)
  const aiQuota = buildAiQuotaSummary({
    user,
    entitlements: store.entitlements,
    usageEntries: store.aiUsageQuotas ?? [],
  });

  const aiPreferences = uid
    ? (store.aiPreferences?.[uid] ?? {
        userId: uid,
        tutorTone: 'bienveillant' as const,
        defaultHintLevel: 1 as const,
        preferredLanguage: 'fr' as const,
        neverRevealFullSolutionFirst: true,
        updatedAt: new Date().toISOString(),
      })
    : null;

  const aiConversations = uid
    ? (store.aiConversations ?? [])
        .filter((c) => c.userId === uid && !c.archived)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    : [];

  const analyticsInput = user
    ? {
        user,
        entitlements: store.entitlements,
        courses: allowUnchk
          ? [...store.courses, ...scopedRenforcementCourses]
          : [...store.courses],
        quizzes: validQuizzes,
        quizAttempts: scopedQuizAttempts,
        completedLessonIds: store.completedLessonIds[user.id] ?? [],
        favoriteCourseIds: store.favoriteCourseIds[user.id] ?? [],
        codingExercises: store.codingExercises ?? [],
        codingChallenges: store.codingChallenges ?? [],
        guidedProjects: store.guidedProjects ?? [],
        exerciseSubmissions: scopedExerciseSubmissions,
        projectSubmissions: scopedProjectSubmissions,
      }
    : null;

  const computedAnalysis = analyticsInput ? computeStudentAnalysis(analyticsInput) : null;
  const storedAnalysis = uid ? store.aiStudentAnalyses?.[uid] : null;
  const aiStudentAnalysis = computedAnalysis
    ? {
        ...computedAnalysis,
        pedagogicalSummary: storedAnalysis?.pedagogicalSummary,
      }
    : null;

  const aiRecommendations = analyticsInput ? computeRecommendations(analyticsInput) : [];
  const rawAiLearningPath = uid ? (store.aiLearningPaths?.[uid] ?? null) : null;
  const aiLearningPath = (() => {
    if (!rawAiLearningPath) return null;
    if (allowUnchk) return rawAiLearningPath;
    const renfoCourseIds = new Set((store.renforcementCourses ?? []).map((c) => c.id));
    const renfoCourseSlugs = new Set((store.renforcementCourses ?? []).map((c) => c.slug));
    const renfoQuizIds = new Set(
      (store.quizzes ?? [])
        .filter((q) => renfoCourseIds.has(q.courseId))
        .map((q) => q.id)
    );
    const filteredSteps = rawAiLearningPath.steps
      .filter((step) => {
        if (step.href.startsWith('/renforcement')) return false;
        if (renfoCourseIds.has(step.targetId)) return false;
        if (step.targetSlug && renfoCourseSlugs.has(step.targetSlug)) return false;
        if (reinforcementLessonIds.has(step.targetId)) return false;
        if (renfoQuizIds.has(step.targetId)) return false;
        for (const slug of renfoCourseSlugs) {
          if (step.href === `/cours/${slug}` || step.href.startsWith(`/cours/${slug}/`)) {
            return false;
          }
        }
        return true;
      })
      .map((step, idx) => ({ ...step, order: idx + 1 }));
    return {
      ...rawAiLearningPath,
      steps: filteredSteps,
    };
  })();
  const aiQuizDrafts = isStaff
    ? (store.aiQuizDrafts ?? []).filter((d) => validCourseIds.has(d.courseId))
    : [];

  const adminPasscodeConfigured = Boolean(process.env.ADMIN_ACCESS_PASSCODE?.trim());
  const adminSetupRequired = !adminPasscodeConfigured && !store.adminAccessHash;

  return {
    user,
    totalXp,
    courseXpByCourseId,
    entitlements: userEntitlements,
    trainingSubStatus,
    renfoSubStatus,
    plans: allowUnchk
      ? store.plans
      : store.plans.filter((p) => !isReinforcementPlan(p)),
    categories: store.categories,
    courses: (isStaff
      ? store.courses
      : store.courses.filter((c) => c.status !== 'Brouillon' && c.status !== 'Archivé')
    ).map(sanitizeCourse),
    renforcementCourses: scopedRenforcementCourses.map(sanitizeCourse),
    filieres: allowUnchk ? (store.filieres ?? []) : [],
    ueDirectory: allowUnchk ? store.ueDirectory : [],
    quizzes: sanitizedQuizzes,
    quizAttempts: scopedQuizAttempts,
    completedLessonIds: uid ? (store.completedLessonIds[uid] ?? []) : [],
    completedExerciseIds: uid ? (store.completedExerciseIds[uid] ?? []) : [],
    favoriteCourseIds: uid ? (store.favoriteCourseIds[uid] ?? []) : [],
    knownQuestionIds: allowUnchk && uid ? (store.knownQuestionIds[uid] ?? []) : [],
    reviewQuestionIds: allowUnchk && uid ? (store.reviewQuestionIds[uid] ?? []) : [],
    prepaChecklistIds: allowUnchk && uid ? (store.prepaChecklistIds?.[uid] ?? []) : [],
    payments: scopedPayments,
    reviews: store.reviews.filter(
      (r) => r.status === 'Publié' && (allowUnchk || validCourseIds.has(r.courseId))
    ),
    allReviews: isAdmin ? store.reviews : [],
    lessonQuestions: allowUnchk
      ? store.lessonQuestions
      : store.lessonQuestions.filter((lq) => !reinforcementLessonIds.has(lq.lessonId)),
    blogPosts: store.blogPosts,
    liveSessions: allowUnchk ? store.liveSessions : [],
    probableQuestions: allowUnchk ? store.probableQuestions : [],
    flashcards: allowUnchk ? store.flashcards : [],
    leaderboard,
    auditLogs: isAdmin ? store.auditLogs : [],
    contactMessages: isAdmin ? (store.contactMessages ?? []) : [],
    allUsers: isAdmin ? store.users : [],
    allEntitlements: isAdmin ? store.entitlements : [],
    adminSetupRequired,
    adminPasscodeConfigured,
    // Phase 2 Interactive Lab & Portfolio
    codingExercises: user
      ? (store.codingExercises ?? []).filter((e) => e.isPublished || isAdmin)
      : [],
    codingChallenges: user
      ? (store.codingChallenges ?? []).filter((c) => c.isPublished || isAdmin)
      : [],
    guidedProjects: (store.guidedProjects ?? []).filter((p) => p.isPublished || isAdmin),
    exerciseSubmissions: scopedExerciseSubmissions,
    labDrafts: scopedLabDrafts,
    courseWorkspaces: uid ? (store.courseWorkspaces?.[uid] ?? []) : [],
    projectSubmissions: scopedProjectSubmissions,
    portfolioProfile: defaultPortfolio,
    portfolioAchievements: achievements,
    // Phase 3 AI Ecosystem
    aiQuota,
    aiPreferences,
    aiConversations,
    aiLearningPath,
    aiRecommendations,
    aiStudentAnalysis,
    aiQuizDrafts,
  };
}

const ALLOWLISTED_SUPER_ADMIN_EMAILS = new Set<string>([
  'code.crafters221@gmail.com',
]);

function isAllowlistedSuperAdmin(email: string, emailVerified?: boolean): boolean {
  if (!emailVerified) return false;
  const normalized = email.trim().toLowerCase();
  if (ALLOWLISTED_SUPER_ADMIN_EMAILS.has(normalized)) return true;
  const envList = process.env.SUPER_ADMIN_EMAILS?.trim();
  if (!envList) return false;
  return envList
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean)
    .includes(normalized);
}

export function upsertExternalAuthUser(
  store: ServerStore,
  profile: {
    email: string;
    name?: string | null;
    avatarUrl?: string | null;
    emailVerified?: boolean;
  }
): User {
  const email = profile.email.trim().toLowerCase();
  const avatarUrl = profile.avatarUrl?.trim() || undefined;
  const isVerified = Boolean(profile.emailVerified);
  const shouldBeSuperAdmin = isAllowlistedSuperAdmin(email, isVerified);
  const existing = store.users.find((u) => u.email.toLowerCase() === email);
  if (existing) {
    existing.emailVerified = isVerified;
    if (avatarUrl) existing.avatarUrl = avatarUrl;
    if (shouldBeSuperAdmin) existing.role = 'SuperAdmin';
    return existing;
  }

  const displayName = (profile.name ?? email.split('@')[0] ?? 'Apprenant Learnity').trim();
  const parts = displayName.split(/\s+/).filter(Boolean);
  const initials =
    parts.length >= 2
      ? `${parts[0][0]}${parts[1][0]}`.toUpperCase()
      : displayName.slice(0, 2).toUpperCase();

  const unchkEmail = isUnchkEmail(email);

  const newUser: User = {
    id: `user_${Date.now()}`,
    name: displayName,
    initials,
    avatarColor: '#141413',
    ...(avatarUrl ? { avatarUrl } : {}),
    email,
    emailVerified: isVerified,
    role: shouldBeSuperAdmin ? 'SuperAdmin' : 'learner',
    goal: 'Découvrir la tech',
    level: 'Débutant',
    technologies: [],
    onboardingCompleted: shouldBeSuperAdmin ? true : false,
    academic: {
      isStudent: unchkEmail,
      university: unchkEmail
        ? 'UNCHK — Université numérique Cheikh Hamidou Kane'
        : '',
      filiere: unchkEmail
        ? "Informatique, Développement d'Applications (IDA)"
        : '',
      level: 'L1',
      semester: 'S1',
    },
    streakDays: 1,
    notifications: {
      emailReminders: true,
      liveSessionAlerts: true,
      weeklyTip: false,
      questionReplies: true,
    },
  };

  store.users.push(newUser);
  store.completedLessonIds[newUser.id] = [];
  store.completedExerciseIds[newUser.id] = [];
  store.favoriteCourseIds[newUser.id] = [];
  store.knownQuestionIds[newUser.id] = [];
  store.reviewQuestionIds[newUser.id] = [];
  store.prepaChecklistIds[newUser.id] = [];

  return newUser;
}
