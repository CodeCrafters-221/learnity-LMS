'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Compass,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Target,
} from 'lucide-react';
import { toast } from 'sonner';
import { LearnerShell } from '@/components/layout/LearnerShell';
import { useAppState } from '@/components/providers/AppProvider';
import type { AiLearningPathStep } from '@/lib/core/ai-types';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';

const RISK_COPY = {
  low: {
    label: 'Risque faible',
    badgeClass: 'bg-success-subtle text-success-foreground border-success-border',
  },
  medium: {
    label: 'Vigilance modérée',
    badgeClass: 'bg-warning-subtle text-warning-foreground border-warning-border',
  },
  high: {
    label: 'Risque élevé d’abandon',
    badgeClass: 'bg-danger-subtle text-danger-foreground border-danger-border',
  },
} as const;

export default function ParcoursIaPage() {
  const { state, setStateDirect } = useAppState();
  const [goalInput, setGoalInput] = useState('');
  const [generatingPath, setGeneratingPath] = useState(false);
  const [generatingSummary, setGeneratingSummary] = useState(false);

  const analysis = state?.aiStudentAnalysis;
  const learningPath = state?.aiLearningPath;
  const recommendations = state?.aiRecommendations ?? [];
  const quota = state?.aiQuota;

  const handleGeneratePath = async (useAi: boolean) => {
    setGeneratingPath(true);
    try {
      const res = await fetch('/api/ai/learning-path', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          useAi,
          goal: goalInput.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(data?.error ?? 'Impossible de générer le parcours.');
        return;
      }
      if (data.state) setStateDirect(data.state);
      if (data.warning) {
        toast.info('Parcours adaptatif recalculé à partir de ta progression.');
      } else {
        toast.success('Parcours personnalisé mis à jour.');
      }
    } finally {
      setGeneratingPath(false);
    }
  };

  const handleToggleStepStatus = async (step: AiLearningPathStep) => {
    const nextStatus =
      step.status === 'todo'
        ? 'in_progress'
        : step.status === 'in_progress'
          ? 'done'
          : 'todo';
    const res = await fetch('/api/ai/learning-path', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ stepId: step.id, status: nextStatus }),
    });
    const data = await res.json().catch(() => null);
    if (res.ok && data?.state) {
      setStateDirect(data.state);
    } else {
      toast.error(data?.error ?? 'Mise à jour de l’étape impossible.');
    }
  };

  const handleGenerateSummary = async () => {
    setGeneratingSummary(true);
    try {
      const res = await fetch('/api/ai/student-analysis', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ withAiSummary: true }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(data?.error ?? 'Synthèse IA indisponible.');
        return;
      }
      if (data.state) setStateDirect(data.state);
      toast.success('Bilan pédagogique IA actualisé.');
    } finally {
      setGeneratingSummary(false);
    }
  };

  const riskMeta = analysis ? RISK_COPY[analysis.dropoutRisk.level] : RISK_COPY.low;
  const doneStepsCount =
    learningPath?.steps.filter((s) => s.status === 'done').length ?? 0;
  const totalStepsCount = learningPath?.steps.length ?? 0;
  const pathPct =
    totalStepsCount > 0 ? Math.round((doneStepsCount / totalStepsCount) * 100) : 0;

  return (
    <LearnerShell>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-[#FF5218]">
              PARCOURS ADAPTATIF &amp; DIAGNOSTIC
            </p>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground mt-0.5">
              Parcours &amp; Analyse IA
            </h1>
            <p className="text-xs sm:text-sm text-muted-foreground mt-1">
              Feuille de route dynamique ajustée à ton niveau, tes quiz, tes exercices et ton objectif.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {quota && (
              <span className="rounded-xl border border-border bg-white px-3 py-2 text-xs font-mono font-bold text-foreground tabular-nums">
                {quota.remainingRequests}/{quota.requestsLimitToday} req. IA
              </span>
            )}
            <Button
              nativeButton={false}
              render={
                <Link
                  href="/tuteur-ia"
                  className="h-9 px-4 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold inline-flex items-center gap-1.5"
                />
              }
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Ouvrir le Tuteur IA</span>
            </Button>
          </div>
        </div>

        {/* Diagnostic Metrics */}
        {analysis && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <Card className="lg:col-span-7 rounded-2xl border border-border bg-white ring-0 py-0 shadow-none">
              <CardContent className="p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Target className="w-4 h-4 text-[#FF5218]" />
                    <h2 className="text-base font-extrabold text-foreground">
                      Analyse de progression
                    </h2>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={generatingSummary}
                    onClick={handleGenerateSummary}
                    className="h-8 px-3 rounded-xl border-input text-xs font-bold cursor-pointer"
                  >
                    {generatingSummary ? (
                      <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5 mr-1.5 text-[#FF5218]" />
                    )}
                    Bilan conseiller IA
                  </Button>
                </div>

                {analysis.pedagogicalSummary && (
                  <div className="rounded-xl bg-[#FFF9F0] border border-[#F3D7B6] p-3.5 text-xs text-[#3D3B37] leading-relaxed">
                    {analysis.pedagogicalSummary}
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="rounded-xl bg-background border border-border p-3">
                    <p className="text-[10px] font-bold uppercase text-muted-foreground">Leçons</p>
                    <p className="text-lg font-extrabold font-mono text-foreground tabular-nums mt-0.5">
                      {analysis.metrics.completedLessons}/{analysis.metrics.totalPublishedLessons}
                    </p>
                  </div>
                  <div className="rounded-xl bg-background border border-border p-3">
                    <p className="text-[10px] font-bold uppercase text-muted-foreground">Moy. quiz</p>
                    <p className="text-lg font-extrabold font-mono text-foreground tabular-nums mt-0.5">
                      {analysis.metrics.averageQuizScore}%
                    </p>
                  </div>
                  <div className="rounded-xl bg-background border border-border p-3">
                    <p className="text-[10px] font-bold uppercase text-muted-foreground">Code validé</p>
                    <p className="text-lg font-extrabold font-mono text-foreground tabular-nums mt-0.5">
                      {analysis.metrics.passedExercises}
                    </p>
                  </div>
                  <div className="rounded-xl bg-background border border-border p-3">
                    <p className="text-[10px] font-bold uppercase text-muted-foreground">Série</p>
                    <p className="text-lg font-extrabold font-mono text-foreground tabular-nums mt-0.5">
                      {analysis.metrics.streakDays} j
                    </p>
                  </div>
                </div>

                {/* Mastered Skills & Difficulties */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                  <div className="space-y-2">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#065F46]">
                      Compétences maîtrisées
                    </p>
                    {analysis.masteredSkills.length === 0 ? (
                      <p className="text-xs text-muted-foreground">
                        Complète un cours à 60% ou réussis un quiz à 75% pour verrouiller ta première compétence.
                      </p>
                    ) : (
                      <ul className="space-y-1.5 text-xs text-foreground">
                        {analysis.masteredSkills.map((skill) => (
                          <li key={skill} className="flex items-center gap-2">
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#059669] shrink-0" />
                            <span className="font-semibold">{skill}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="space-y-2">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#B45309]">
                      Difficultés récurrentes
                    </p>
                    {analysis.recurringDifficulties.length === 0 ? (
                      <p className="text-xs text-muted-foreground">
                        Aucun point de blocage critique détecté sur tes derniers essais.
                      </p>
                    ) : (
                      <ul className="space-y-2 text-xs">
                        {analysis.recurringDifficulties.map((diff, idx) => (
                          <li
                            key={`${diff.topic}_${idx}`}
                            className="rounded-xl bg-background border border-border p-2.5"
                          >
                            <p className="font-bold text-foreground flex items-center gap-1.5">
                              <AlertTriangle className="w-3.5 h-3.5 text-[#D97706] shrink-0" />
                              <span>{diff.topic}</span>
                            </p>
                            <p className="text-[11px] text-muted-foreground mt-0.5">{diff.evidence}</p>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Dropout Risk + Uncomprehended Lessons */}
            <Card className="lg:col-span-5 rounded-2xl border border-border bg-white ring-0 py-0 shadow-none">
              <CardContent className="p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4 text-foreground" />
                    <h2 className="text-base font-extrabold text-foreground">
                      Rétention &amp; Alertes
                    </h2>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold tabular-nums ${riskMeta.badgeClass}`}
                  >
                    {riskMeta.label} · {analysis.dropoutRisk.score}/100
                  </span>
                </div>

                <ul className="space-y-1.5 text-xs text-[#3D3B37]">
                  {analysis.dropoutRisk.signals.map((sig, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#FF5218] mt-1.5 shrink-0" />
                      <span>{sig}</span>
                    </li>
                  ))}
                </ul>

                <div className="pt-2 border-t border-border space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    Leçons à consolider ({analysis.uncomprehendedLessons.length})
                  </p>
                  {analysis.uncomprehendedLessons.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      Toutes les leçons entamées sont sur une bonne dynamique.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {analysis.uncomprehendedLessons.slice(0, 3).map((item) => (
                        <Link
                          key={item.lessonId}
                          href={item.href}
                          className="block rounded-xl border border-border bg-background hover:border-[#FF5218] p-2.5 transition-colors"
                        >
                          <p className="text-xs font-bold text-foreground">{item.lessonTitle}</p>
                          <p className="text-[11px] text-muted-foreground mt-0.5">{item.reason}</p>
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Personalized Learning Path */}
        <Card className="rounded-2xl border border-border bg-white ring-0 py-0 shadow-none">
          <CardContent className="p-5 sm:p-6 space-y-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Compass className="w-4 h-4 text-[#FF5218]" />
                  <h2 className="text-lg font-extrabold text-foreground">
                    Parcours personnalisé
                  </h2>
                </div>
                <p className="text-xs text-muted-foreground">
                  {learningPath?.summary ??
                    'Génère une feuille de route ordonnée selon tes acquis, difficultés et abonnements.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Input
                  type="text"
                  value={goalInput}
                  onChange={(e) => setGoalInput(e.target.value)}
                  placeholder={state?.user?.goal ?? 'Ex. Maîtriser React et TypeScript'}
                  className="h-9 w-56 px-3 rounded-xl border-input text-xs"
                />
                <Button
                  type="button"
                  variant="outline"
                  disabled={generatingPath}
                  onClick={() => void handleGeneratePath(false)}
                  className="h-9 px-3 rounded-xl border-input text-xs font-bold cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
                  Recalculer
                </Button>
                <Button
                  type="button"
                  disabled={generatingPath}
                  onClick={() => void handleGeneratePath(true)}
                  className="h-9 px-4 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
                >
                  {generatingPath ? (
                    <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5 mr-1.5 text-[#FF5218]" />
                  )}
                  Personnaliser (IA)
                </Button>
              </div>
            </div>

            {learningPath && (
              <>
                <div className="flex items-center gap-3">
                  <Progress
                    value={pathPct}
                    className="flex-1 max-w-sm"
                    trackClassName="h-2 bg-muted"
                    indicatorClassName="bg-[#FF5218]"
                  />
                  <span className="text-xs font-mono font-bold text-foreground tabular-nums">
                    {doneStepsCount}/{totalStepsCount} étapes validées ({pathPct}%)
                  </span>
                </div>

                <div className="space-y-2.5">
                  {learningPath.steps.map((step) => (
                    <div
                      key={step.id}
                      className="rounded-xl border border-border bg-background p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <button
                          type="button"
                          onClick={() => void handleToggleStepStatus(step)}
                          aria-label={`Changer le statut de ${step.title}`}
                          className={`mt-0.5 px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase shrink-0 cursor-pointer ${
                            step.status === 'done'
                              ? 'bg-[#ECFDF5] text-[#065F46]'
                              : step.status === 'in_progress'
                                ? 'bg-[#FFEFE8] text-[#D94312]'
                                : 'bg-white border border-input text-muted-foreground'
                          }`}
                        >
                          {step.status === 'done'
                            ? 'Fait'
                            : step.status === 'in_progress'
                              ? 'En cours'
                              : `Étape ${step.order}`}
                        </button>
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-foreground">
                            {step.title}
                          </p>
                          <p className="text-xs text-muted-foreground mt-0.5">{step.reason}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className="text-[11px] font-mono text-muted-foreground tabular-nums">
                          ~{step.estimatedMinutes} min · {step.priority}
                        </span>
                        <Link
                          href={step.href}
                          className="inline-flex items-center gap-1 px-3 h-8 rounded-lg bg-white border border-input hover:border-[#141413] text-xs font-bold text-foreground"
                        >
                          Ouvrir
                          <ArrowRight className="w-3.5 h-3.5" />
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </CardContent>
        </Card>

        {/* Subscription-Aware Recommendations */}
        <div className="space-y-3">
          <h2 className="text-base font-extrabold text-foreground">
            Recommandations ciblées ({recommendations.length})
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {recommendations.map((rec) => (
              <Card
                key={rec.id}
                className="rounded-2xl border border-border bg-white ring-0 py-0 shadow-none"
              >
                <CardContent className="p-4 flex flex-col justify-between h-full space-y-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#FF5218]">
                        {rec.kind}
                      </span>
                      <span className="text-[11px] font-mono font-bold text-foreground tabular-nums">
                        +{rec.impactXp} XP
                      </span>
                    </div>
                    <h3 className="text-sm font-extrabold text-foreground">{rec.title}</h3>
                    <p className="text-[11px] text-muted-foreground">{rec.subtitle}</p>
                    <p className="text-xs text-[#3D3B37] leading-relaxed">{rec.reason}</p>
                  </div>
                  <Link
                    href={rec.href}
                    className="inline-flex items-center justify-center gap-1.5 h-9 rounded-xl bg-background border border-border hover:border-[#FF5218] text-xs font-bold text-foreground"
                  >
                    <span>Continuer</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </div>
    </LearnerShell>
  );
}
