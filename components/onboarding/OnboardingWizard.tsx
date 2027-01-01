'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useConvexAuth, useMutation, useQuery } from 'convex/react';
import {
  ArrowLeft,
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  GraduationCap,
  HelpCircle,
  Layers,
  LayoutDashboard,
  Mail,
  MousePointerClick,
  RotateCcw,
  Sparkles,
  Target,
} from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/convex/_generated/api';
import { useAppState } from '@/components/providers/AppProvider';
import { BrandLogo } from '@/components/shared/BrandLogo';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  DEFAULT_FILIERE,
  GOAL_OPTIONS,
  SEMESTERS_BY_LEVEL,
} from '@/components/auth/auth-constants';
import { authClient } from '@/lib/auth-client';
import { isConvexAuthConfigured } from '@/lib/convex/config';
import { isStaffRole } from '@/lib/core/rbac';
import { buildTechnologyCatalog } from '@/lib/core/technologies';
import type { AiLearningPath } from '@/lib/core/ai-types';
import type { CourseLevel, User } from '@/lib/core/types';
import { isUnchkEmail } from '@/lib/core/unchk-access';

const MAX_TECHNOLOGIES = 6;
/** Max wait for saving the profile (Convex mutation) before showing the fallback panel. */
const SAVE_TIMEOUT_MS = 20_000;
/** Max wait for the Parcours IA analysis before showing the fallback panel. */
const LEARNING_PATH_TIMEOUT_MS = 15_000;

class OnboardingTimeoutError extends Error {}

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new OnboardingTimeoutError(message)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err: unknown) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

type CompletionError = {
  /** `save`: profile not saved yet. `path`: profile saved, only the Parcours IA analysis failed. */
  kind: 'save' | 'path';
  message: string;
  skipped: boolean;
};

const LEVEL_OPTIONS: {
  value: CourseLevel;
  label: string;
  description: string;
}[] = [
  {
    value: 'Débutant',
    label: 'Débutant',
    description: 'Je découvre le code ou je veux bâtir des bases solides.',
  },
  {
    value: 'Intermédiaire',
    label: 'Intermédiaire',
    description: 'Je connais déjà les bases et je veux réaliser des projets concrets.',
  },
  {
    value: 'Avancé',
    label: 'Avancé',
    description: 'Je vise la maîtrise, l’architecture et les bonnes pratiques pro.',
  },
];

const FALLBACK_UNCHK_FILIERES = [
  DEFAULT_FILIERE,
  'Multimédia, Internet et Communication (MIC)',
  'Mathématiques Appliquées et Informatique (MAI)',
];

export function OnboardingWizard() {
  const router = useRouter();
  const { state, loading } = useAppState();
  const convexEnabled = isConvexAuthConfigured();
  const { isAuthenticated, isLoading: authLoading } = useConvexAuth();
  const { data: baSession, isPending: baPending } = authClient.useSession();
  const me = useQuery(
    api.users.me,
    convexEnabled && !authLoading && !baPending && isAuthenticated ? {} : 'skip'
  );
  const ensureProfileMutation = useMutation(api.users.ensureProfile);
  const ensuredProfileRef = useRef(false);
  const user = state?.user ?? null;
  const completedRef = useRef(false);

  const authReady =
    !convexEnabled ||
    (!authLoading && !baPending && (!isAuthenticated || me !== undefined));
  const hasActiveSession = convexEnabled
    ? isAuthenticated || Boolean(baSession?.user)
    : Boolean(user);

  // Proactively ensure the Convex `users` profile exists when authenticated via
  // Google OAuth or sign-up and `me === null`, so submission never hits UNAUTHENTICATED.
  useEffect(() => {
    if (!convexEnabled || !authReady || !isAuthenticated) {
      ensuredProfileRef.current = false;
      return;
    }
    if (me === null && !ensuredProfileRef.current) {
      ensuredProfileRef.current = true;
      void ensureProfileMutation({})
        .then((userId) => {
          if (!userId) {
            ensuredProfileRef.current = false;
          }
        })
        .catch(() => {
          ensuredProfileRef.current = false;
        });
    }
  }, [authReady, convexEnabled, ensureProfileMutation, isAuthenticated, me]);

  useEffect(() => {
    if (loading || !authReady) return;
    if (!user) {
      if (hasActiveSession) return;
      router.replace('/connexion?redirect=%2Fonboarding');
      return;
    }
    const roleToCheck = (convexEnabled && me ? me.roleName : null) ?? user.role;
    if (isStaffRole(roleToCheck)) {
      router.replace('/admin');
      return;
    }
    const isCompleted =
      (convexEnabled && me ? me.onboardingCompleted === true : false) ||
      user.onboardingCompleted === true;
    if (isCompleted && !completedRef.current) {
      router.replace('/tableau-de-bord');
    }
  }, [authReady, convexEnabled, hasActiveSession, loading, me, router, user]);

  const roleToCheck = (convexEnabled && me ? me.roleName : null) ?? user?.role;
  if (loading || !authReady || !user || isStaffRole(roleToCheck)) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-6">
        <div className="w-full max-w-2xl space-y-4 animate-pulse">
          <div className="h-8 w-40 rounded-lg bg-secondary mx-auto" />
          <div className="h-96 rounded-3xl bg-card border border-border" />
        </div>
      </div>
    );
  }

  return (
    <OnboardingWizardForm
      key={user.email.toLowerCase()}
      user={user}
      authReady={authReady}
      convexAuthenticated={isAuthenticated}
      needsProfileEnsure={convexEnabled && isAuthenticated && me === null}
      ensureProfile={() => ensureProfileMutation({})}
      onStartCompleting={() => {
        completedRef.current = true;
      }}
      onResetCompleting={() => {
        completedRef.current = false;
      }}
    />
  );
}

function OnboardingWizardForm({
  user,
  authReady,
  convexAuthenticated,
  needsProfileEnsure,
  ensureProfile,
  onStartCompleting,
  onResetCompleting,
}: {
  user: User;
  authReady: boolean;
  convexAuthenticated: boolean;
  needsProfileEnsure: boolean;
  ensureProfile: () => Promise<unknown>;
  onStartCompleting: () => void;
  onResetCompleting: () => void;
}) {
  const router = useRouter();
  const { state, refreshState, updateState } = useAppState();
  const completeOnboardingMutation = useMutation(api.users.completeOnboarding);

  const isUnchkAccount = isUnchkEmail(user.email);
  const totalSteps = isUnchkAccount ? 3 : 2;

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [selectedTechs, setSelectedTechs] = useState<string[]>(() =>
    user.technologies && user.technologies.length > 0
      ? user.technologies.slice(0, MAX_TECHNOLOGIES)
      : []
  );
  const [level, setLevel] = useState<CourseLevel>(() => user.level || 'Débutant');
  const [goal, setGoal] = useState<string>(() =>
    user.goal && (isUnchkAccount || user.goal !== 'Réussir mes examens UNCHK')
      ? user.goal
      : 'Découvrir la tech'
  );
  const [filiere, setFiliere] = useState<string>(
    () => user.academic?.filiere || DEFAULT_FILIERE
  );
  const [acadLevel, setAcadLevel] = useState<'L1' | 'L2' | 'L3'>(
    () => user.academic?.level || 'L1'
  );
  const [acadSemester, setAcadSemester] = useState<'S1' | 'S2' | 'S3' | 'S4' | 'S5'>(
    () => user.academic?.semester || 'S1'
  );

  const [submitting, setSubmitting] = useState(false);
  const [pendingAction, setPendingAction] = useState<'complete' | 'skip' | 'retry' | null>(
    null
  );
  const [completionError, setCompletionError] = useState<CompletionError | null>(null);
  const [resendingEmail, setResendingEmail] = useState(false);
  const [verificationSent, setVerificationSent] = useState(false);

  const techGroups = useMemo(
    () =>
      buildTechnologyCatalog({
        categories: state?.categories,
        courses: state?.courses,
      }),
    [state?.categories, state?.courses]
  );

  const availableGoals = useMemo(
    () =>
      GOAL_OPTIONS.filter(
        (opt) => isUnchkAccount || opt.value !== 'Réussir mes examens UNCHK'
      ),
    [isUnchkAccount]
  );

  const availableFilieres = useMemo(() => {
    const fromState = (state?.filieres ?? []).map((f) => f.name).filter(Boolean);
    const seed = fromState.length > 0 ? fromState : FALLBACK_UNCHK_FILIERES;
    return Array.from(
      new Set([DEFAULT_FILIERE, ...seed, user.academic?.filiere ?? ''].filter(Boolean))
    );
  }, [state?.filieres, user.academic?.filiere]);

  const toggleTechnology = (tech: string) => {
    setSelectedTechs((prev) => {
      if (prev.includes(tech)) {
        return prev.filter((item) => item !== tech);
      }
      if (prev.length >= MAX_TECHNOLOGIES) {
        toast.info(
          `Tu peux choisir jusqu'à ${MAX_TECHNOLOGIES} technologies (modifiable ensuite dans ton profil).`
        );
        return prev;
      }
      return [...prev, tech];
    });
  };

  const handleResendVerification = async () => {
    setResendingEmail(true);
    try {
      const result = await authClient.sendVerificationEmail({
        email: user.email,
        callbackURL: '/tableau-de-bord?verified=1',
      });
      if (result?.error) {
        toast.error(
          result.error.message ?? "Impossible de renvoyer l'e-mail de confirmation."
        );
        return;
      }
      setVerificationSent(true);
      toast.success(
        `Lien de confirmation renvoyé à ${user.email}. Vérifie ta boîte de réception.`
      );
    } catch {
      toast.error("Impossible de renvoyer l'e-mail de confirmation pour le moment.");
    } finally {
      setResendingEmail(false);
    }
  };

  const goToDashboard = () => {
    router.replace('/tableau-de-bord');
    router.refresh();
  };

  /**
   * Parcours IA analysis. Throws on network error, timeout, non-2xx or empty result so the
   * caller can show the fallback panel. The profile is already saved at this point.
   */
  const generateLearningPath = async (technologies: string[]) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), LEARNING_PATH_TIMEOUT_MS);
    try {
      const lpRes = await fetch('/api/ai/learning-path', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          useAi: false,
          goal,
          technologies,
          level,
        }),
      });
      const lpData = (await lpRes.json().catch(() => null)) as {
        learningPath?: AiLearningPath | null;
        state?: { aiLearningPath?: AiLearningPath | null };
        error?: string;
      } | null;
      if (!lpRes.ok) {
        throw new Error(
          lpData?.error ?? "L'analyse de ton Parcours IA n'a pas pu aboutir."
        );
      }
      const nextLearningPath =
        lpData?.learningPath ?? lpData?.state?.aiLearningPath ?? null;
      if (!nextLearningPath || (nextLearningPath.steps ?? []).length === 0) {
        throw new Error("L'analyse IA n'a renvoyé aucune recommandation.");
      }
      updateState((prev) => (prev ? { ...prev, aiLearningPath: nextLearningPath } : prev));
    } catch (err) {
      if (controller.signal.aborted) {
        throw new OnboardingTimeoutError("L'analyse IA prend plus de temps que prévu.");
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  };

  const handleComplete = async ({ skip = false }: { skip?: boolean } = {}) => {
    if (!skip && selectedTechs.length === 0) {
      toast.error('Choisis au moins une technologie ou clique sur « Passer ».');
      setStep(1);
      return;
    }
    const technologies = skip ? [] : selectedTechs;

    setCompletionError(null);
    setSubmitting(true);
    setPendingAction(skip ? 'skip' : 'complete');
    onStartCompleting();

    // 1) Save the profile. Without this the learner cannot reach the dashboard.
    try {
      if (isConvexAuthConfigured()) {
        if (!authReady || !convexAuthenticated) {
          onResetCompleting();
          toast.error(
            'Ta session est encore en cours de synchronisation. Réessaie dans un instant.'
          );
          setSubmitting(false);
          setPendingAction(null);
          return;
        }
        if (needsProfileEnsure) {
          const ensuredId = await withTimeout(
            ensureProfile(),
            SAVE_TIMEOUT_MS,
            'La synchronisation de ton profil prend trop de temps.'
          );
          if (!ensuredId) {
            throw new Error(
              'Impossible de synchroniser ton profil. Réessaie dans un instant.'
            );
          }
        }
        await withTimeout(
          completeOnboardingMutation({
            technologies,
            level,
            goal,
            ...(skip ? { skipTechnologies: true } : {}),
            ...(isUnchkAccount && !skip
              ? {
                  academic: {
                    filiere,
                    level: acadLevel,
                    semester: acadSemester,
                  },
                }
              : {}),
          }),
          SAVE_TIMEOUT_MS,
          "L'enregistrement de ton profil prend trop de temps."
        );
      }
    } catch (err) {
      onResetCompleting();
      setCompletionError({
        kind: 'save',
        skipped: skip,
        message:
          err instanceof Error && err.message
            ? err.message
            : 'Impossible de finaliser ton profil pour le moment.',
      });
      setSubmitting(false);
      setPendingAction(null);
      return;
    }

    // 2) Parcours IA analysis. Profile is saved: a failure here must never block the learner.
    try {
      await refreshState({ force: true }).catch(() => undefined);
      await generateLearningPath(technologies);
      toast.success(
        skip
          ? 'Bienvenue sur Learnity ! Tu pourras choisir tes technologies à tout moment depuis ton profil.'
          : 'Parcours IA généré selon tes technologies ! Bienvenue sur Learnity.'
      );
      goToDashboard();
    } catch (err) {
      if (skip) {
        // The learner explicitly skipped: don't bother them with the analysis error.
        toast.info(
          'Bienvenue sur Learnity ! Choisis tes technologies depuis ton profil quand tu seras prêt.'
        );
        goToDashboard();
        return;
      }
      // Keep `completedRef` set so the auto-redirect doesn't hide the fallback panel.
      setCompletionError({
        kind: 'path',
        skipped: false,
        message:
          err instanceof Error && err.message
            ? err.message
            : "L'analyse de ton Parcours IA n'a pas pu aboutir.",
      });
      setSubmitting(false);
      setPendingAction(null);
    }
  };

  const handleRetry = async () => {
    if (!completionError) return;
    if (completionError.kind === 'save') {
      await handleComplete({ skip: completionError.skipped });
      return;
    }
    setCompletionError(null);
    setSubmitting(true);
    setPendingAction('retry');
    try {
      await generateLearningPath(selectedTechs);
      toast.success('Parcours IA généré selon tes technologies ! Bienvenue sur Learnity.');
      goToDashboard();
    } catch (err) {
      setCompletionError({
        kind: 'path',
        skipped: false,
        message:
          err instanceof Error && err.message
            ? err.message
            : "L'analyse de ton Parcours IA n'a pas pu aboutir.",
      });
      setSubmitting(false);
      setPendingAction(null);
    }
  };

  const handleChooseManually = () => {
    setCompletionError(null);
    setStep(1);
  };

  const handleContinueWithoutPath = () => {
    toast.info(
      'Ton profil est enregistré. Ton Parcours IA se générera automatiquement depuis ton tableau de bord.'
    );
    goToDashboard();
  };

  const progressPercent = Math.round((step / totalSteps) * 100);
  const firstName = user.name.split(/\s+/)[0] || 'Apprenant';

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <header className="w-full border-b border-border bg-card/80 backdrop-blur-xs">
        <div className="max-w-4xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-4">
          <BrandLogo />
          <div className="flex items-center gap-3">
            <Badge
              variant="outline"
              className="rounded-lg border-border bg-background font-mono text-xs font-bold text-foreground px-2.5 py-1 tabular-nums"
            >
              Étape {step} / {totalSteps}
            </Badge>
          </div>
        </div>
        <div className="max-w-4xl mx-auto px-5 sm:px-8 pb-3">
          <Progress
            value={progressPercent}
            trackClassName="h-1.5 bg-secondary"
            indicatorClassName="bg-[#FF5218]"
          />
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 sm:px-8 py-8 sm:py-12">
        <div className="w-full max-w-3xl space-y-6">
          <div className="space-y-2 text-center sm:text-left">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-[#FFEFE8] border border-[#FFD8C7] px-3 py-1 text-[11px] font-bold text-[#C93B10]">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Bienvenue {firstName} · Configuration du Parcours IA</span>
            </div>

            {step === 1 && (
              <>
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground text-balance">
                  Quelles technologies veux-tu maîtriser ?
                </h1>
                <p className="text-sm text-muted-foreground">
                  Sélectionne entre 1 et {MAX_TECHNOLOGIES} technologies. Ton Parcours IA et tes
                  recommandations s&apos;adapteront instantanément. Tu hésites ? Clique sur
                  « Je ne sais pas encore — passer » : tu pourras choisir plus tard depuis ton
                  profil.
                </p>
              </>
            )}

            {step === 2 && (
              <>
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground text-balance">
                  Ton niveau actuel et ton objectif
                </h1>
                <p className="text-sm text-muted-foreground">
                  Ces deux choix nous permettent de calibrer les premiers cours, exercices et
                  projets guidés dès le Jour 1.
                </p>
              </>
            )}

            {step === 3 && isUnchkAccount && (
              <>
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground text-balance">
                  Configure ton cursus UNCHK
                </h1>
                <p className="text-sm text-muted-foreground">
                  Indique ta filière et ton semestre pour retrouver automatiquement tes UE dans
                  ton espace privé Renforcement UNCHK.
                </p>
              </>
            )}
          </div>

          <Card className="rounded-3xl border border-border bg-card shadow-none ring-0 py-0">
            <CardContent className="p-5 sm:p-8 space-y-6">
              {completionError && (
                <div
                  role="alert"
                  className="rounded-2xl bg-[#FEF3C7] border border-[#FDE293] p-4 space-y-3 text-xs text-[#92400E]"
                >
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#B45309]" />
                    <div className="space-y-1">
                      <p className="font-bold text-[#78350F]">
                        {completionError.kind === 'path'
                          ? "Oups, l'analyse IA de ton parcours n'a pas abouti"
                          : "Oups, ton profil n'a pas pu être enregistré"}
                      </p>
                      <p className="leading-relaxed">
                        {completionError.message}{' '}
                        {completionError.kind === 'path'
                          ? 'Pas d’inquiétude : ton profil est bien enregistré. Tu peux réessayer, choisir toi-même tes technologies ou continuer directement vers ton tableau de bord.'
                          : 'Vérifie ta connexion puis réessaie, ou modifie tes choix.'}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pl-6">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={submitting}
                      onClick={handleRetry}
                      className="h-8 rounded-lg bg-white border-[#FDE293] text-[#78350F] hover:bg-[#FFFBEB] text-xs font-bold cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
                      Réessayer
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={submitting}
                      onClick={handleChooseManually}
                      className="h-8 rounded-lg bg-white border-[#FDE293] text-[#78350F] hover:bg-[#FFFBEB] text-xs font-bold cursor-pointer"
                    >
                      <MousePointerClick className="w-3.5 h-3.5 mr-1.5" />
                      Choisir moi-même
                    </Button>
                    {completionError.kind === 'path' && (
                      <Button
                        type="button"
                        size="sm"
                        disabled={submitting}
                        onClick={handleContinueWithoutPath}
                        className="h-8 rounded-lg bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
                      >
                        <LayoutDashboard className="w-3.5 h-3.5 mr-1.5" />
                        Continuer vers mon tableau de bord
                      </Button>
                    )}
                  </div>
                </div>
              )}

              {step === 1 && (
                <div className="space-y-6">
                  <div className="flex items-center justify-between gap-3 pb-3 border-b border-border">
                    <div className="flex items-center gap-2 text-xs font-bold text-foreground">
                      <Layers className="w-4 h-4 text-[#FF5218]" />
                      <span>Catalogue des technologies Learnity</span>
                    </div>
                    <Badge
                      className={`rounded-full px-3 py-1 text-xs font-bold tabular-nums ${
                        selectedTechs.length > 0
                          ? 'bg-[#141413] text-white'
                          : 'bg-muted text-muted-foreground'
                      }`}
                    >
                      {selectedTechs.length} / {MAX_TECHNOLOGIES} sélectionnée
                      {selectedTechs.length > 1 ? 's' : ''}
                    </Badge>
                  </div>

                  <div className="space-y-5">
                    {techGroups.map((group) => (
                      <div key={group.domain} className="space-y-2.5">
                        <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                          {group.domain}
                        </h2>
                        <div className="flex flex-wrap gap-2.5">
                          {group.technologies.map((tech) => {
                            const selected = selectedTechs.includes(tech);
                            return (
                              <button
                                key={tech}
                                type="button"
                                onClick={() => toggleTechnology(tech)}
                                aria-pressed={selected}
                                className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border text-xs sm:text-sm font-bold transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5218] ${
                                  selected
                                    ? 'bg-[#141413] border-[#141413] text-white shadow-xs'
                                    : 'bg-white border-input text-foreground hover:border-[#141413]'
                                }`}
                              >
                                <span
                                  className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 ${
                                    selected
                                      ? 'bg-[#FF5218] text-white'
                                      : 'border border-input bg-background'
                                  }`}
                                >
                                  {selected && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                                </span>
                                <span>{tech}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {step === 2 && (
                <div className="space-y-6">
                  <div className="space-y-3">
                    <div className="flex items-center gap-2">
                      <Target className="w-4 h-4 text-[#FF5218]" />
                      <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                        Ton niveau actuel
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {LEVEL_OPTIONS.map((opt) => {
                        const selected = level === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => setLevel(opt.value)}
                            aria-pressed={selected}
                            className={`p-4 rounded-2xl border text-left transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5218] space-y-1.5 ${
                              selected
                                ? 'bg-[#FFEFE8] border-[#FF5218] text-foreground'
                                : 'bg-white border-border text-foreground hover:border-[#141413]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-extrabold">{opt.label}</span>
                              {selected && (
                                <span className="w-5 h-5 rounded-full bg-[#FF5218] text-white flex items-center justify-center shrink-0">
                                  <Check className="w-3 h-3 stroke-[3]" />
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-muted-foreground leading-relaxed">
                              {opt.description}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-3 pt-2 border-t border-border">
                    <span
                      id="onboarding-goal-label"
                      className="block text-xs font-bold uppercase tracking-wider text-muted-foreground"
                    >
                      Ton objectif principal
                    </span>
                    <div
                      role="radiogroup"
                      aria-labelledby="onboarding-goal-label"
                      className="grid grid-cols-1 sm:grid-cols-2 gap-3"
                    >
                      {availableGoals.map((opt) => {
                        const Icon = opt.icon;
                        const selected = goal === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            onClick={() => setGoal(opt.value)}
                            className={`flex items-start gap-3 p-4 rounded-2xl border text-left transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5218] ${
                              selected
                                ? 'bg-[#FFEFE8] border-[#FF5218] text-foreground'
                                : 'bg-white border-border text-foreground hover:border-[#141413]'
                            }`}
                          >
                            <span
                              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                                selected
                                  ? 'bg-[#FF5218] text-white'
                                  : 'bg-muted text-muted-foreground'
                              }`}
                            >
                              <Icon className="w-4 h-4" />
                            </span>
                            <span className="min-w-0 space-y-0.5">
                              <span className="block text-sm font-bold leading-snug">
                                {opt.shortLabel}
                              </span>
                              <span className="block text-xs text-muted-foreground leading-snug">
                                {opt.description}
                              </span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {step === 3 && isUnchkAccount && (
                <div className="space-y-5">
                  <div className="flex items-center justify-between gap-3 pb-3 border-b border-border">
                    <div className="flex items-center gap-2">
                      <GraduationCap className="w-5 h-5 text-[#FF5218]" />
                      <span className="text-sm font-extrabold text-foreground">
                        Profil académique UNCHK
                      </span>
                    </div>
                    <Badge className="rounded bg-[#141413] text-white text-[10px] font-bold uppercase px-2 py-0.5 h-auto">
                      UNCHK
                    </Badge>
                  </div>

                  <div className="space-y-4">
                    <div className="space-y-1.5">
                      <Label
                        htmlFor="onb-filiere"
                        className="text-xs font-semibold text-muted-foreground"
                      >
                        Filière
                      </Label>
                      <Select
                        value={filiere}
                        onValueChange={(v) => {
                          if (v !== null) setFiliere(v);
                        }}
                      >
                        <SelectTrigger
                          id="onb-filiere"
                          className="w-full !h-11 px-3.5 rounded-xl bg-white border-input text-sm"
                        >
                          <SelectValue>{filiere}</SelectValue>
                        </SelectTrigger>
                        <SelectContent className="rounded-xl border-border bg-white">
                          {availableFilieres.map((f) => (
                            <SelectItem key={f} value={f} className="text-sm">
                              {f}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <Label
                          htmlFor="onb-level"
                          className="text-xs font-semibold text-muted-foreground"
                        >
                          Niveau
                        </Label>
                        <Select
                          value={acadLevel}
                          onValueChange={(v) => {
                            if (v === 'L1' || v === 'L2' || v === 'L3') {
                              setAcadLevel(v);
                              setAcadSemester(SEMESTERS_BY_LEVEL[v][0]);
                            }
                          }}
                        >
                          <SelectTrigger
                            id="onb-level"
                            className="w-full !h-11 px-3.5 rounded-xl bg-white border-input text-sm"
                          >
                            <SelectValue>{acadLevel}</SelectValue>
                          </SelectTrigger>
                          <SelectContent className="rounded-xl border-border bg-white">
                            <SelectItem value="L1" className="text-sm">
                              Licence 1 (L1)
                            </SelectItem>
                            <SelectItem value="L2" className="text-sm">
                              Licence 2 (L2)
                            </SelectItem>
                            <SelectItem value="L3" className="text-sm">
                              Licence 3 (L3)
                            </SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-1.5">
                        <Label
                          htmlFor="onb-semester"
                          className="text-xs font-semibold text-muted-foreground"
                        >
                          Semestre
                        </Label>
                        <Select
                          value={acadSemester}
                          onValueChange={(v) => {
                            if (
                              v === 'S1' ||
                              v === 'S2' ||
                              v === 'S3' ||
                              v === 'S4' ||
                              v === 'S5'
                            ) {
                              setAcadSemester(v);
                            }
                          }}
                        >
                          <SelectTrigger
                            id="onb-semester"
                            className="w-full !h-11 px-3.5 rounded-xl bg-white border-input text-sm"
                          >
                            <SelectValue>{acadSemester}</SelectValue>
                          </SelectTrigger>
                          <SelectContent className="rounded-xl border-border bg-white">
                            {SEMESTERS_BY_LEVEL[acadLevel].map((s) => (
                              <SelectItem key={s} value={s} className="text-sm">
                                Semestre {s.slice(1)} ({s})
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  </div>

                  {user.emailVerified ? (
                    <div className="flex items-start gap-3 rounded-2xl bg-[#EAF7EF] border border-[#C9EBD5] p-4 text-xs text-[#15803D]">
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                      <div>
                        <p className="font-bold">Adresse institutionnelle vérifiée</p>
                        <p className="opacity-90 mt-0.5">
                          Ton adresse <span className="font-mono">{user.email}</span> est
                          confirmée : ton espace Renforcement UNCHK est déjà activé.
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-2xl bg-[#FEF3C7] border border-[#FDE293] p-4 space-y-3 text-xs text-[#92400E]">
                      <div className="flex items-start gap-2.5">
                        <Clock className="w-4 h-4 shrink-0 mt-0.5 text-[#B45309]" />
                        <div className="space-y-1">
                          <p className="font-bold text-[#78350F]">
                            Confirme ton e-mail @unchk.edu.sn pour activer Renforcement UNCHK
                          </p>
                          <p className="leading-relaxed">
                            Un lien de confirmation a été envoyé à{' '}
                            <span className="font-mono font-semibold">{user.email}</span>. Tu
                            peux déjà terminer ton onboarding et accéder aux formations Learnity.
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 pl-6">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={resendingEmail}
                          loading={resendingEmail}
                          onClick={handleResendVerification}
                          className="h-8 rounded-lg bg-white border-[#FDE293] text-[#78350F] hover:bg-[#FFFBEB] text-xs font-bold cursor-pointer"
                        >
                          <Mail className="w-3.5 h-3.5 mr-1.5" />
                          {verificationSent
                            ? "Renvoyer encore l'e-mail"
                            : "Renvoyer l'e-mail de confirmation"}
                        </Button>
                        {verificationSent && (
                          <span className="text-[11px] font-semibold text-[#15803D]">
                            Lien envoyé ✓
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-center justify-between gap-3 pt-4 border-t border-border">
                {step > 1 ? (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={submitting}
                    onClick={() => setStep((prev) => (prev === 3 ? 2 : 1))}
                    className="h-11 px-4 rounded-xl bg-white border-input hover:border-[#141413] text-xs sm:text-sm font-bold text-foreground cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4 mr-1.5" />
                    <span>Retour</span>
                  </Button>
                ) : (
                  <p className="text-xs text-muted-foreground hidden sm:block">
                    Modifiable à tout moment dans ton profil.
                  </p>
                )}

                {step === 1 && (
                  <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={submitting || !authReady}
                      loading={pendingAction === 'skip'}
                      onClick={() => void handleComplete({ skip: true })}
                      title="Terminer sans choisir de technologie : tu pourras les ajouter plus tard depuis ton profil."
                      className="h-11 px-4 rounded-xl bg-white border-input hover:border-[#141413] text-xs sm:text-sm font-bold text-foreground cursor-pointer"
                    >
                      {pendingAction !== 'skip' && <HelpCircle className="w-4 h-4 mr-1.5" />}
                      <span>Je ne sais pas encore — passer</span>
                    </Button>
                    <Button
                      type="button"
                      disabled={selectedTechs.length === 0 || submitting}
                      onClick={() => {
                        setCompletionError(null);
                        setStep(2);
                      }}
                      className="h-11 px-6 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs sm:text-sm font-bold cursor-pointer"
                    >
                      <span>Continuer</span>
                      <ArrowRight className="w-4 h-4 ml-1.5" />
                    </Button>
                  </div>
                )}

                {step === 2 && isUnchkAccount && (
                  <Button
                    type="button"
                    onClick={() => setStep(3)}
                    className="h-11 px-6 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs sm:text-sm font-bold cursor-pointer ml-auto"
                  >
                    <span>Mon cursus UNCHK</span>
                    <ArrowRight className="w-4 h-4 ml-1.5" />
                  </Button>
                )}

                {((step === 2 && !isUnchkAccount) || (step === 3 && isUnchkAccount)) && (
                  <Button
                    type="button"
                    disabled={submitting || !authReady}
                    loading={pendingAction === 'complete' || pendingAction === 'retry'}
                    onClick={() => void handleComplete()}
                    className="h-11 px-6 rounded-xl bg-[#FF5218] hover:bg-[#E04310] text-white text-xs sm:text-sm font-bold cursor-pointer ml-auto"
                  >
                    <Sparkles className="w-4 h-4 mr-1.5" />
                    <span>
                      {submitting
                        ? 'Génération de ton Parcours IA…'
                        : 'Générer mon Parcours IA'}
                    </span>
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      </main>
    </div>
  );
}
