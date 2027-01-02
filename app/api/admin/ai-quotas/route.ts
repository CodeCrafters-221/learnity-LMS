import { NextRequest, NextResponse } from 'next/server';
import {
  DEFAULT_AI_QUOTA_CONFIG,
  getCurrentMonthKey,
  getTodayDateKey,
  sanitizeAiQuotaAdminConfig,
  type AiQuotaAdminConfig,
} from '@/lib/core/ai-quota';
import { isAdminRole } from '@/lib/core/rbac';
import { isConvexAuthConfigured } from '@/lib/convex/config';
import { getConvexAuthNextServer } from '@/lib/convex/server';
import { verifySameOriginRequest } from '@/lib/server/security';
import { getSessionUser } from '@/lib/server/session';
import { loadStoreAsync } from '@/lib/server/store';
import { api } from '@/convex/_generated/api';

function buildEmptyStats() {
  return {
    dateKey: getTodayDateKey(),
    monthKey: getCurrentMonthKey(),
    totalRequestsToday: 0,
    totalTokensToday: 0,
    totalCostMicroUsdToday: 0,
    activeReservations: 0,
    byTier: {
      free: { usersActive: 0, requestsUsed: 0, tokensUsed: 0, estimatedCostMicroUsd: 0 },
      premium: { usersActive: 0, requestsUsed: 0, tokensUsed: 0, estimatedCostMicroUsd: 0 },
      instructor: { usersActive: 0, requestsUsed: 0, tokensUsed: 0, estimatedCostMicroUsd: 0 },
      admin: { usersActive: 0, requestsUsed: 0, tokensUsed: 0, estimatedCostMicroUsd: 0 },
    },
    recentEvents: [],
  };
}

export async function GET() {
  const store = await loadStoreAsync();
  const actor = await getSessionUser(store);
  if (!actor || !isAdminRole(actor.role)) {
    return NextResponse.json(
      { error: 'Accès réservé aux administrateurs.' },
      { status: actor ? 403 : 401, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  if (isConvexAuthConfigured()) {
    const convexServer = getConvexAuthNextServer();
    if (convexServer) {
      try {
        const data = await convexServer.fetchAuthQuery(api.aiQuotas.getAdminConfig, {});
        if (data) {
          return NextResponse.json(data, { headers: { 'Cache-Control': 'no-store' } });
        }
      } catch (err) {
        return NextResponse.json(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Impossible de charger la configuration des quotas IA.',
          },
          { status: 500, headers: { 'Cache-Control': 'no-store' } }
        );
      }
    }
  }

  return NextResponse.json(
    {
      config: DEFAULT_AI_QUOTA_CONFIG,
      defaults: DEFAULT_AI_QUOTA_CONFIG,
      stats: buildEmptyStats(),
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

  let body: Partial<AiQuotaAdminConfig>;
  try {
    body = (await req.json()) as Partial<AiQuotaAdminConfig>;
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

  const sanitized = sanitizeAiQuotaAdminConfig(body);

  if (!isConvexAuthConfigured()) {
    return NextResponse.json(
      {
        config: { ...sanitized, updatedAt: Date.now(), updatedBy: actor.name },
        defaults: DEFAULT_AI_QUOTA_CONFIG,
        stats: buildEmptyStats(),
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const convexServer = getConvexAuthNextServer();
  if (!convexServer) {
    return NextResponse.json(
      { error: 'Service Convex indisponible.' },
      { status: 503 }
    );
  }

  try {
    await convexServer.fetchAuthMutation(api.aiQuotas.updateAdminConfig, {
      tiers: sanitized.tiers,
      aiKillSwitch: sanitized.aiKillSwitch,
      globalDailyBudgetMicroUsd: sanitized.globalDailyBudgetMicroUsd,
    });
    const refreshed = await convexServer.fetchAuthQuery(api.aiQuotas.getAdminConfig, {});
    return NextResponse.json(refreshed, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Impossible de sauvegarder la configuration des quotas IA.',
      },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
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

  if (!isConvexAuthConfigured()) {
    return NextResponse.json(
      {
        config: { ...DEFAULT_AI_QUOTA_CONFIG, updatedAt: Date.now(), updatedBy: actor.name },
        defaults: DEFAULT_AI_QUOTA_CONFIG,
        stats: buildEmptyStats(),
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const convexServer = getConvexAuthNextServer();
  if (!convexServer) {
    return NextResponse.json(
      { error: 'Service Convex indisponible.' },
      { status: 503 }
    );
  }

  try {
    await convexServer.fetchAuthMutation(api.aiQuotas.resetAdminConfig, {});
    const refreshed = await convexServer.fetchAuthQuery(api.aiQuotas.getAdminConfig, {});
    return NextResponse.json(refreshed, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Impossible de réinitialiser la configuration des quotas IA.',
      },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
