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
import { usePathname } from 'next/navigation';
import { useConvexAuth, useMutation, useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { authClient } from '@/lib/auth-client';
import { AppProvider, useAppState } from '@/components/providers/AppProvider';
import type { AppState } from '@/components/providers/AppProvider';
import { LEARNITY_PLANS } from '@/lib/core/plans';
import { getSubscriptionStatus } from '@/lib/core/subscription';
import type { Plan, PlanId } from '@/lib/core/types';
import {
  canAccessUnchk,
  isReinforcementPlan,
  isUnchkEmail,
} from '@/lib/core/unchk-access';
import { registerConvexWorkspaceSaver } from '@/lib/client/convex-workspace-bridge';

const FREE_SUB_STATUS: AppState['trainingSubStatus'] = {
  status: 'free',
  daysRemaining: 0,
  graceDaysRemaining: 0,
  needsReminderJ3: false,
  inGraceBanner: false,
};

function matchesRoutePrefix(pathname: string, prefixes: readonly string[]): boolean {
  return prefixes.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

const ADMIN_ROUTES = ['/admin'] as const;
const LAB_ROUTES = [
  '/pratique',
  '/projets',
  '/portfolio',
  '/cours',
  '/tableau-de-bord',
  '/profil',
  '/parcours-ia',
  '/mes-cours',
  '/admin',
] as const;
const AI_ROUTES = [
  '/parcours-ia',
  '/tableau-de-bord',
  '/profil',
  '/tuteur-ia',
  '/onboarding',
  '/admin',
] as const;
const PAYMENT_ROUTES = [
  '/abonnement',
  '/paiement',
  '/profil',
  '/tableau-de-bord',
  '/premium',
  '/admin',
] as const;
const PROFILE_CERT_ROUTES = [
  '/profil',
  '/portfolio',
  '/certificats',
  '/tableau-de-bord',
  '/classement',
  '/admin',
] as const;
const QUIZ_PROGRESS_ROUTES = [
  '/cours',
  '/mes-cours',
  '/mes-quiz',
  '/quiz',
  '/renforcement',
  '/tableau-de-bord',
  '/profil',
  '/parcours-ia',
  '/certificats',
  '/pratique',
  '/projets',
  '/admin',
] as const;

// ---------------------------------------------------------------------------
// Inner sync component — lives inside AppProvider so it can merge Convex data
// ---------------------------------------------------------------------------

function ConvexAppSync() {
  const pathname = usePathname() || '/';
  const { baseVersion, refreshState, updateState } = useAppState();
  const { isAuthenticated, isLoading: authLoading } = useConvexAuth();
  const { data: baSession, isPending: baPending } = authClient.useSession();
  const ensureProfile = useMutation(api.users.ensureProfile);
  const saveMyWorkspaceMutation = useMutation(api.courseWorkspaces.saveMyWorkspace);
  const ensuredForSessionRef = useRef(false);
  const syncedEmailVerifiedKeyRef = useRef<string | null>(null);
  const lastSyncedUserIdRef = useRef<string | null | undefined>(undefined);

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

  // Keep Convex `users.emailVerified` persisted when Better Auth updates
  // verification status (e.g., after clicking a Brevo verification link).
  useEffect(() => {
    if (!canQueryAuth || !me || !baSession?.user) {
      syncedEmailVerifiedKeyRef.current = null;
      return;
    }
    const baVerified = Boolean(baSession.user.emailVerified);
    const liveVerified = Boolean(me.emailVerified);
    const storedVerified =
      'storedEmailVerified' in me
        ? Boolean(me.storedEmailVerified)
        : liveVerified;
    if (baVerified === storedVerified && liveVerified === storedVerified) {
      syncedEmailVerifiedKeyRef.current = null;
      return;
    }
    const syncKey = `${String(me._id)}:${baVerified}:${liveVerified}:${storedVerified}`;
    if (syncedEmailVerifiedKeyRef.current === syncKey) return;
    syncedEmailVerifiedKeyRef.current = syncKey;
    void ensureProfile({})
      .then((userId) => {
        if (!userId) {
          syncedEmailVerifiedKeyRef.current = null;
          return;
        }
        return refreshState({ force: true });
      })
      .catch(() => {
        syncedEmailVerifiedKeyRef.current = null;
      });
  }, [canQueryAuth, me, baSession, ensureProfile, refreshState]);

  // Re-sync /api/state only on post-mount auth transitions (login / logout / switch / verification flip).
  // Initial mount hydration is already performed once by AppProvider with the browser's
  // current session cookies, avoiding a duplicate GET /api/state burst on every page load.
  useEffect(() => {
    if (authLoading || baPending) return;
    if (canQueryAuth && me === undefined) return;
    const currentKey = resolvedMe
      ? `${String(resolvedMe._id)}:${Boolean(resolvedMe.emailVerified)}`
      : null;
    if (lastSyncedUserIdRef.current === undefined) {
      lastSyncedUserIdRef.current = currentKey;
      return;
    }
    if (currentKey !== lastSyncedUserIdRef.current) {
      lastSyncedUserIdRef.current = currentKey;
      void refreshState({ force: true });
    }
  }, [authLoading, baPending, canQueryAuth, me, resolvedMe, refreshState]);

  // Only subscribe to authenticated queries when both Better Auth & Convex auth
  // are actively authenticated and `me` has resolved — avoids UNAUTHENTICATED
  // bursts during sign-out, token refresh, or Convex dev reconnects.
  const canQueryUser = canQueryAuth && resolvedMe !== undefined && resolvedMe !== null;

  // Route-scoped subscription gates: keep public/marketing pages (/, /blog, /contact,
  // /a-propos, /formations) free of heavy admin, lab, and AI Convex subscriptions.
  const isAdminRoute = matchesRoutePrefix(pathname, ADMIN_ROUTES);
  const isLabRoute = matchesRoutePrefix(pathname, LAB_ROUTES);
  const isAiRoute = matchesRoutePrefix(pathname, AI_ROUTES);
  const isPaymentRoute = matchesRoutePrefix(pathname, PAYMENT_ROUTES);
  const isProfileOrCertRoute = matchesRoutePrefix(pathname, PROFILE_CERT_ROUTES);
  const isQuizOrProgressRoute = matchesRoutePrefix(pathname, QUIZ_PROGRESS_ROUTES);

  // ── Subscriptions ──────────────────────────────────────────────────────────
  const subSummary = useQuery(
    api.subscriptions.mySummary,
    canQueryUser ? {} : 'skip'
  );

  // ── Quiz attempts ──────────────────────────────────────────────────────────
  const quizAttempts = useQuery(
    api.quizAttempts.myAttempts,
    canQueryUser && isQuizOrProgressRoute ? {} : 'skip'
  );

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
    canQueryUser && isProfileOrCertRoute ? {} : 'skip'
  );

  // ── AI ─────────────────────────────────────────────────────────────────────
  const aiStudentAnalysis = useQuery(
    api.aiStudentAnalysis.getMyAnalysis,
    canQueryUser && isAiRoute ? {} : 'skip'
  );
  const aiRecommendations = useQuery(
    api.aiRecommendations.getMyRecommendations,
    canQueryUser && isAiRoute ? {} : 'skip'
  );
  const aiLearningPath = useQuery(
    api.aiLearningPaths.getMyLearningPath,
    canQueryUser && isAiRoute ? {} : 'skip'
  );

  // ── Admin users directory (only on /admin* when signed in as Admin / SuperAdmin) ─
  const isConvexAdmin =
    canQueryUser &&
    (resolvedMe.roleName === 'Admin' || resolvedMe.roleName === 'SuperAdmin');
  const canQueryAdmin = isConvexAdmin && isAdminRoute;

  const adminUsers = useQuery(
    api.users.listForAdmin,
    canQueryAdmin ? {} : 'skip'
  );

  // ── Payments, reviews, notifications & certificates ───────────────────────
  const myPayments = useQuery(
    api.payments.myPayments,
    canQueryUser && !canQueryAdmin && isPaymentRoute ? {} : 'skip'
  );
  const adminPayments = useQuery(
    api.payments.listAllForAdmin,
    canQueryAdmin ? {} : 'skip'
  );
  const adminReviews = useQuery(
    api.reviews.listAllForAdmin,
    canQueryAdmin ? {} : 'skip'
  );
  const convexRoles = useQuery(api.roles.list, canQueryAdmin ? {} : 'skip');
  const convexNotifications = useQuery(
    api.notifications.myNotifications,
    canQueryUser ? { limit: 20 } : 'skip'
  );
  const convexCertificates = useQuery(
    api.certificates.listMyCertificates,
    canQueryUser && isProfileOrCertRoute ? {} : 'skip'
  );

  // ── Lab / coding (avoid admin double-subscription when admin query covers the collection) ─
  const publishedExercises = useQuery(
    api.codingExercises.listPublishedExercises,
    canQueryUser && !canQueryAdmin && isLabRoute ? {} : 'skip'
  );
  const adminExercises = useQuery(
    api.codingExercises.listAllForAdmin,
    canQueryAdmin ? {} : 'skip'
  );
  const codingExercises = canQueryAdmin && adminExercises ? adminExercises : publishedExercises;

  const publishedChallenges = useQuery(
    api.codingChallenges.listPublishedChallenges,
    canQueryUser && !canQueryAdmin && isLabRoute ? {} : 'skip'
  );
  const adminChallenges = useQuery(
    api.codingChallenges.listAllForAdmin,
    canQueryAdmin ? {} : 'skip'
  );
  const codingChallenges = canQueryAdmin && adminChallenges ? adminChallenges : publishedChallenges;

  const publishedProjects = useQuery(
    api.projects.listPublishedProjects,
    canQueryUser && !canQueryAdmin && isLabRoute ? {} : 'skip'
  );
  const adminProjects = useQuery(
    api.projects.listAllForAdmin,
    canQueryAdmin ? {} : 'skip'
  );
  const projects = canQueryAdmin && adminProjects ? adminProjects : publishedProjects;
  const myExerciseSubmissions = useQuery(
    api.exerciseSubmissions.listMySubmissions,
    canQueryUser && isLabRoute ? {} : 'skip'
  );
  const myProjectSubmissions = useQuery(
    api.projects.listMyProjectSubmissions,
    canQueryUser && isLabRoute ? {} : 'skip'
  );
  const myPortfolio = useQuery(
    api.studentPortfolios.getMyPortfolio,
    canQueryUser && isProfileOrCertRoute ? {} : 'skip'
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
        onboardingCompleted: me.onboardingCompleted,
      };
    }

    if (baSession?.user?.email) {
      const displayName = (baSession.user.name || baSession.user.email.split('@')[0] || 'Apprenant').trim();
      const parts = displayName.split(/\s+/).filter(Boolean);
      const initials =
        parts.length >= 2
          ? `${parts[0][0]}${parts[1][0]}`.toUpperCase()
          : displayName.slice(0, 2).toUpperCase();
      const unchkEmail = isUnchkEmail(baSession.user.email);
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
        technologies: [] as string[],
        academic: {
          isStudent: unchkEmail,
          university: unchkEmail
            ? 'UNCHK — Université numérique Cheikh Hamidou Kane'
            : '',
          filiere: unchkEmail
            ? "Informatique, Développement d'Applications (IDA)"
            : '',
          level: 'L1' as const,
          semester: 'S1' as const,
        },
        streakDays: 1,
        notifications: {
          emailReminders: true,
          liveSessionAlerts: true,
          weeklyTip: false,
          questionReplies: true,
        },
        onboardingCompleted: undefined,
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

      const nextUser = loggedIn ? (legacyUser ?? prev.user) : null;
      const prevUserId = prev.user?.id ?? null;
      const nextUserId = nextUser?.id ?? null;
      const identityChanged = prevUserId !== nextUserId;
      const allowUnchk = canAccessUnchk(nextUser);
      const canMergeUserData =
        loggedIn && Boolean(resolvedMe) && nextUser?.id === String(resolvedMe?._id);

      const base: AppState =
        identityChanged || !loggedIn
          ? {
              ...prev,
              user: nextUser,
              totalXp: 0,
              courseXpByCourseId: {},
              entitlements: [],
              trainingSubStatus: FREE_SUB_STATUS,
              renfoSubStatus: FREE_SUB_STATUS,
              payments: [],
              quizAttempts: [],
              exerciseSubmissions: [],
              projectSubmissions: [],
              labDrafts: [],
              courseWorkspaces: [],
              completedLessonIds: [],
              completedExerciseIds: [],
              favoriteCourseIds: [],
              lastLessonsByCourse: {},
              knownQuestionIds: [],
              reviewQuestionIds: [],
              prepaChecklistIds: [],
              aiQuota: undefined,
              aiPreferences: null,
              aiLearningPath: null,
              aiStudentAnalysis: null,
              aiRecommendations: [],
              aiConversations: [],
              aiQuizDrafts: [],
              notifications: [],
              certificates: [],
              portfolioProfile: null,
              portfolioAchievements: [],
              allUsers: [],
              allReviews: [],
              allEntitlements: [],
              auditLogs: [],
              contactMessages: [],
              reviews: (prev.reviews ?? []).filter(
                (r) => !r.status || r.status === 'Publié'
              ),
              roles: isConvexAdmin ? prev.roles : [],
            }
          : {
              ...prev,
              user: nextUser,
            };

      const renfoCourseIds =
        !allowUnchk && base.renforcementCourses.length > 0
          ? new Set(base.renforcementCourses.map((c) => c.id))
          : null;

      const unchkPurge: Partial<AppState> = !allowUnchk
        ? {
            renforcementCourses: [],
            ueDirectory: [],
            filieres: [],
            liveSessions: [],
            probableQuestions: [],
            flashcards: [],
            knownQuestionIds: [],
            reviewQuestionIds: [],
            prepaChecklistIds: [],
            plans: (base.plans ?? []).filter((p) => !isReinforcementPlan(p)),
            ...(renfoCourseIds
              ? {
                  quizzes: (base.quizzes ?? []).filter(
                    (q) => !renfoCourseIds.has(q.courseId)
                  ),
                }
              : {}),
          }
        : {};

      return {
        ...base,
        entitlements:
          canMergeUserData && legacyEntitlements !== null
            ? legacyEntitlements
            : base.entitlements,
        trainingSubStatus:
          canMergeUserData && legacyEntitlements !== null
            ? trainingSubStatus
            : base.trainingSubStatus,
        renfoSubStatus:
          canMergeUserData && legacyEntitlements !== null
            ? renfoSubStatus
            : base.renfoSubStatus,
        totalXp:
          canMergeUserData && myXpSummary !== undefined && myXpSummary !== null
            ? myXpSummary.totalXp
            : base.totalXp,
        courseXpByCourseId:
          canMergeUserData && myXpSummary !== undefined && myXpSummary !== null
            ? myXpSummary.courseXpByCourseId
            : base.courseXpByCourseId,
        completedLessonIds:
          canMergeUserData && myLearningState !== undefined && myLearningState !== null
            ? myLearningState.completedLessonKeys
            : base.completedLessonIds,
        completedExerciseIds:
          canMergeUserData && myLearningState !== undefined && myLearningState !== null
            ? myLearningState.completedExerciseKeys
            : base.completedExerciseIds,
        knownQuestionIds:
          canMergeUserData && myLearningState !== undefined && myLearningState !== null
            ? myLearningState.knownQuestionKeys
            : base.knownQuestionIds,
        reviewQuestionIds:
          canMergeUserData && myLearningState !== undefined && myLearningState !== null
            ? myLearningState.reviewQuestionKeys
            : base.reviewQuestionIds,
        prepaChecklistIds:
          canMergeUserData && myLearningState !== undefined && myLearningState !== null
            ? myLearningState.prepaChecklistKeys
            : base.prepaChecklistIds,
        lastLessonsByCourse:
          canMergeUserData && myLearningState !== undefined && myLearningState !== null
            ? (myLearningState.lastLessonsByCourse ?? base.lastLessonsByCourse ?? {})
            : base.lastLessonsByCourse,
        quizAttempts:
          canMergeUserData && legacyQuizAttempts.length > 0
            ? (legacyQuizAttempts as AppState['quizAttempts'])
            : base.quizAttempts,
        codingExercises:
          codingExercises && codingExercises.length > 0
            ? (codingExercises.map((e) => ({
                ...e,
                id: String(e._id),
              })) as AppState['codingExercises'])
            : base.codingExercises,
        codingChallenges:
          codingChallenges && codingChallenges.length > 0
            ? (codingChallenges.map((c) => ({
                ...c,
                id: String(c._id),
              })) as AppState['codingChallenges'])
            : base.codingChallenges,
        guidedProjects:
          projects && projects.length > 0
            ? (projects.map((p) => ({
                ...p,
                id: String(p._id),
              })) as AppState['guidedProjects'])
            : base.guidedProjects,
        exerciseSubmissions:
          canMergeUserData && myExerciseSubmissions && myExerciseSubmissions.length > 0
            ? (() => {
                const merged = new Map<
                  string,
                  NonNullable<AppState['exerciseSubmissions']>[number]
                >();
                for (const sub of base.exerciseSubmissions ?? []) {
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
            : base.exerciseSubmissions,
        projectSubmissions:
          canMergeUserData && myProjectSubmissions && myProjectSubmissions.length > 0
            ? (() => {
                const merged = new Map<
                  string,
                  NonNullable<AppState['projectSubmissions']>[number]
                >();
                for (const sub of base.projectSubmissions ?? []) {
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
            : base.projectSubmissions,
        portfolioProfile: (() => {
          if (!canMergeUserData || !myPortfolio?.profile || !resolvedMe) {
            return base.portfolioProfile;
          }
          const incomingUpdatedAt = new Date(myPortfolio.profile.updatedAt).toISOString();
          if (
            base.portfolioProfile &&
            base.portfolioProfile.updatedAt &&
            base.portfolioProfile.updatedAt > incomingUpdatedAt
          ) {
            return base.portfolioProfile;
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
          canMergeUserData && portfolioAchievements.length > 0
            ? portfolioAchievements
            : base.portfolioAchievements,
        aiStudentAnalysis: canMergeUserData
          ? ((legacyAiStudentAnalysis as AppState['aiStudentAnalysis']) ??
            base.aiStudentAnalysis)
          : base.aiStudentAnalysis,
        aiRecommendations:
          canMergeUserData && legacyAiRecommendations.length > 0
            ? (legacyAiRecommendations as AppState['aiRecommendations'])
            : base.aiRecommendations,
        aiLearningPath: canMergeUserData
          ? ((aiLearningPath as AppState['aiLearningPath']) ?? base.aiLearningPath)
          : base.aiLearningPath,
        roles:
          canMergeUserData && legacyRoles !== null ? legacyRoles : base.roles,
        notifications:
          canMergeUserData && legacyNotifications !== null
            ? legacyNotifications
            : base.notifications,
        certificates:
          canMergeUserData && legacyCertificates !== null
            ? legacyCertificates
            : base.certificates,
        payments: (() => {
          if (!canMergeUserData) return base.payments;
          const source = canQueryAdmin ? adminPayments : myPayments;
          if (!source || source.length === 0) return base.payments;
          const byRef = new Map<string, AppState['payments'][number]>();
          for (const existing of base.payments ?? []) {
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
          if (!canMergeUserData || !canQueryAdmin || !adminReviews || adminReviews.length === 0) {
            return base.reviews;
          }
          const byId = new Map<string, AppState['reviews'][number]>();
          for (const existing of base.reviews ?? []) {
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
          canMergeUserData && canQueryAdmin && adminUsers
            ? adminUsers.map((u) => ({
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
            : isConvexAdmin
              ? base.allUsers
              : [],
        ...unchkPurge,
      };
    });
  }, [
    authLoading,
    baPending,
    baSession,
    isAuthenticated,
    isConvexAdmin,
    canQueryAdmin,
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
  const { state, baseVersion, updateState } = useAppState();
  const convexPlans = useQuery(api.plans.listAll, {});
  const allowUnchkPlans = canAccessUnchk(state?.user);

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
    updateState((prev) => {
      if (!prev) return prev;
      const allowUnchk = canAccessUnchk(prev.user);
      const scopedPlans = allowUnchk
        ? livePlans
        : livePlans.filter((p) => !isReinforcementPlan(p));
      return { ...prev, plans: scopedPlans };
    });
  }, [livePlans, allowUnchkPlans, baseVersion, updateState]);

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
