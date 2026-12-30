'use client';

import { useEffect, useState } from 'react';
import {
  Activity,
  Clock,
  Cpu,
  Headphones,
  Loader2,
  RefreshCw,
  RotateCcw,
  Save,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import type { LiveAdminConfig, LiveAdminStats } from '@/lib/live/types';

interface LiveConfigApiResponse {
  config: LiveAdminConfig;
  stats: LiveAdminStats;
  defaults: LiveAdminConfig;
  error?: string;
}

const DAILY_PRESET_MINUTES = [5, 9, 15, 30];
const DURATION_PRESET_MINUTES = [3, 5, 9, 10];

export function LiveAiConfigPanel() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [stats, setStats] = useState<LiveAdminStats | null>(null);
  const [meta, setMeta] = useState<{ updatedAt?: number; updatedBy?: string }>({});

  const [duplexEnabled, setDuplexEnabled] = useState(true);
  const [dailyQuotaMin, setDailyQuotaMin] = useState(9);
  const [maxDurationMin, setMaxDurationMin] = useState(9);
  const [maxConcurrentSessions, setMaxConcurrentSessions] = useState(1);
  const [duplexUpstreamModel, setDuplexUpstreamModel] = useState('gemini-live-duplex-1');
  const [standardUpstreamModel, setStandardUpstreamModel] = useState('gemini-live-1');

  const hydrateFromResponse = (data: LiveConfigApiResponse) => {
    const cfg = data.config;
    setDuplexEnabled(cfg.duplexEnabled);
    setDailyQuotaMin(Math.max(1, Math.round(cfg.dailyQuotaSec / 60)));
    setMaxDurationMin(Math.max(1, Math.round(cfg.maxDurationSec / 60)));
    setMaxConcurrentSessions(cfg.maxConcurrentSessions);
    setDuplexUpstreamModel(cfg.duplexUpstreamModel);
    setStandardUpstreamModel(cfg.standardUpstreamModel);
    setStats(data.stats);
    setMeta({ updatedAt: cfg.updatedAt, updatedBy: cfg.updatedBy });
  };

  useEffect(() => {
    let cancelled = false;
    fetch('/api/admin/live-config', { cache: 'no-store' })
      .then(async (res) => {
        const data = (await res.json().catch(() => null)) as LiveConfigApiResponse | null;
        if (cancelled) return;
        if (!res.ok || !data?.config) {
          toast.error(data?.error ?? 'Impossible de charger la configuration Coach Live IA.');
          return;
        }
        hydrateFromResponse(data);
      })
      .catch(() => {
        if (!cancelled) toast.error('Erreur réseau lors du chargement de la configuration.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const handleRefresh = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/live-config', { cache: 'no-store' });
      const data = (await res.json().catch(() => null)) as LiveConfigApiResponse | null;
      if (res.ok && data?.config) {
        hydrateFromResponse(data);
        toast.success('Statistiques et configuration actualisées.');
      } else {
        toast.error(data?.error ?? 'Actualisation impossible.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    const clampedDailyMin = Math.max(1, Math.min(1440, Math.round(dailyQuotaMin)));
    const clampedDurationMin = Math.max(
      1,
      Math.min(clampedDailyMin, Math.min(60, Math.round(maxDurationMin)))
    );
    const clampedSlots = Math.max(1, Math.min(100, Math.round(maxConcurrentSessions)));

    setSaving(true);
    try {
      const res = await fetch('/api/admin/live-config', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          duplexEnabled,
          dailyQuotaSec: clampedDailyMin * 60,
          maxDurationSec: clampedDurationMin * 60,
          maxConcurrentSessions: clampedSlots,
          duplexUpstreamModel: duplexUpstreamModel.trim(),
          standardUpstreamModel: standardUpstreamModel.trim(),
        }),
      });
      const data = (await res.json().catch(() => null)) as LiveConfigApiResponse | null;
      if (!res.ok || !data?.config) {
        toast.error(data?.error ?? 'Échec de l’enregistrement.');
        return;
      }
      hydrateFromResponse(data);
      toast.success('Configuration du Coach Live IA enregistrée.');
    } catch {
      toast.error('Erreur réseau lors de l’enregistrement.');
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefaults = async () => {
    setResetting(true);
    try {
      const res = await fetch('/api/admin/live-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reset_defaults' }),
      });
      const data = (await res.json().catch(() => null)) as LiveConfigApiResponse | null;
      if (!res.ok || !data?.config) {
        toast.error(data?.error ?? 'Réinitialisation impossible.');
        return;
      }
      hydrateFromResponse(data);
      toast.success('Valeurs par défaut restaurées.');
    } finally {
      setResetting(false);
    }
  };

  if (loading && !stats) {
    return (
      <div className="rounded-2xl border border-border bg-card p-8 flex items-center justify-center gap-2 text-xs text-muted-foreground">
        <Loader2 className="w-4 h-4 animate-spin text-[#FF5218]" />
        Chargement de la configuration Coach Live IA…
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & Runtime Metrics */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Headphones className="w-5 h-5 text-[#FF5218]" />
            <h2 className="text-lg font-extrabold tracking-tight text-foreground">
              Configuration du Coach Live IA (Gemini Live)
            </h2>
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            Pilote en temps réel les quotas quotidiens, la durée max des sessions, la concurrence Duplex et les modèles Gemini Live sans redéployer.
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={loading}
          onClick={() => void handleRefresh()}
          className="h-9 px-3 rounded-xl border-border bg-card text-xs font-semibold cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
          Actualiser
        </Button>
      </div>

      {/* Live Telemetry Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="rounded-2xl border border-border bg-card shadow-none">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Slots Duplex actifs
              </p>
              <p className="text-2xl font-extrabold font-mono tabular-nums text-foreground mt-1">
                {stats?.activeDuplexLeases ?? 0} / {maxConcurrentSessions}
              </p>
            </div>
            <Activity className="w-5 h-5 text-[#FF5218]" />
          </CardContent>
        </Card>

        <Card className="rounded-2xl border border-border bg-card shadow-none">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                File d’attente Duplex
              </p>
              <p className="text-2xl font-extrabold font-mono tabular-nums text-foreground mt-1">
                {stats?.queueLength ?? 0}
              </p>
            </div>
            <Users className="w-5 h-5 text-muted-foreground" />
          </CardContent>
        </Card>

        <Card className="rounded-2xl border border-border bg-card shadow-none">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Plafond / Apprenant
              </p>
              <p className="text-2xl font-extrabold font-mono tabular-nums text-foreground mt-1">
                {dailyQuotaMin} min/j
              </p>
            </div>
            <Clock className="w-5 h-5 text-muted-foreground" />
          </CardContent>
        </Card>
      </div>

      {/* Main Configuration Form */}
      <Card className="rounded-2xl border border-border bg-card shadow-none">
        <CardContent className="p-6 space-y-6">
          {/* Global Duplex Kill-Switch */}
          <div className="flex items-start justify-between gap-4 pb-5 border-b border-border">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Label className="text-sm font-bold text-foreground">
                  Autoriser Gemini Live Duplex (mode opt-in)
                </Label>
                <Badge
                  variant="secondary"
                  className={
                    duplexEnabled
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px]'
                      : 'bg-muted text-muted-foreground text-[10px]'
                  }
                >
                  {duplexEnabled ? 'Activé' : 'Désactivé (fallback Live 1)'}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                Si désactivé, toutes les demandes vocales basculent automatiquement sur le modèle standard <span className="font-mono">gemini-live-1</span>.
              </p>
            </div>
            <Switch
              checked={duplexEnabled}
              onCheckedChange={(checked) => setDuplexEnabled(Boolean(checked))}
              aria-label="Autoriser Gemini Live Duplex"
            />
          </div>

          {/* Quotas & Duration Grid */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="space-y-2">
              <Label htmlFor="live-daily-quota" className="text-xs font-bold text-foreground">
                Quota quotidien par utilisateur (minutes / jour)
              </Label>
              <Input
                id="live-daily-quota"
                type="number"
                min={1}
                max={1440}
                value={dailyQuotaMin}
                onChange={(e) => {
                  const val = Math.max(1, Number.parseInt(e.target.value || '1', 10) || 1);
                  setDailyQuotaMin(val);
                  if (maxDurationMin > val) setMaxDurationMin(val);
                }}
                className="h-10 rounded-xl font-mono"
              />
              <div className="flex flex-wrap gap-1.5">
                {DAILY_PRESET_MINUTES.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      setDailyQuotaMin(m);
                      if (maxDurationMin > m) setMaxDurationMin(m);
                    }}
                    className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold cursor-pointer border transition-colors ${
                      dailyQuotaMin === m
                        ? 'bg-[#FF5218] text-white border-[#FF5218]'
                        : 'bg-muted text-muted-foreground border-border hover:text-foreground'
                    }`}
                  >
                    {m} min
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-muted-foreground">
                Équivaut à <span className="font-mono font-semibold">{dailyQuotaMin * 60} s/jour</span> cumulés (Duplex + Live 1).
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="live-max-duration" className="text-xs font-bold text-foreground">
                Durée max d’une session (minutes)
              </Label>
              <Input
                id="live-max-duration"
                type="number"
                min={1}
                max={Math.min(60, dailyQuotaMin)}
                value={maxDurationMin}
                onChange={(e) => {
                  const val = Math.max(1, Number.parseInt(e.target.value || '1', 10) || 1);
                  setMaxDurationMin(Math.min(val, dailyQuotaMin));
                }}
                className="h-10 rounded-xl font-mono"
              />
              <div className="flex flex-wrap gap-1.5">
                {DURATION_PRESET_MINUTES.filter((m) => m <= dailyQuotaMin).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMaxDurationMin(m)}
                    className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold cursor-pointer border transition-colors ${
                      maxDurationMin === m
                        ? 'bg-[#FF5218] text-white border-[#FF5218]'
                        : 'bg-muted text-muted-foreground border-border hover:text-foreground'
                    }`}
                  >
                    {m} min
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-muted-foreground">
                Coupure automatique client + serveur après <span className="font-mono font-semibold">{maxDurationMin * 60} s</span>.
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="live-max-slots" className="text-xs font-bold text-foreground">
                Sessions Duplex simultanées (slots)
              </Label>
              <Input
                id="live-max-slots"
                type="number"
                min={1}
                max={100}
                value={maxConcurrentSessions}
                onChange={(e) =>
                  setMaxConcurrentSessions(
                    Math.max(1, Math.min(100, Number.parseInt(e.target.value || '1', 10) || 1))
                  )
                }
                className="h-10 rounded-xl font-mono"
              />
              <p className="text-[11px] text-muted-foreground">
                Laissez à <span className="font-mono font-semibold">1</span> en Free Tier Gemini. Au-delà, les apprenants entrent dans la file d’attente FIFO.
              </p>
            </div>
          </div>

          {/* Model IDs Configuration */}
          <div className="pt-5 border-t border-border space-y-4">
            <div className="flex items-center gap-2">
              <Cpu className="w-4 h-4 text-[#FF5218]" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
                Modèles Gemini Live utilisés côté serveur
              </h3>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="live-duplex-model" className="text-xs font-semibold text-foreground">
                  Modèle Duplex (opt-in EN)
                </Label>
                <Input
                  id="live-duplex-model"
                  value={duplexUpstreamModel}
                  onChange={(e) => setDuplexUpstreamModel(e.target.value)}
                  placeholder="gemini-live-duplex-1"
                  className="h-10 rounded-xl font-mono text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="live-standard-model" className="text-xs font-semibold text-foreground">
                  Modèle Standard / Fallback (FR &amp; EN)
                </Label>
                <Input
                  id="live-standard-model"
                  value={standardUpstreamModel}
                  onChange={(e) => setStandardUpstreamModel(e.target.value)}
                  placeholder="gemini-live-1"
                  className="h-10 rounded-xl font-mono text-xs"
                />
              </div>
            </div>
          </div>

          {/* Footer Actions */}
          <div className="pt-4 border-t border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-[11px] text-muted-foreground">
              {meta.updatedAt
                ? `Dernière modification : ${new Date(meta.updatedAt).toLocaleString('fr-FR')}${meta.updatedBy ? ` par ${meta.updatedBy}` : ''}`
                : 'Valeurs issues des variables d’environnement par défaut.'}
            </p>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={resetting || saving}
                onClick={() => void handleResetDefaults()}
                className="h-9 px-3.5 rounded-xl border-border text-xs font-semibold cursor-pointer"
              >
                {resetting ? (
                  <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                ) : (
                  <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
                )}
                Réinitialiser
              </Button>

              <Button
                type="button"
                disabled={saving || resetting}
                onClick={() => void handleSave()}
                className="h-9 px-4 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold cursor-pointer"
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
        </CardContent>
      </Card>
    </div>
  );
}
