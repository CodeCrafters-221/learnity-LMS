import { NextRequest, NextResponse } from 'next/server';
import { isAdminRole } from '@/lib/core/rbac';
import {
  getDefaultLiveAdminConfig,
  getEffectiveLiveConfig,
  getLiveAdminRuntimeStats,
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
    actor.name
  );

  const summary = `Quota ${Math.round(updated.dailyQuotaSec / 60)} min/j · Durée max ${Math.round(updated.maxDurationSec / 60)} min · ${updated.maxConcurrentSessions} slot(s) · Duplex ${updated.duplexEnabled ? 'ON' : 'OFF'}`;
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

  const stats = await getLiveAdminRuntimeStats();
  return NextResponse.json(
    { config: updated, stats, defaults: getDefaultLiveAdminConfig() },
    { headers: { 'Cache-Control': 'no-store' } }
  );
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

  if (body.action === 'test_connection') {
    const target = body.target === 'duplex' ? 'duplex' : 'standard';
    const testResult = await testLiveModelConnection(target);
    return NextResponse.json(testResult, {
      status: testResult.ok ? 200 : 502,
      headers: { 'Cache-Control': 'no-store' },
    });
  }

  const defaults = getDefaultLiveAdminConfig();
  const reset = await saveLiveAdminConfig(defaults, actor.name);
  const stats = await getLiveAdminRuntimeStats();

  return NextResponse.json(
    { config: reset, stats, defaults },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
