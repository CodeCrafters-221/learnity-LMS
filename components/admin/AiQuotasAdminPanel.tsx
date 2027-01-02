'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Coins,
  Crown,
  Gauge,
  Loader2,
  Lock,
  Power,
  RefreshCw,
  RotateCcw,
  Save,
  Shield,
  Sparkles,
  User as UserIcon,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { useConvexAuth, useMutation, useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { useAppState } from '@/components/providers/AppProvider';
import { isConvexAuthConfigured } from '@/lib/convex/config';
import { isAdminRole } from '@/lib/core/rbac';
import {
  DEFAULT_AI_QUOTA_CONFIG,
  type AiQuotaAdminConfig,
  type AiQuotaTier,
  type AiTierQuotaLimits,
} from '@/lib/core/ai-quota';
import {
  formatCompactNumber,
  formatUsdFromMicroUsd,
  getTierDisplayLabel,
} from '@/lib/client/ai-quota-ui';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { Switch } from '@/components/ui/switch';

interface TierUsageStats {
  usersActive: number;
  requestsUsed: number;
  tokensUsed: number;
  estimatedCostMicroUsd: number;
}

interface RecentUsageEvent {
  id: string;
  userName: string;
  tier: AiQuotaTier;
  feature: string;
  provider: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  estimatedCostMicroUsd: number;
  status: string;
  durationMs: number;
  createdAt: number;
}

interface AdminQuotasPayload {
  config: AiQuotaAdminConfig;
  defaults: AiQuotaAdminConfig;
  stats: {
    dateKey: string;
    monthKey: string;
    totalRequestsToday: number;
    totalTokensToday: number;
    totalCostMicroUsdToday: number;
    activeReservations: number;
    byTier: Record<AiQuotaTier, TierUsageStats>;
    recentEvents: RecentUsageEvent[];
  };
  error?: string;
}

const BUDGET_PRESETS_USD = [0, 5, 10, 25, 50, 100];

function cloneConfig(cfg: AiQuotaAdminConfig): AiQuotaAdminConfig {
  return {
    tiers: {
      free: { ...cfg.tiers.free },
      premium: { ...cfg.tiers.premium },
      instructor: { ...cfg.tiers.instructor },
      admin: { ...cfg.tiers.admin },
    },
    aiKillSwitch: cfg.aiKillSwitch,
    globalDailyBudgetMicroUsd: cfg.globalDailyBudgetMicroUsd,
    updatedAt: cfg.updatedAt,
    updatedBy: cfg.updatedBy,
  };
}

function areConfigsEqual(a: AiQuotaAdminConfig, b: AiQuotaAdminConfig): boolean {
  if (a.aiKillSwitch !== b.aiKillSwitch) return false;
  if (a.globalDailyBudgetMicroUsd !== b.globalDailyBudgetMicroUsd) return false;
  const tiers: AiQuotaTier[] = ['free', 'premium', 'instructor', 'admin'];
  for (const tier of tiers) {
    const la = a.tiers[tier];
    const lb = b.tiers[tier];
    if (
      la.requestsPerDay !== lb.requestsPerDay ||
      la.tokensPerDay !== lb.tokensPerDay ||
      la.tokensPerMonth !== lb.tokensPerMonth ||
      la.rateLimitPerMinute !== lb.rateLimitPerMinute ||
      la.maxConcurrency !== lb.maxConcurrency ||
      la.maxPromptChars !== lb.maxPromptChars ||
      la.maxOutputTokens !== lb.maxOutputTokens ||
      la.liveAudioSecPerDay !== lb.liveAudioSecPerDay
    ) {
      return false;
    }
  }
  return true;
}

function validateConfig(cfg: AiQuotaAdminConfig): string[] {
  const errors: string[] = [];
  const tierLabels: Record<AiQuotaTier, string> = {
    free: 'Non-abonnés (Gratuit)',
    premium: 'Abonnés (Premium)',
    instructor: 'Formateurs',
    admin: 'Administrateurs',
  };

  if (
    !Number.isFinite(cfg.globalDailyBudgetMicroUsd) ||
    cfg.globalDailyBudgetMicroUsd < 0 ||
    cfg.globalDailyBudgetMicroUsd > 1_000_000_000
  ) {
    errors.push('Le budget journalier global doit être compris entre 0 $ et 1 000 $.');
  }

  for (const tier of ['free', 'premium', 'instructor', 'admin'] as AiQuotaTier[]) {
    const l = cfg.tiers[tier];
    const label = tierLabels[tier];
    if (l.requestsPerDay < 0 || l.requestsPerDay > 10_000) {
      errors.push(`${label} : requêtes/jour doit être entre 0 et 10 000.`);
    }
    if (l.tokensPerDay < 0 || l.tokensPerDay > 50_000_000) {
      errors.push(`${label} : tokens/jour doit être entre 0 et 50 000 000.`);
    }
    if (l.tokensPerMonth < 0 || l.tokensPerMonth > 500_000_000) {
      errors.push(`${label} : tokens/mois doit être entre 0 et 500 000 000.`);
    }
    if (l.tokensPerMonth < l.tokensPerDay) {
      errors.push(
        `${label} : le plafond mensuel de tokens doit être supérieur ou égal au plafond journalier.`
      );
    }
    if (l.rateLimitPerMinute < 1 || l.rateLimitPerMinute > 120) {
      errors.push(`${label} : limite/minute doit être entre 1 et 120.`);
    }
    if (l.maxConcurrency < 1 || l.maxConcurrency > 10) {
      errors.push(`${label} : concurrence max doit être entre 1 et 10.`);
    }
    if (l.maxPromptChars < 200 || l.maxPromptChars > 50_000) {
      errors.push(`${label} : taille max prompt doit être entre 200 et 50 000 caractères.`);
    }
    if (l.maxOutputTokens < 64 || l.maxOutputTokens > 16_384) {
      errors.push(`${label} : tokens max/réponse doit être entre 64 et 16 384.`);
    }
    if (l.liveAudioSecPerDay < 0 || l.liveAudioSecPerDay > 14_400) {
      errors.push(`${label} : Coach Live Audio doit être entre 0 et 240 min/jour.`);
    }
  }

  return errors;
}

interface TierQuotaCardProps {
  tier: AiQuotaTier;
  title: string;
  subtitle: string;
  badgeLabel: string;
  accent: 'neutral' | 'orange' | 'blue' | 'purple';
  limits: AiTierQuotaLimits;
  usage?: TierUsageStats;
  onChange: (patch: Partial<AiTierQuotaLimits>) => void;
}

function TierQuotaCard({
  tier,
  title,
  subtitle,
  badgeLabel,
  accent,
  limits,
  usage,
  onChange,
}: TierQuotaCardProps) {
  const accentStyles = {
    neutral: {
      border: 'border-border',
      badge: 'bg-muted text-muted-foreground',
      iconBg: 'bg-muted text-foreground',
      Icon: UserIcon,
    },
    orange: {
      border: 'border-[#FF5218]/35',
      badge: 'bg-[#FF5218]/15 text-[#FF5218]',
      iconBg: 'bg-[#FF5218]/15 text-[#FF5218]',
      Icon: Crown,
    },
    blue: {
      border: 'border-sky-500/30',
      badge: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
      iconBg: 'bg-sky-500/15 text-sky-600 dark:text-sky-300',
      Icon: Users,
    },
    purple: {
      border: 'border-violet-500/30',
      badge: 'bg-violet-500/15 text-violet-700 dark:text-violet-300',
      iconBg: 'bg-violet-500/15 text-violet-600 dark:text-violet-300',
      Icon: Shield,
    },
  }[accent];

  const TierIcon = accentStyles.Icon;
  const liveMinutes = Math.round(limits.liveAudioSecPerDay / 60);

  const handleIntChange = (field: keyof AiTierQuotaLimits, raw: string) => {
    const parsed = Number.parseInt(raw, 10);
    onChange({ [field]: Number.isFinite(parsed) && parsed >= 0 ? parsed : 0 });
  };

  return (
    <Card className={`rounded-2xl border bg-card shadow-none ${accentStyles.border}`}>
      <CardHeader className="pb-4 border-b border-border">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${accentStyles.iconBg}`}
            >
              <TierIcon className="w-4 h-4" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle className="text-base font-extrabold text-foreground">
                  {title}
                </CardTitle>
                <Badge variant="secondary" className={`text-[10px] font-bold ${accentStyles.badge}`}>
                  {badgeLabel}
                </Badge>
              </div>
              <CardDescription className="text-xs mt-0.5">{subtitle}</CardDescription>
            </div>
          </div>

          {usage && (
            <div className="text-right shrink-0">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Aujourd&apos;hui
              </p>
              <p className="text-xs font-mono font-bold tabular-nums text-foreground">
                {usage.requestsUsed} req. · {formatCompactNumber(usage.tokensUsed)} tok.
              </p>
              <p className="text-[10px] font-mono tabular-nums text-muted-foreground">
                {usage.usersActive} actif{usage.usersActive > 1 ? 's' : ''} ·{' '}
                {formatUsdFromMicroUsd(usage.estimatedCostMicroUsd)}
              </p>
            </div>
          )}
        </div>
      </CardHeader>

      <CardContent className="p-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label htmlFor={`quota-${tier}-req-day`} className="text-xs font-bold text-foreground">
              Requêtes / jour
            </Label>
            <div className="relative">
              <Input
                id={`quota-${tier}-req-day`}
                type="number"
                min={0}
                max={10000}
                value={limits.requestsPerDay}
                onChange={(e) => handleIntChange('requestsPerDay', e.target.value)}
                className="h-10 rounded-xl font-mono pr-14"
              />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-muted-foreground">
                req./j
              </span>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor={`quota-${tier}-rpm`} className="text-xs font-bold text-foreground">
              Limite / minute
            </Label>
            <div className="relative">
              <Input
                id={`quota-${tier}-rpm`}
                type="number"
                min={1}
                max={120}
                value={limits.rateLimitPerMinute}
                onChange={(e) => handleIntChange('rateLimitPerMinute', e.target.value)}
                className="h-10 rounded-xl font-mono pr-16"
              />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-muted-foreground">
                req./min
              </span>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor={`quota-${tier}-tok-day`} className="text-xs font-bold text-foreground">
              Tokens / jour
            </Label>
            <div className="relative">
              <Input
                id={`quota-${tier}-tok-day`}
                type="number"
                min={0}
                max={50000000}
                step={1000}
                value={limits.tokensPerDay}
                onChange={(e) => handleIntChange('tokensPerDay', e.target.value)}
                className="h-10 rounded-xl font-mono pr-16"
              />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-muted-foreground">
                tok./j
              </span>
            </div>
            <p className="text-[10px] text-muted-foreground font-mono">
              ≈ {formatCompactNumber(limits.tokensPerDay)} tokens / jour
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor={`quota-${tier}-tok-month`} className="text-xs font-bold text-foreground">
              Tokens / mois
            </Label>
            <div className="relative">
              <Input
                id={`quota-${tier}-tok-month`}
                type="number"
                min={0}
                max={500000000}
                step={10000}
                value={limits.tokensPerMonth}
                onChange={(e) => handleIntChange('tokensPerMonth', e.target.value)}
                className={`h-10 rounded-xl font-mono pr-16 ${
                  limits.tokensPerMonth < limits.tokensPerDay ? 'border-destructive' : ''
                }`}
              />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-muted-foreground">
                tok./mois
              </span>
            </div>
            <p className="text-[10px] text-muted-foreground font-mono">
              ≈ {formatCompactNumber(limits.tokensPerMonth)} tokens / mois
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor={`quota-${tier}-conc`} className="text-xs font-bold text-foreground">
              Concurrence max
            </Label>
            <div className="relative">
              <Input
                id={`quota-${tier}-conc`}
                type="number"
                min={1}
                max={10}
                value={limits.maxConcurrency}
                onChange={(e) => handleIntChange('maxConcurrency', e.target.value)}
                className="h-10 rounded-xl font-mono pr-16"
              />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-muted-foreground">
                flux
              </span>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor={`quota-${tier}-prompt`} className="text-xs font-bold text-foreground">
              Taille max prompt
            </Label>
            <div className="relative">
              <Input
                id={`quota-${tier}-prompt`}
                type="number"
                min={200}
                max={50000}
                step={200}
                value={limits.maxPromptChars}
                onChange={(e) => handleIntChange('maxPromptChars', e.target.value)}
                className="h-10 rounded-xl font-mono pr-14"
              />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-muted-foreground">
                car.
              </span>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor={`quota-${tier}-output`} className="text-xs font-bold text-foreground">
              Tokens max / réponse
            </Label>
            <div className="relative">
              <Input
                id={`quota-${tier}-output`}
                type="number"
                min={64}
                max={16384}
                step={64}
                value={limits.maxOutputTokens}
                onChange={(e) => handleIntChange('maxOutputTokens', e.target.value)}
                className="h-10 rounded-xl font-mono pr-16"
              />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-muted-foreground">
                tokens
              </span>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor={`quota-${tier}-live`} className="text-xs font-bold text-foreground">
              Coach Live Audio / jour
            </Label>
            <div className="relative">
              <Input
                id={`quota-${tier}-live`}
                type="number"
                min={0}
                max={240}
                value={liveMinutes}
                onChange={(e) => {
                  const mins = Number.parseInt(e.target.value, 10);
                  const safeMins = Number.isFinite(mins) && mins >= 0 ? Math.min(240, mins) : 0;
                  onChange({ liveAudioSecPerDay: safeMins * 60 });
                }}
                className="h-10 rounded-xl font-mono pr-16"
              />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-muted-foreground">
                min/j
              </span>
            </div>
            <p className="text-[10px] text-muted-foreground font-mono">
              {limits.liveAudioSecPerDay.toLocaleString('fr-FR')} secondes / jour
            </p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

export function AiQuotasAdminPanel() {
  const { state } = useAppState();
  const convexAuth = isConvexAuthConfigured();
  const { isAuthenticated: isConvexAuthenticated } = useConvexAuth();

  const convexMe = useQuery(
    api.users.me,
    convexAuth && isConvexAuthenticated ? {} : 'skip'
  );

  const isAdmin = convexAuth
    ? convexMe?.roleName === 'Admin' || convexMe?.roleName === 'SuperAdmin'
    : isAdminRole(state?.user?.role);

  const authResolved = convexAuth
    ? !isConvexAuthenticated || convexMe !== undefined
    : state !== null;

  const convexPayload = useQuery(
    api.aiQuotas.getAdminConfig,
    convexAuth && isConvexAuthenticated && isAdmin ? {} : 'skip'
  ) as AdminQuotasPayload | undefined;

  const updateAdminConfigConvex = useMutation(api.aiQuotas.updateAdminConfig);
  const resetAdminConfigConvex = useMutation(api.aiQuotas.resetAdminConfig);

  const [restPayload, setRestPayload] = useState<AdminQuotasPayload | null>(null);
  const [restLoading, setRestLoading] = useState<boolean>(!convexAuth);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [showStaffTiers, setShowStaffTiers] = useState(false);
  const [showRecentEvents, setShowRecentEvents] = useState(false);

  const livePayload: AdminQuotasPayload | null = convexAuth
    ? (convexPayload ?? null)
    : restPayload;

  const [draft, setDraft] = useState<AiQuotaAdminConfig>(() =>
    cloneConfig(DEFAULT_AI_QUOTA_CONFIG)
  );
  const [budgetUsdInput, setBudgetUsdInput] = useState<string>(
    (DEFAULT_AI_QUOTA_CONFIG.globalDailyBudgetMicroUsd / 1_000_000).toFixed(2)
  );
  const [hydratedKey, setHydratedKey] = useState<string>('');

  const fetchRestPayload = useCallback(async (showToast = false) => {
    setRestLoading(true);
    try {
      const res = await fetch('/api/admin/ai-quotas', { cache: 'no-store' });
      const data = (await res.json().catch(() => null)) as AdminQuotasPayload | null;
      if (!res.ok || !data?.config) {
        toast.error(data?.error ?? 'Impossible de charger la configuration des quotas IA.');
        return;
      }
      setRestPayload(data);
      if (showToast) toast.success('Quotas IA et statistiques actualisés.');
    } catch {
      toast.error('Erreur réseau lors du chargement des quotas IA.');
    } finally {
      setRestLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!convexAuth && isAdmin) {
      void fetchRestPayload(false);
    }
  }, [convexAuth, isAdmin, fetchRestPayload]);

  // Hydrate draft whenever server config changes (initial load or saved update)
  useEffect(() => {
    if (!livePayload?.config) return;
    const key = `${livePayload.config.updatedAt ?? 0}:${JSON.stringify(livePayload.config.tiers)}:${livePayload.config.aiKillSwitch}:${livePayload.config.globalDailyBudgetMicroUsd}`;
    if (key === hydratedKey) return;
    setDraft(cloneConfig(livePayload.config));
    setBudgetUsdInput((livePayload.config.globalDailyBudgetMicroUsd / 1_000_000).toFixed(2));
    setHydratedKey(key);
  }, [livePayload, hydratedKey]);

  const validationErrors = useMemo(() => validateConfig(draft), [draft]);
  const isDirty = useMemo(() => {
    if (!livePayload?.config) return false;
    return !areConfigsEqual(draft, livePayload.config);
  }, [draft, livePayload]);

  const updateTier = (tier: AiQuotaTier, patch: Partial<AiTierQuotaLimits>) => {
    setDraft((prev) => ({
      ...prev,
      tiers: {
        ...prev.tiers,
        [tier]: {
          ...prev.tiers[tier],
          ...patch,
        },
      },
    }));
  };

  const handleBudgetUsdChange = (raw: string) => {
    setBudgetUsdInput(raw);
    const parsed = Number.parseFloat(raw.replace(',', '.'));
    if (Number.isFinite(parsed) && parsed >= 0) {
      setDraft((prev) => ({
        ...prev,
        globalDailyBudgetMicroUsd: Math.round(parsed * 1_000_000),
      }));
    }
  };

  const handleSave = async () => {
    if (validationErrors.length > 0) {
      toast.error(validationErrors[0]);
      return;
    }

    setSaving(true);
    try {
      const payload = {
        tiers: draft.tiers,
        aiKillSwitch: draft.aiKillSwitch,
        globalDailyBudgetMicroUsd: draft.globalDailyBudgetMicroUsd,
      };

      if (convexAuth) {
        await updateAdminConfigConvex(payload);
        toast.success('Configuration des quotas IA enregistrée.');
      } else {
        const res = await fetch('/api/admin/ai-quotas', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = (await res.json().catch(() => null)) as AdminQuotasPayload | null;
        if (!res.ok || !data?.config) {
          toast.error(data?.error ?? 'Échec de l’enregistrement des quotas IA.');
          return;
        }
        setRestPayload(data);
        toast.success('Configuration des quotas IA enregistrée.');
      }
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Erreur lors de l’enregistrement des quotas IA.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefaults = async () => {
    setResetting(true);
    try {
      if (convexAuth) {
        await resetAdminConfigConvex({});
        toast.success('Quotas IA réinitialisés aux valeurs par défaut.');
      } else {
        const res = await fetch('/api/admin/ai-quotas', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'reset_defaults' }),
        });
        const data = (await res.json().catch(() => null)) as AdminQuotasPayload | null;
        if (!res.ok || !data?.config) {
          toast.error(data?.error ?? 'Réinitialisation impossible.');
          return;
        }
        setRestPayload(data);
        toast.success('Quotas IA réinitialisés aux valeurs par défaut.');
      }
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Impossible de réinitialiser les quotas IA.'
      );
    } finally {
      setResetting(false);
    }
  };

  if (!authResolved) {
    return (
      <div className="rounded-2xl border border-border bg-card p-8 flex items-center justify-center gap-2 text-xs text-muted-foreground">
        <Loader2 className="w-4 h-4 animate-spin text-[#FF5218]" />
        Vérification des droits administrateur…
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <Card className="rounded-2xl border border-border bg-card shadow-none">
        <CardContent className="p-8 flex flex-col items-center justify-center text-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-muted flex items-center justify-center text-muted-foreground">
            <Lock className="w-5 h-5" />
          </div>
          <div className="space-y-1 max-w-md">
            <h2 className="text-base font-extrabold text-foreground">
              Accès réservé aux administrateurs
            </h2>
            <p className="text-xs text-muted-foreground leading-relaxed">
              La configuration des quotas IA, du budget journalier et du coupe-circuit global est réservée aux rôles <strong>Admin</strong> et <strong>SuperAdmin</strong>.
            </p>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (!livePayload && (convexAuth || restLoading)) {
    return (
      <div className="rounded-2xl border border-border bg-card p-8 flex items-center justify-center gap-2 text-xs text-muted-foreground">
        <Loader2 className="w-4 h-4 animate-spin text-[#FF5218]" />
        Chargement des quotas IA et de la consommation du jour…
      </div>
    );
  }

  const stats = livePayload?.stats;
  const freeStats = stats?.byTier.free;
  const premiumStats = stats?.byTier.premium;
  const totalCostMicroUsd = stats?.totalCostMicroUsdToday ?? 0;
  const budgetMicroUsd = draft.globalDailyBudgetMicroUsd;
  const budgetPct =
    budgetMicroUsd > 0
      ? Math.min(100, Math.round((totalCostMicroUsd / budgetMicroUsd) * 100))
      : 0;
  const budgetBarTone =
    budgetPct >= 100
      ? 'bg-destructive'
      : budgetPct >= 80
        ? 'bg-amber-500'
        : 'bg-emerald-500';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Gauge className="w-5 h-5 text-[#FF5218]" />
            <h2 className="text-lg font-extrabold tracking-tight text-foreground">
              Quotas IA &amp; Gouvernance des coûts
            </h2>
            {draft.aiKillSwitch && (
              <Badge variant="destructive" className="text-[10px] font-bold">
                IA suspendue
              </Badge>
            )}
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            Pilote en temps réel les limites IA des <strong>Non-abonnés (Gratuit)</strong>, des{' '}
            <strong>Abonnés (Premium)</strong>, de l&apos;équipe et du budget journalier global.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          {!convexAuth && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={restLoading}
              onClick={() => void fetchRestPayload(true)}
              className="h-9 px-3 rounded-xl border-border bg-card text-xs font-semibold cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${restLoading ? 'animate-spin' : ''}`} />
              Actualiser
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={resetting || saving}
            onClick={() => void handleResetDefaults()}
            className="h-9 px-3 rounded-xl border-border bg-card text-xs font-semibold cursor-pointer"
          >
            {resetting ? (
              <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
            ) : (
              <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
            )}
            Réinitialiser par défaut
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={saving || resetting || validationErrors.length > 0 || !isDirty}
            onClick={() => void handleSave()}
            className="h-9 px-4 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            {saving ? (
              <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
            ) : (
              <Save className="w-3.5 h-3.5 mr-1.5" />
            )}
            Enregistrer
          </Button>
        </div>
      </div>

      {/* Live Overview KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Card className="rounded-2xl border border-border bg-card shadow-none">
          <CardContent className="p-4 space-y-1.5">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Non-abonnés (aujourd&apos;hui)
              </p>
              <UserIcon className="w-4 h-4 text-muted-foreground" />
            </div>
            <p className="text-2xl font-extrabold font-mono tabular-nums text-foreground">
              {freeStats?.requestsUsed ?? 0}{' '}
              <span className="text-xs font-semibold text-muted-foreground">req.</span>
            </p>
            <p className="text-[11px] font-mono tabular-nums text-muted-foreground">
              {formatCompactNumber(freeStats?.tokensUsed ?? 0)} tokens ·{' '}
              {freeStats?.usersActive ?? 0} utilisateur{(freeStats?.usersActive ?? 0) > 1 ? 's' : ''}
            </p>
          </CardContent>
        </Card>

        <Card className="rounded-2xl border border-[#FF5218]/25 bg-card shadow-none">
          <CardContent className="p-4 space-y-1.5">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Abonnés (aujourd&apos;hui)
              </p>
              <Crown className="w-4 h-4 text-[#FF5218]" />
            </div>
            <p className="text-2xl font-extrabold font-mono tabular-nums text-foreground">
              {premiumStats?.requestsUsed ?? 0}{' '}
              <span className="text-xs font-semibold text-muted-foreground">req.</span>
            </p>
            <p className="text-[11px] font-mono tabular-nums text-muted-foreground">
              {formatCompactNumber(premiumStats?.tokensUsed ?? 0)} tokens ·{' '}
              {premiumStats?.usersActive ?? 0} abonné{(premiumStats?.usersActive ?? 0) > 1 ? 's' : ''}
            </p>
          </CardContent>
        </Card>

        <Card className="rounded-2xl border border-border bg-card shadow-none">
          <CardContent className="p-4 space-y-1.5">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Total plateforme
              </p>
              <Activity className="w-4 h-4 text-[#FF5218]" />
            </div>
            <p className="text-2xl font-extrabold font-mono tabular-nums text-foreground">
              {stats?.totalRequestsToday ?? 0}{' '}
              <span className="text-xs font-semibold text-muted-foreground">req.</span>
            </p>
            <p className="text-[11px] font-mono tabular-nums text-muted-foreground">
              {formatCompactNumber(stats?.totalTokensToday ?? 0)} tokens ·{' '}
              {stats?.activeReservations ?? 0} flux en cours
            </p>
          </CardContent>
        </Card>

        <Card className="rounded-2xl border border-border bg-card shadow-none">
          <CardContent className="p-4 space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Coût estimé vs Budget
              </p>
              <Coins className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-2xl font-extrabold font-mono tabular-nums text-foreground">
                {formatUsdFromMicroUsd(totalCostMicroUsd)}
              </p>
              <span className="text-xs font-mono tabular-nums text-muted-foreground">
                / {budgetMicroUsd > 0 ? formatUsdFromMicroUsd(budgetMicroUsd) : 'Illimité'}
              </span>
            </div>
            {budgetMicroUsd > 0 && (
              <Progress
                value={budgetPct}
                trackClassName="h-1.5 bg-muted"
                indicatorClassName={budgetBarTone}
              />
            )}
          </CardContent>
        </Card>
      </div>

      {/* Validation feedback */}
      {validationErrors.length > 0 && (
        <div
          role="alert"
          className="rounded-2xl border border-destructive/40 bg-destructive/10 p-4 space-y-1 text-xs text-destructive"
        >
          <div className="flex items-center gap-2 font-bold">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>Certaines valeurs doivent être corrigées avant l&apos;enregistrement :</span>
          </div>
          <ul className="list-disc pl-6 space-y-0.5">
            {validationErrors.map((err) => (
              <li key={err}>{err}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Global Controls: Kill-Switch & Daily Budget */}
      <Card
        className={`rounded-2xl border bg-card shadow-none ${
          draft.aiKillSwitch ? 'border-destructive/60' : 'border-border'
        }`}
      >
        <CardContent className="p-5 grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="flex items-start justify-between gap-4 lg:pr-6 lg:border-r lg:border-border">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Power
                  className={`w-4 h-4 ${
                    draft.aiKillSwitch ? 'text-destructive' : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                />
                <Label className="text-sm font-bold text-foreground">
                  Coupe-circuit IA global (Kill-switch)
                </Label>
                <Badge
                  variant="secondary"
                  className={
                    draft.aiKillSwitch
                      ? 'bg-destructive/15 text-destructive text-[10px]'
                      : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px]'
                  }
                >
                  {draft.aiKillSwitch ? 'IA suspendue' : 'IA active'}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Bloque immédiatement toutes les requêtes IA de la plateforme (Tuteur, Assistant Code, Coach Live, générateurs) en cas d&apos;incident ou de pic de coûts.
              </p>
            </div>
            <Switch
              checked={draft.aiKillSwitch}
              onCheckedChange={(checked) =>
                setDraft((prev) => ({ ...prev, aiKillSwitch: Boolean(checked) }))
              }
              aria-label="Activer le coupe-circuit IA global"
            />
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="global-daily-budget" className="text-sm font-bold text-foreground">
                Budget journalier global (USD)
              </Label>
              <span className="text-[11px] text-muted-foreground font-mono">
                0 = sans plafond
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-36">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-mono text-muted-foreground">
                  $
                </span>
                <Input
                  id="global-daily-budget"
                  type="number"
                  min={0}
                  max={1000}
                  step={0.5}
                  value={budgetUsdInput}
                  onChange={(e) => handleBudgetUsdChange(e.target.value)}
                  className="h-10 rounded-xl font-mono pl-7"
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {BUDGET_PRESETS_USD.map((preset) => {
                  const presetMicro = preset * 1_000_000;
                  const active = draft.globalDailyBudgetMicroUsd === presetMicro;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        setBudgetUsdInput(preset.toFixed(2));
                        setDraft((prev) => ({
                          ...prev,
                          globalDailyBudgetMicroUsd: presetMicro,
                        }));
                      }}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer border transition-colors ${
                        active
                          ? 'bg-[#FF5218] text-white border-[#FF5218]'
                          : 'bg-muted text-muted-foreground border-border hover:text-foreground'
                      }`}
                    >
                      {preset === 0 ? 'Illimité' : `$${preset}`}
                    </button>
                  );
                })}
              </div>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Lorsque le coût estimé du jour atteint ce seuil, les nouvelles requêtes IA sont mises en pause jusqu&apos;à minuit UTC.
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Primary Side-by-Side Cards: Free vs Premium */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <TierQuotaCard
          tier="free"
          title="Non-abonnés (Gratuit)"
          subtitle="Apprenants sans abonnement actif ou abonnement expiré."
          badgeLabel="Free"
          accent="neutral"
          limits={draft.tiers.free}
          usage={stats?.byTier.free}
          onChange={(patch) => updateTier('free', patch)}
        />

        <TierQuotaCard
          tier="premium"
          title="Abonnés (Premium)"
          subtitle="Apprenants disposant d'un abonnement actif ou en période de grâce."
          badgeLabel="Premium"
          accent="orange"
          limits={draft.tiers.premium}
          usage={stats?.byTier.premium}
          onChange={(patch) => updateTier('premium', patch)}
        />
      </div>

      {/* Expandable Staff Tiers: Instructors & Admins */}
      <div className="rounded-2xl border border-border bg-card overflow-hidden">
        <button
          type="button"
          onClick={() => setShowStaffTiers((v) => !v)}
          className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-muted/40 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2.5">
            <Shield className="w-4 h-4 text-[#FF5218]" />
            <div>
              <p className="text-sm font-extrabold text-foreground">
                Quotas Formateurs &amp; Administrateurs
              </p>
              <p className="text-xs text-muted-foreground">
                Personnalise les limites des comptes équipe (générateurs de quiz, blog IA, import PDF, tuteur).
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground shrink-0">
            <span>{showStaffTiers ? 'Masquer' : 'Afficher'}</span>
            {showStaffTiers ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
          </div>
        </button>

        {showStaffTiers && (
          <div className="p-5 pt-0 grid grid-cols-1 xl:grid-cols-2 gap-5 border-t border-border">
            <div className="pt-5">
              <TierQuotaCard
                tier="instructor"
                title="Formateurs"
                subtitle="Rôle Formateur (création de cours, quiz IA, assistance)."
                badgeLabel="Instructor"
                accent="blue"
                limits={draft.tiers.instructor}
                usage={stats?.byTier.instructor}
                onChange={(patch) => updateTier('instructor', patch)}
              />
            </div>
            <div className="pt-5">
              <TierQuotaCard
                tier="admin"
                title="Administrateurs"
                subtitle="Rôles Admin et SuperAdmin (opérations plateforme et imports PDF)."
                badgeLabel="Admin"
                accent="purple"
                limits={draft.tiers.admin}
                usage={stats?.byTier.admin}
                onChange={(patch) => updateTier('admin', patch)}
              />
            </div>
          </div>
        )}
      </div>

      {/* Expandable Recent AI Usage Events */}
      {stats && stats.recentEvents.length > 0 && (
        <div className="rounded-2xl border border-border bg-card overflow-hidden">
          <button
            type="button"
            onClick={() => setShowRecentEvents((v) => !v)}
            className="w-full px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-muted/40 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#FF5218]" />
              <span className="text-xs font-bold text-foreground">
                Activité IA récente ({stats.recentEvents.length} derniers appels)
              </span>
            </div>
            {showRecentEvents ? (
              <ChevronUp className="w-4 h-4 text-muted-foreground" />
            ) : (
              <ChevronDown className="w-4 h-4 text-muted-foreground" />
            )}
          </button>

          {showRecentEvents && (
            <div className="border-t border-border overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-muted/40 text-muted-foreground text-[11px]">
                  <tr>
                    <th className="text-left font-semibold px-4 py-2.5">Utilisateur</th>
                    <th className="text-left font-semibold px-4 py-2.5">Segment</th>
                    <th className="text-left font-semibold px-4 py-2.5">Fonction</th>
                    <th className="text-left font-semibold px-4 py-2.5">Modèle</th>
                    <th className="text-right font-semibold px-4 py-2.5">Tokens (in/out)</th>
                    <th className="text-right font-semibold px-4 py-2.5">Coût est.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {stats.recentEvents.map((evt) => (
                    <tr key={evt.id} className="hover:bg-muted/20">
                      <td className="px-4 py-2.5 font-medium text-foreground">{evt.userName}</td>
                      <td className="px-4 py-2.5">
                        <Badge variant="secondary" className="text-[10px]">
                          {getTierDisplayLabel(evt.tier)}
                        </Badge>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-muted-foreground">
                        {evt.feature}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-muted-foreground">
                        {evt.model}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-foreground">
                        {evt.inputTokens.toLocaleString('fr-FR')} /{' '}
                        {evt.outputTokens.toLocaleString('fr-FR')}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-muted-foreground">
                        {formatUsdFromMicroUsd(evt.estimatedCostMicroUsd)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Footer Save Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-border">
        <div className="text-xs text-muted-foreground">
          {livePayload?.config.updatedAt ? (
            <span>
              Dernière mise à jour le{' '}
              <strong>
                {new Date(livePayload.config.updatedAt).toLocaleString('fr-FR', {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </strong>
              {livePayload.config.updatedBy ? ` par ${livePayload.config.updatedBy}` : ''}.
            </span>
          ) : (
            <span>Configuration par défaut active (aucune surcharge enregistrée).</span>
          )}
          {isDirty && (
            <span className="ml-2 inline-flex items-center px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-bold">
              Modifications non enregistrées
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={resetting || saving}
            onClick={() => void handleResetDefaults()}
            className="h-9 px-3.5 rounded-xl border-border bg-card text-xs font-semibold cursor-pointer"
          >
            {resetting ? (
              <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
            ) : (
              <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
            )}
            Réinitialiser par défaut
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={saving || resetting || validationErrors.length > 0 || !isDirty}
            onClick={() => void handleSave()}
            className="h-9 px-5 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            {saving ? (
              <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
            ) : (
              <Save className="w-3.5 h-3.5 mr-1.5" />
            )}
            Enregistrer les quotas
          </Button>
        </div>
      </div>
    </div>
  );
}
