'use client';

/**
 * ConvexAppProvider
 *
 * Wraps AppProvider and synchronises all Convex query results into it.
 * Pages keep calling useAppState() without any changes — they just receive
 * live Convex data instead of the legacy /tmp JSON snapshot.
 *
 * Architecture:
 *   <ConvexAppProvider>          ← sets up AppProvider context
 *     <ConvexAppSync />          ← subscribes to Convex queries, calls setStateDirect
 *     {children}
 *   </ConvexAppProvider>
 *
 * Fallback: when NEXT_PUBLIC_CONVEX_URL is not set ConvexClientProvider renders
 * children directly, AppProvider is used as-is (demo /tmp mode).
 */

import React, { useEffect, useMemo, useRef } from 'react';
import { useConvexAuth, useMutation, useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { authClient } from '@/lib/auth-client';
import { AppProvider, useAppState } from '@/components/providers/AppProvider';
import type { AppState } from '@/components/providers/AppProvider';
import { LEARNITY_PLANS } from '@/lib/core/plans';
import { getSubscriptionStatus } from '@/lib/core/subscription';
import type { Plan, PlanId } from '@/lib/core/types';
import { registerConvexWorkspaceSaver } from '@/lib/client/convex-workspace-bridge';

// ---------------------------------------------------------------------------
// Inner sync component — lives inside AppProvider so it can merge Convex data
// ---------------------------------------------------------------------------

function ConvexAppSync() {
  const { baseVersion, refreshState, updateState } = useAppState();
  const { isAuthenticated, isLoading: authLoading } = useConvexAuth();
  const { data: baSession, isPending: baPending } = authClient.useSession();
  const ensureProfile = useMutation(api.users.ensureProfile);
  const saveMyWorkspaceMutation = useMutation(api.courseWorkspaces.saveMyWorkspace);
  const ensuredForSessionRef = useRef(false);
  const lastSyncedUserIdRef = useRef<string | null>(null);

  // ── Core user ──────────────────────────────────────────────────────────────
  const canQueryAuth = !authLoading && !baPending && isAuthenticated && Boolean(baSession);
  const me = useQuery(api.users.me, canQueryAuth ? {} : 'skip');
  const resolvedMe = canQueryAuth ? me : null;

  // Automatically create the Convex `users` profile after Google OAuth or sign-up
  useEffect(() => {
    if (!canQueryAuth) {
      ensuredForSessionRef.current = false;
      return;
    }
    if (me === null && !ensuredForSessionRef.current) {
      ensuredForSessionRef.current = true;
      let pendingArgs: Record<string, unknown> = {};
      if (typeof window !== 'undefined') {
        try {
          const raw = window.sessionStorage.getItem('learnity_pending_profile');
          if (raw) {
            pendingArgs = JSON.parse(raw) as Record<string, unknown>;
            window.sessionStorage.removeItem('learnity_pending_profile');
          }
        } catch {
          // ignore storage errors
        }
      }
      void ensureProfile(pendingArgs as never)
        .then((userId) => {
          if (!userId) {
            ensuredForSessionRef.current = false;
            return;
          }
          return refreshState();
        })
        .catch(() => {
          ensuredForSessionRef.current = false;
        });
    }
  }, [canQueryAuth, me, ensureProfile, refreshState]);

  // Re-sync /api/state whenever the Convex authenticated user changes
  useEffect(() => {
    if (canQueryAuth && me === undefined) return;
    const currentId = resolvedMe ? String(resolvedMe._id) : null;
    if (currentId !== lastSyncedUserIdRef.current) {
      lastSyncedUserIdRef.current = currentId;
      void refreshState();
    }
  }, [canQueryAuth, me, resolvedMe, refreshState]);

  // Only subscribe to authenticated queries when both Better Auth & Convex auth
  // are actively authenticated and `me` has resolved — avoids UNAUTHENTICATED
  // bursts during sign-out, token refresh, or Convex dev reconnects.
  const canQueryUser = canQueryAuth && resolvedMe !== undefined && resolvedMe !== null;

  // ── Subscriptions ──────────────────────────────────────────────────────────
  const subSummary = useQuery(
    api.subscriptions.mySummary,
    canQueryUser ? {} : 'skip'
  );

  // ── Quiz attempts ──────────────────────────────────────────────────────────
  const quizAttempts = useQuery(
    api.quizAttempts.myAttempts,
    canQueryUser ? {} : 'skip'
  );

  // ── Leaderboard ────────────────────────────────────────────────────────────
  const leaderboard = useQuery(api.gamification.getLeaderboard, { period: 'weekly' });

  // ── My XP Summary & Learning State (live Convex sync) ─────────────────────
  const myXpSummary = useQuery(
    api.gamification.getMyXpSummary,
    canQueryUser ? {} : 'skip'
  );
  const myLearningState = useQuery(
    api.learning.getMyLearningState,
    canQueryUser ? {} : 'skip'
  );

  // ── Achievements ───────────────────────────────────────────────────────────
  const myBadges = useQuery(
    api.gamification.listMyBadges,
    canQueryUser ? {} : 'skip'
  );

  // ── AI ─────────────────────────────────────────────────────────────────────
  const aiStudentAnalysis = useQuery(
    api.aiStudentAnalysis.getMyAnalysis,
    canQueryUser ? {} : 'skip'
  );
  const aiRecommendations = useQuery(
    api.aiRecommendations.getMyRecommendations,
    canQueryUser ? {} : 'skip'
  );
  const aiLearningPath = useQuery(
    api.aiLearningPaths.getMyLearningPath,
    canQueryUser ? {} : 'skip'
  );

  // ── Admin users directory (when signed in as Admin / SuperAdmin) ──────────
  const isConvexAdmin =
    canQueryUser &&
    (resolvedMe.roleName === 'Admin' || resolvedMe.roleName === 'SuperAdmin');
  const adminUsers = useQuery(
    api.users.listForAdmin,
    isConvexAdmin ? {} : 'skip'
  );

  // ── Payments, reviews, notifications & certificates ───────────────────────
  const myPayments = useQuery(
    api.payments.myPayments,
    canQueryUser && !isConvexAdmin ? {} : 'skip'
  );
  const adminPayments = useQuery(
    api.payments.listAllForAdmin,
    isConvexAdmin ? {} : 'skip'
  );
  const adminReviews = useQuery(
    api.reviews.listAllForAdmin,
    isConvexAdmin ? {} : 'skip'
  );
  const convexRoles = useQuery(api.roles.list, isConvexAdmin ? {} : 'skip');
  const convexNotifications = useQuery(
    api.notifications.myNotifications,
    canQueryUser ? { limit: 20 } : 'skip'
  );
  const convexCertificates = useQuery(
    api.certificates.listMyCertificates,
    canQueryUser ? {} : 'skip'
  );

  // ── Lab / coding ───────────────────────────────────────────────────────────
  const publishedExercises = useQuery(
    api.codingExercises.listPublishedExercises,
    canQueryUser ? {} : 'skip'
  );
  const adminExercises = useQuery(
    api.codingExercises.listAllForAdmin,
    isConvexAdmin ? {} : 'skip'
  );
  const codingExercises = isConvexAdmin && adminExercises ? adminExercises : publishedExercises;

  const publishedChallenges = useQuery(
    api.codingChallenges.listPublishedChallenges,
    canQueryUser ? {} : 'skip'
  );
  const adminChallenges = useQuery(
    api.codingChallenges.listAllForAdmin,
    isConvexAdmin ? {} : 'skip'
  );
  const codingChallenges = isConvexAdmin && adminChallenges ? adminChallenges : publishedChallenges;

  const publishedProjects = useQuery(api.projects.listPublishedProjects, {});
  const adminProjects = useQuery(
    api.projects.listAllForAdmin,
    isConvexAdmin ? {} : 'skip'
  );
  const projects = isConvexAdmin && adminProjects ? adminProjects : publishedProjects;
  const myExerciseSubmissions = useQuery(
    api.exerciseSubmissions.listMySubmissions,
    canQueryUser ? {} : 'skip'
  );
  const myProjectSubmissions = useQuery(
    api.projects.listMyProjectSubmissions,
    canQueryUser ? {} : 'skip'
  );
  const myPortfolio = useQuery(
    api.studentPortfolios.getMyPortfolio,
    canQueryUser ? {} : 'skip'
  );

  // ── Map Convex user (or Better Auth session fallback) → legacy User shape ─
  const legacyUser = useMemo(() => {
    if (me) {
      const roleMap: Record<string, string> = {
        Student: 'learner',
        Instructor: 'Instructor',
        Admin: 'admin',
        SuperAdmin: 'SuperAdmin',
      };
      return {
        id: String(me._id),
        name: me.name,
        initials: me.initials,
        avatarColor: me.avatarColor,
        avatarUrl: me.avatarUrl ?? (typeof baSession?.user?.image === 'string' ? baSession.user.image : undefined),
        email: me.email,
        emailVerified: me.emailVerified,
        role: (roleMap[me.roleName] ?? 'learner') as 'learner' | 'admin' | 'Instructor' | 'Admin' | 'SuperAdmin',
        goal: me.goal,
        level: me.level,
        technologies: me.technologies,
        academic: me.academic,
        streakDays: me.streakDays,
        notifications: me.notifications,
      };
    }

    if (baSession?.user?.email) {
      const displayName = (baSession.user.name || baSession.user.email.split('@')[0] || 'Apprenant').trim();
      const parts = displayName.split(/\s+/).filter(Boolean);
      const initials =
        parts.length >= 2
          ? `${parts[0][0]}${parts[1][0]}`.toUpperCase()
          : displayName.slice(0, 2).toUpperCase();
      return {
        id: baSession.user.id,
        name: displayName,
        initials,
        avatarColor: '#141413',
        avatarUrl: typeof baSession.user.image === 'string' ? baSession.user.image : undefined,
        email: baSession.user.email,
        emailVerified: Boolean(baSession.user.emailVerified),
        role: 'learner' as const,
        goal: 'Découvrir la tech',
        level: 'Débutant' as const,
        technologies: ['HTML/CSS', 'JavaScript'],
        academic: {
          isStudent: true,
          university: 'UNCHK — Université numérique Cheikh Hamidou Kane',
          filiere: "Informatique, Développement d'Applications (IDA)",
          level: 'L3' as const,
          semester: 'S5' as const,
        },
        streakDays: 1,
        notifications: {
          emailReminders: true,
          liveSessionAlerts: true,
          weeklyTip: false,
          questionReplies: true,
        },
      };
    }

    return null;
  }, [me, baSession]);

  // ── Map Convex quiz attempts → legacy shape ────────────────────────────────
  // Legacy QuizAttempt has: id, userId?, quizId, quizTitle, courseTitle, scorePercent, passed, xpEarned, date
  const legacyQuizAttempts = useMemo(() => {
    if (!quizAttempts) return [];
    return quizAttempts.map((a) => ({
      id: String(a._id),
      userId: String(a.userId),
      quizId: String(a.quizId),
      quizTitle: a.quizTitle,
      courseTitle: a.courseTitle,
      scorePercent: a.scorePercent,
      passed: a.passed,
      xpEarned: a.xpEarned,
      date: new Date(a.submittedAt).toISOString(),
    }));
  }, [quizAttempts]);

  // ── Map Convex leaderboard → legacy LeaderboardEntry shape ─────────────────
  const legacyLeaderboard = useMemo(() => {
    if (!leaderboard) return null;
    const myId = me ? String(me._id) : null;
    return leaderboard.map((row) => ({
      userId: row.userId,
      userName: row.userName,
      name: row.userName,
      initials: row.initials,
      avatarColor: row.avatarColor,
      xp: row.xp,
      rank: row.rank,
      streakDays: row.streakDays,
      completedCoursesCount: row.completedCoursesCount,
      badgeCount: row.badgeCount,
      isCurrentUser: myId !== null && row.userId === myId,
    }));
  }, [leaderboard, me]);

  // ── Entitlements ───────────────────────────────────────────────────────────
  const legacyEntitlements = useMemo<AppState['entitlements'] | null>(() => {
    if (subSummary === undefined || subSummary === null || !me) return null;
    const userId = String(me._id);
    if (subSummary.activeSubscriptions && subSummary.activeSubscriptions.length > 0) {
      return subSummary.activeSubscriptions.map((sub) => ({
        id: sub.id,
        userId,
        scope: sub.scope,
        ...(sub.courseId ? { courseId: sub.courseId } : {}),
        ...(sub.planId ? { planId: sub.planId as PlanId } : {}),
        startsAt: new Date(sub.startsAt).toISOString(),
        endsAt: sub.endsAt !== null ? new Date(sub.endsAt).toISOString() : null,
        source: sub.source,
        active: sub.status === 'active' || sub.status === 'grace',
      }));
    }
    const now = new Date().toISOString();
    const result: AppState['entitlements'] = [];
    if (subSummary.hasAllCourses) {
      result.push({ id: 'sub_all', userId, scope: 'all_courses', active: true, startsAt: now, endsAt: null, source: 'payment' });
    }
    if (subSummary.hasReinforcement) {
      result.push({ id: 'sub_renfo', userId, scope: 'reinforcement', active: true, startsAt: now, endsAt: null, source: 'payment' });
    }
    for (const courseId of subSummary.ownedCourseIds) {
      result.push({
        id: `sub_course_${String(courseId)}`,
        userId,
        scope: 'course',
        courseId: String(courseId),
        active: true,
        startsAt: now,
        endsAt: null,
        source: 'payment',
      });
    }
    return result;
  }, [subSummary, me]);

  // ── Subscription status bridge ─────────────────────────────────────────────
  const trainingSubStatus = useMemo(() => {
    const trainingEnt =
      legacyEntitlements?.find((e) => e.scope === 'all_courses' && e.active) ?? null;
    if (trainingEnt) return getSubscriptionStatus(trainingEnt);
    return {
      status: (subSummary?.inGraceBanner
        ? 'grace'
        : subSummary?.hasAllCourses
          ? 'active'
          : 'free') as 'active' | 'grace' | 'expired' | 'free',
      daysRemaining: subSummary?.daysRemaining ?? 0,
      graceDaysRemaining: subSummary?.graceDaysRemaining ?? 0,
      needsReminderJ3: subSummary?.needsReminderJ3 ?? false,
      inGraceBanner: subSummary?.inGraceBanner ?? false,
    };
  }, [legacyEntitlements, subSummary]);

  const renfoSubStatus = useMemo(() => {
    const renfoEnt =
      legacyEntitlements?.find((e) => e.scope === 'reinforcement' && e.active) ?? null;
    if (renfoEnt) return getSubscriptionStatus(renfoEnt);
    return {
      status: (subSummary?.hasReinforcement ? 'active' : 'free') as
        | 'active'
        | 'grace'
        | 'expired'
        | 'free',
      daysRemaining: 0,
      graceDaysRemaining: 0,
      needsReminderJ3: false,
      inGraceBanner: false,
    };
  }, [legacyEntitlements, subSummary]);

  // ── AI Student Analysis bridge ─────────────────────────────────────────────
  const legacyAiStudentAnalysis = useMemo(() => {
    if (!aiStudentAnalysis) return null;
    return {
      masteredSkills: aiStudentAnalysis.masteredSkills,
      recurringDifficulties: aiStudentAnalysis.recurringDifficulties,
      uncomprehendedLessons: aiStudentAnalysis.uncomprehendedLessons,
      dropoutRiskLevel: aiStudentAnalysis.dropoutRiskLevel,
      dropoutRiskScore: aiStudentAnalysis.dropoutRiskScore,
      dropoutSignals: aiStudentAnalysis.dropoutSignals,
      nextRecommendedSteps: aiStudentAnalysis.nextRecommendedSteps,
      metrics: aiStudentAnalysis.metrics,
      pedagogicalSummary: aiStudentAnalysis.pedagogicalSummary,
      computedAt: new Date(aiStudentAnalysis.computedAt).toISOString(),
    };
  }, [aiStudentAnalysis]);

  // ── AI Recommendations ─────────────────────────────────────────────────────
  const legacyAiRecommendations = useMemo(
    () => aiRecommendations ?? [],
    [aiRecommendations]
  );

  // ── Roles, Notifications & Certificates bridges ────────────────────────────
  const legacyRoles = useMemo(() => {
    if (!convexRoles) return null;
    return convexRoles.map((r) => ({
      id: '_id' in r && r._id ? String(r._id) : undefined,
      name: r.name,
      label: r.label,
      description: r.description,
      permissions: r.permissions,
      rank: r.rank,
      isSystem: r.isSystem,
      updatedAt: r.updatedAt,
    }));
  }, [convexRoles]);

  const legacyNotifications = useMemo(() => {
    if (!convexNotifications) return null;
    return convexNotifications.map((n) => ({
      id: String(n._id),
      userId: String(n.userId),
      type: n.type,
      title: n.title,
      message: n.message,
      linkUrl: n.linkUrl,
      read: n.read,
      createdAt: new Date(n.createdAt).toISOString(),
      readAt: n.readAt ? new Date(n.readAt).toISOString() : undefined,
    }));
  }, [convexNotifications]);

  const legacyCertificates = useMemo(() => {
    if (!convexCertificates) return null;
    return convexCertificates.map((c) => ({
      id: String(c._id),
      certificateNumber: c.certificateNumber,
      userId: String(c.userId),
      userName: c.userName,
      courseId: String(c.courseId),
      courseTitle: c.courseTitle,
      issuedAt: new Date(c.issuedAt).toISOString(),
      finalScorePercent: c.finalScorePercent,
      level: c.level,
      verificationHash: c.verificationHash,
    }));
  }, [convexCertificates]);

  // ── Portfolio achievements from badges ────────────────────────────────────
  const portfolioAchievements = useMemo(() => {
    if (!myBadges) return [];
    return myBadges.map((b) => ({
      id: String(b._id),
      title: b.badgeSlug,
      description: '',
      earnedAt: new Date(b.earnedAt).toISOString(),
      category: 'course' as const,
    }));
  }, [myBadges]);

  // Expose live Convex workspace save mutation to useCourseWorkspace
  useEffect(() => {
    if (!canQueryAuth || !resolvedMe) {
      registerConvexWorkspaceSaver(null);
      return;
    }

    registerConvexWorkspaceSaver(async ({ workspace, expectedVersion, forceOverwrite }) => {
      const res = await saveMyWorkspaceMutation({
        courseId: workspace.courseId,
        courseSlug: workspace.courseSlug,
        projectFolder: workspace.projectFolder,
        files: workspace.files,
        activeFilePath: workspace.activeFilePath,
        previewEntryPath: workspace.previewEntryPath,
        useTailwind: workspace.useTailwind,
        lastLessonId: workspace.lastLessonId,
        previousSnapshot: workspace.previousSnapshot ?? null,
        expectedVersion,
        forceOverwrite,
      });

      return {
        id: String(res.id),
        version: res.version,
        updatedAt: res.updatedAt,
        conflict: res.conflict,
        serverWorkspace: res.serverWorkspace
          ? {
              courseId: res.serverWorkspace.courseId,
              courseSlug: res.serverWorkspace.courseSlug,
              projectFolder: res.serverWorkspace.projectFolder,
              files: res.serverWorkspace.files,
              activeFilePath: res.serverWorkspace.activeFilePath,
              previewEntryPath: res.serverWorkspace.previewEntryPath,
              useTailwind: res.serverWorkspace.useTailwind,
              lastLessonId: res.serverWorkspace.lastLessonId,
              previousSnapshot: res.serverWorkspace.previousSnapshot ?? null,
              version: res.serverWorkspace.version ?? 0,
              updatedAt: new Date(res.serverWorkspace.updatedAt).toISOString(),
            }
          : undefined,
      };
    });

    return () => {
      registerConvexWorkspaceSaver(null);
    };
  }, [canQueryAuth, resolvedMe, saveMyWorkspaceMutation]);

  // ── Merge live Convex queries onto AppProvider state without wiping catalog ─
  useEffect(() => {
    if (authLoading || baPending) return;
    const loggedIn = isAuthenticated || Boolean(baSession?.user);
    updateState((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        user: loggedIn ? (legacyUser ?? prev.user) : null,
        entitlements:
          legacyEntitlements !== null ? legacyEntitlements : prev.entitlements,
        trainingSubStatus:
          legacyEntitlements !== null ? trainingSubStatus : prev.trainingSubStatus,
        renfoSubStatus:
          legacyEntitlements !== null ? renfoSubStatus : prev.renfoSubStatus,
        totalXp:
          myXpSummary !== undefined && myXpSummary !== null
            ? myXpSummary.totalXp
            : prev.totalXp,
        courseXpByCourseId:
          myXpSummary !== undefined && myXpSummary !== null
            ? myXpSummary.courseXpByCourseId
            : prev.courseXpByCourseId,
        completedLessonIds:
          myLearningState !== undefined && myLearningState !== null
            ? myLearningState.completedLessonKeys
            : prev.completedLessonIds,
        completedExerciseIds:
          myLearningState !== undefined && myLearningState !== null
            ? myLearningState.completedExerciseKeys
            : prev.completedExerciseIds,
        knownQuestionIds:
          myLearningState !== undefined && myLearningState !== null
            ? myLearningState.knownQuestionKeys
            : prev.knownQuestionIds,
        reviewQuestionIds:
          myLearningState !== undefined && myLearningState !== null
            ? myLearningState.reviewQuestionKeys
            : prev.reviewQuestionIds,
        prepaChecklistIds:
          myLearningState !== undefined && myLearningState !== null
            ? myLearningState.prepaChecklistKeys
            : prev.prepaChecklistIds,
        lastLessonsByCourse:
          myLearningState !== undefined && myLearningState !== null
            ? (myLearningState.lastLessonsByCourse ?? prev.lastLessonsByCourse ?? {})
            : prev.lastLessonsByCourse,
        quizAttempts:
          legacyQuizAttempts.length > 0
            ? (legacyQuizAttempts as AppState['quizAttempts'])
            : prev.quizAttempts,
        leaderboard:
          legacyLeaderboard !== null
            ? (legacyLeaderboard as AppState['leaderboard'])
            : prev.leaderboard,
        codingExercises:
          codingExercises && codingExercises.length > 0
            ? (codingExercises.map((e) => ({
                ...e,
                id: String(e._id),
              })) as AppState['codingExercises'])
            : prev.codingExercises,
        codingChallenges:
          codingChallenges && codingChallenges.length > 0
            ? (codingChallenges.map((c) => ({
                ...c,
                id: String(c._id),
              })) as AppState['codingChallenges'])
            : prev.codingChallenges,
        guidedProjects:
          projects && projects.length > 0
            ? (projects.map((p) => ({
                ...p,
                id: String(p._id),
              })) as AppState['guidedProjects'])
            : prev.guidedProjects,
        exerciseSubmissions:
          myExerciseSubmissions && myExerciseSubmissions.length > 0
            ? (() => {
                const merged = new Map<
                  string,
                  NonNullable<AppState['exerciseSubmissions']>[number]
                >();
                for (const sub of prev.exerciseSubmissions ?? []) {
                  merged.set(sub.id, sub);
                }
                for (const row of myExerciseSubmissions) {
                  if (row.isDraft) continue;
                  const id = String(row._id);
                  merged.set(id, {
                    id,
                    userId: String(row.userId),
                    targetType: row.targetType,
                    targetId: row.targetId,
                    targetSlug: row.targetSlug,
                    language: row.language,
                    files: row.files,
                    passed: row.passed,
                    passedTests: row.passedTests,
                    totalTests: row.totalTests,
                    durationMs: row.durationMs,
                    testResults: row.testResults,
                    xpAwarded: row.xpAwarded,
                    submittedAt: new Date(row.submittedAt).toISOString(),
                  });
                }
                return Array.from(merged.values()).sort((a, b) =>
                  b.submittedAt.localeCompare(a.submittedAt)
                );
              })()
            : prev.exerciseSubmissions,
        projectSubmissions:
          myProjectSubmissions && myProjectSubmissions.length > 0
            ? (() => {
                const merged = new Map<
                  string,
                  NonNullable<AppState['projectSubmissions']>[number]
                >();
                for (const sub of prev.projectSubmissions ?? []) {
                  merged.set(sub.projectSlug, sub);
                }
                for (const row of myProjectSubmissions) {
                  const existing = merged.get(row.projectSlug);
                  const incomingUpdatedAt = new Date(row.updatedAt).toISOString();
                  merged.set(row.projectSlug, {
                    id: String(row._id),
                    userId: String(row.userId),
                    projectId: String(row.projectId),
                    projectSlug: row.projectSlug,
                    title: row.title,
                    summary: row.summary,
                    skills: row.skills,
                    files: row.files,
                    testsPassed: Math.max(existing?.testsPassed ?? 0, row.testsPassed),
                    totalTests: Math.max(existing?.totalTests ?? 0, row.totalTests),
                    publishedToPortfolio:
                      row.publishedToPortfolio || Boolean(existing?.publishedToPortfolio),
                    xpAwarded: Math.max(existing?.xpAwarded ?? 0, row.xpAwarded),
                    updatedAt:
                      existing && existing.updatedAt > incomingUpdatedAt
                        ? existing.updatedAt
                        : incomingUpdatedAt,
                    publishedAt: row.publishedAt
                      ? new Date(row.publishedAt).toISOString()
                      : existing?.publishedAt,
                  });
                }
                return Array.from(merged.values());
              })()
            : prev.projectSubmissions,
        portfolioProfile: (() => {
          if (!myPortfolio?.profile || !resolvedMe) return prev.portfolioProfile;
          const incomingUpdatedAt = new Date(myPortfolio.profile.updatedAt).toISOString();
          if (
            prev.portfolioProfile &&
            prev.portfolioProfile.updatedAt &&
            prev.portfolioProfile.updatedAt > incomingUpdatedAt
          ) {
            return prev.portfolioProfile;
          }
          return {
            userId: String(resolvedMe._id),
            headline: myPortfolio.profile.headline,
            bio: myPortfolio.profile.bio,
            location: myPortfolio.profile.location,
            githubUrl: myPortfolio.profile.githubUrl,
            linkedinUrl: myPortfolio.profile.linkedinUrl,
            websiteUrl: myPortfolio.profile.websiteUrl,
            availableForWork: myPortfolio.profile.availableForWork,
            customSkills: myPortfolio.profile.customSkills,
            updatedAt: incomingUpdatedAt,
          };
        })(),
        portfolioAchievements:
          portfolioAchievements.length > 0
            ? portfolioAchievements
            : prev.portfolioAchievements,
        aiStudentAnalysis:
          (legacyAiStudentAnalysis as AppState['aiStudentAnalysis']) ??
          prev.aiStudentAnalysis,
        aiRecommendations:
          legacyAiRecommendations.length > 0
            ? (legacyAiRecommendations as AppState['aiRecommendations'])
            : prev.aiRecommendations,
        aiLearningPath:
          (aiLearningPath as AppState['aiLearningPath']) ?? prev.aiLearningPath,
        roles: legacyRoles !== null ? legacyRoles : prev.roles,
        notifications:
          legacyNotifications !== null ? legacyNotifications : prev.notifications,
        certificates:
          legacyCertificates !== null ? legacyCertificates : prev.certificates,
        payments: (() => {
          const source = isConvexAdmin ? adminPayments : myPayments;
          if (!source || source.length === 0) return prev.payments;
          const byRef = new Map<string, AppState['payments'][number]>();
          for (const existing of prev.payments ?? []) {
            byRef.set(existing.reference, existing);
          }
          for (const p of source) {
            const existing = byRef.get(p.reference);
            byRef.set(p.reference, {
              id: existing?.id ?? String(p._id),
              reference: p.reference,
              userId: String(p.userId),
              userName: p.userName,
              planId: p.planId as AppState['payments'][number]['planId'],
              courseId: p.courseId ? String(p.courseId) : undefined,
              label: p.label,
              method: p.provider as AppState['payments'][number]['method'],
              amountFcfa: p.amountFcfa,
              status: p.status as AppState['payments'][number]['status'],
              date: new Date(p.createdAt).toLocaleDateString('fr-FR', {
                day: '2-digit',
                month: 'long',
                year: 'numeric',
              }),
              phoneOrLast4: p.phoneOrLast4,
              validatedBy: p.validatedBy ? String(p.validatedBy) : undefined,
              validatedAt: p.validatedAt ? new Date(p.validatedAt).toISOString() : undefined,
            });
          }
          return Array.from(byRef.values());
        })(),
        reviews: (() => {
          if (!isConvexAdmin || !adminReviews || adminReviews.length === 0) {
            return prev.reviews;
          }
          const byId = new Map<string, AppState['reviews'][number]>();
          for (const existing of prev.reviews ?? []) {
            byId.set(existing.id, existing);
          }
          for (const r of adminReviews) {
            byId.set(String(r._id), {
              id: String(r._id),
              courseId: String(r.courseId),
              author: r.authorName,
              rating: r.rating,
              comment: r.comment,
              date: new Date(r.createdAt).toLocaleDateString('fr-FR'),
              status: r.status,
            });
          }
          return Array.from(byId.values());
        })(),
        allUsers:
          isConvexAdmin
            ? (adminUsers ?? []).map((u) => ({
                id: String(u._id),
                name: u.name,
                initials: u.initials,
                avatarColor: u.avatarColor || '#141413',
                avatarUrl: u.avatarUrl ?? undefined,
                email: u.email,
                emailVerified: u.emailVerified,
                role: (
                  u.roleName === 'SuperAdmin'
                    ? 'SuperAdmin'
                    : u.roleName === 'Admin'
                      ? 'admin'
                      : u.roleName === 'Instructor'
                        ? 'Instructor'
                        : 'learner'
                ) as AppState['allUsers'][number]['role'],
                goal: u.goal,
                level: u.level,
                technologies: [],
                academic: u.academic,
                streakDays: u.streakDays,
                notifications: {
                  emailReminders: true,
                  liveSessionAlerts: true,
                  weeklyTip: false,
                  questionReplies: true,
                },
              }))
            : [],
      };
    });
  }, [
    authLoading,
    baPending,
    baSession,
    isAuthenticated,
    isConvexAdmin,
    adminUsers,
    myPayments,
    adminPayments,
    adminReviews,
    updateState,
    legacyUser,
    legacyEntitlements,
    trainingSubStatus,
    renfoSubStatus,
    subSummary,
    legacyQuizAttempts,
    legacyLeaderboard,
    myXpSummary,
    myLearningState,
    codingExercises,
    codingChallenges,
    projects,
    myExerciseSubmissions,
    myProjectSubmissions,
    myPortfolio,
    resolvedMe,
    portfolioAchievements,
    legacyAiStudentAnalysis,
    legacyAiRecommendations,
    aiLearningPath,
    legacyRoles,
    legacyNotifications,
    legacyCertificates,
    baseVersion,
  ]);

  return null;
}

// ---------------------------------------------------------------------------
// Isolated live plans sync — wrapped in an error boundary so a backend/deploy
// mismatch on `plans:listAll` can never crash the entire app (falls back to
// server-hydrated `/api/state` plans).
// ---------------------------------------------------------------------------

class PlansSyncErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(err: unknown) {
    console.warn('[ConvexPlansSync] Repli sur /api/state pour les tarifs:', err);
  }

  render() {
    if (this.state.hasError) return null;
    return this.props.children;
  }
}

function ConvexPlansSync() {
  const { baseVersion, updateState } = useAppState();
  const convexPlans = useQuery(api.plans.listAll, {});

  const livePlans = useMemo<Plan[] | null>(() => {
    if (!convexPlans || convexPlans.length === 0) return null;
    const byId = new Map<string, Plan>();
    for (const base of LEARNITY_PLANS) {
      byId.set(base.id, {
        ...base,
        features: [...base.features],
        scopes: [...base.scopes],
      });
    }
    for (const row of convexPlans) {
      byId.set(row.planId, {
        id: row.planId as PlanId,
        name: row.name,
        priceFcfa: row.priceFcfa,
        ...(row.originalPriceFcfa !== undefined
          ? { originalPriceFcfa: row.originalPriceFcfa }
          : {}),
        ...(row.discountBadge !== undefined ? { discountBadge: row.discountBadge } : {}),
        durationDays: row.durationDays,
        periodLabel: row.periodLabel,
        ...(row.monthlyEquivalent !== undefined
          ? { monthlyEquivalent: row.monthlyEquivalent }
          : {}),
        description: row.description,
        features: [...row.features],
        scopes: [...row.scopes],
        displayOn: row.displayOn,
        ...(row.highlighted !== undefined ? { highlighted: row.highlighted } : {}),
      });
    }
    return Array.from(byId.values());
  }, [convexPlans]);

  useEffect(() => {
    if (!livePlans) return;
    updateState((prev) => (prev ? { ...prev, plans: livePlans } : prev));
  }, [livePlans, baseVersion, updateState]);

  return null;
}

// ---------------------------------------------------------------------------
// Public provider — wraps AppProvider and injects Convex data into it
// ---------------------------------------------------------------------------

export function ConvexAppProvider({ children }: { children: React.ReactNode }) {
  return (
    <AppProvider>
      <ConvexAppSync />
      <PlansSyncErrorBoundary>
        <ConvexPlansSync />
      </PlansSyncErrorBoundary>
      {children}
    </AppProvider>
  );
}
