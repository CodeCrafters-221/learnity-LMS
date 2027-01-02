import { NextRequest, NextResponse } from 'next/server';
import { DEFAULT_AI_QUOTA_CONFIG } from '@/lib/core/ai-quota';
import { isAdminRole } from '@/lib/core/rbac';
import type { LiveTierQuotasSec } from '@/lib/live/types';
import {
  getDefaultLiveAdminConfig,
  getEffectiveLiveConfig,
  getLiveAdminRuntimeStats,
  LiveBackendError,
  saveLiveAdminConfig,
  testLiveModelConnection,
} from '@/lib/live/server-session';
import { syncAuditLogToConvex } from '@/lib/server/convex-sync';
import { verifySameOriginRequest } from '@/lib/server/security';
import { getSessionUser } from '@/lib/server/session';
import { loadStoreAsync, saveStoreAsync } from '@/lib/server/store';

export async function GET() {
  const store = await loadStoreAsync();
  const actor = await getSessionUser(store);
  if (!actor || !isAdminRole(actor.role)) {
    return NextResponse.json(
      { error: 'Accès réservé aux administrateurs.' },
      { status: actor ? 403 : 401, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  try {
    const [config, stats] = await Promise.all([
      getEffectiveLiveConfig(),
      getLiveAdminRuntimeStats(),
    ]);

    return NextResponse.json(
      {
        config,
        stats,
        defaults: getDefaultLiveAdminConfig(),
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    if (err instanceof LiveBackendError) {
      return NextResponse.json(
        { error: err.message, code: err.code, retryable: err.retryable },
        { status: err.httpStatus, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    throw err;
  }
}

export async function PATCH(req: NextRequest) {
  if (!verifySameOriginRequest(req)) {
    return NextResponse.json(
      { error: 'Origine de requête non autorisée.' },
      { status: 403 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Requête JSON invalide.' }, { status: 400 });
  }

  const store = await loadStoreAsync();
  const actor = await getSessionUser(store);
  if (!actor || !isAdminRole(actor.role)) {
    return NextResponse.json(
      { error: 'Accès réservé aux administrateurs.' },
      { status: actor ? 403 : 401 }
    );
  }

  let tierQuotasSec: Partial<LiveTierQuotasSec> | undefined;
  if (body.tierQuotasSec && typeof body.tierQuotasSec === 'object') {
    const rawTiers = body.tierQuotasSec as Record<string, unknown>;
    tierQuotasSec = {
      ...(typeof rawTiers.free === 'number' ? { free: rawTiers.free } : {}),
      ...(typeof rawTiers.premium === 'number' ? { premium: rawTiers.premium } : {}),
      ...(typeof rawTiers.instructor === 'number'
        ? { instructor: rawTiers.instructor }
        : {}),
      ...(typeof rawTiers.admin === 'number' ? { admin: rawTiers.admin } : {}),
    };
  }

  try {
    const updated = await saveLiveAdminConfig(
      {
        duplexEnabled:
          typeof body.duplexEnabled === 'boolean' ? body.duplexEnabled : undefined,
        maxConcurrentSessions:
          typeof body.maxConcurrentSessions === 'number'
            ? body.maxConcurrentSessions
            : undefined,
        dailyQuotaSec:
          typeof body.dailyQuotaSec === 'number' ? body.dailyQuotaSec : undefined,
        maxDurationSec:
          typeof body.maxDurationSec === 'number' ? body.maxDurationSec : undefined,
        duplexUpstreamModel:
          typeof body.duplexUpstreamModel === 'string'
            ? body.duplexUpstreamModel
            : undefined,
        standardUpstreamModel:
          typeof body.standardUpstreamModel === 'string'
            ? body.standardUpstreamModel
            : undefined,
        duplexVoiceName:
          typeof body.duplexVoiceName === 'string' ? body.duplexVoiceName : undefined,
        standardVoiceName:
          typeof body.standardVoiceName === 'string' ? body.standardVoiceName : undefined,
      },
      actor.name,
      tierQuotasSec
    );

    const stats = await getLiveAdminRuntimeStats();
    const quotaSummary = stats.tierQuotasSec
      ? `Quotas F:${Math.round(stats.tierQuotasSec.free / 60)}m P:${Math.round(stats.tierQuotasSec.premium / 60)}m I:${Math.round(stats.tierQuotasSec.instructor / 60)}m A:${Math.round(stats.tierQuotasSec.admin / 60)}m`
      : `Quota ${Math.round(updated.dailyQuotaSec / 60)} min/j`;
    const summary = `${quotaSummary} · Durée max ${Math.round(updated.maxDurationSec / 60)} min · ${updated.maxConcurrentSessions} slot(s) · Duplex ${updated.duplexEnabled ? 'ON' : 'OFF'}`;
    store.auditLogs.unshift({
      id: `audit_${Date.now()}`,
      actor: actor.name,
      action: 'Configuration Coach Live IA',
      target: summary,
      date: "Aujourd'hui",
    });
    await Promise.all([
      syncAuditLogToConvex({
        actor: actor.name,
        action: 'Configuration Coach Live IA',
        target: summary,
      }),
      saveStoreAsync(store),
    ]);

    return NextResponse.json(
      { config: updated, stats, defaults: getDefaultLiveAdminConfig() },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    if (err instanceof LiveBackendError) {
      return NextResponse.json(
        { error: err.message, code: err.code, retryable: err.retryable },
        { status: err.httpStatus, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    throw err;
  }
}

export async function POST(req: NextRequest) {
  if (!verifySameOriginRequest(req)) {
    return NextResponse.json(
      { error: 'Origine de requête non autorisée.' },
      { status: 403 }
    );
  }

  const store = await loadStoreAsync();
  const actor = await getSessionUser(store);
  if (!actor || !isAdminRole(actor.role)) {
    return NextResponse.json(
      { error: 'Accès réservé aux administrateurs.' },
      { status: actor ? 403 : 401 }
    );
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    body = {};
  }

  try {
    if (body.action === 'test_connection') {
      const target = body.target === 'duplex' ? 'duplex' : 'standard';
      const testResult = await testLiveModelConnection(target);
      return NextResponse.json(testResult, {
        status: testResult.ok ? 200 : 502,
        headers: { 'Cache-Control': 'no-store' },
      });
    }

    if (body.action !== 'reset_defaults') {
      return NextResponse.json(
        {
          error:
            "Action invalide. Actions acceptées : 'test_connection' ou 'reset_defaults'.",
        },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const defaults = getDefaultLiveAdminConfig();
    const defaultTierQuotasSec: LiveTierQuotasSec = {
      free: DEFAULT_AI_QUOTA_CONFIG.tiers.free.liveAudioSecPerDay,
      premium: DEFAULT_AI_QUOTA_CONFIG.tiers.premium.liveAudioSecPerDay,
      instructor: DEFAULT_AI_QUOTA_CONFIG.tiers.instructor.liveAudioSecPerDay,
      admin: DEFAULT_AI_QUOTA_CONFIG.tiers.admin.liveAudioSecPerDay,
    };
    const reset = await saveLiveAdminConfig(defaults, actor.name, defaultTierQuotasSec);
    const stats = await getLiveAdminRuntimeStats();

    const resetSummary = `Réinitialisation par défaut · Quotas F:${Math.round(defaultTierQuotasSec.free / 60)}m P:${Math.round(defaultTierQuotasSec.premium / 60)}m I:${Math.round(defaultTierQuotasSec.instructor / 60)}m A:${Math.round(defaultTierQuotasSec.admin / 60)}m · Durée max ${Math.round(reset.maxDurationSec / 60)} min · ${reset.maxConcurrentSessions} slot(s) · Duplex ${reset.duplexEnabled ? 'ON' : 'OFF'}`;
    store.auditLogs.unshift({
      id: `audit_${Date.now()}`,
      actor: actor.name,
      action: 'Réinitialisation Coach Live IA',
      target: resetSummary,
      date: "Aujourd'hui",
    });
    await Promise.all([
      syncAuditLogToConvex({
        actor: actor.name,
        action: 'Réinitialisation Coach Live IA',
        target: resetSummary,
      }),
      saveStoreAsync(store),
    ]);

    return NextResponse.json(
      { config: reset, stats, defaults },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    if (err instanceof LiveBackendError) {
      return NextResponse.json(
        { error: err.message, code: err.code, retryable: err.retryable },
        { status: err.httpStatus, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    throw err;
  }
}
