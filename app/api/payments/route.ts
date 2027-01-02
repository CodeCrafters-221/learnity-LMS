import { NextRequest, NextResponse } from 'next/server';
import {
  buildWhatsAppPaymentUrl,
  generatePaymentReference,
  resolveCheckoutPrice,
} from '@/lib/core/payment';
import { isStaffRole } from '@/lib/core/rbac';
import { canAccessUnchk, isReinforcementPlan } from '@/lib/core/unchk-access';
import type { PaymentRecord, PlanId } from '@/lib/core/types';
import { checkRateLimit, getClientIp } from '@/lib/server/rate-limit';
import { loadStoreAsync, saveStoreAsync } from '@/lib/server/store';
import {
  hydrateStorePlansFromConvex,
  syncPaymentPendingToConvex,
} from '@/lib/server/convex-sync';
import { hydrateStoreCoursesFromConvex } from '@/lib/server/course-catalog-sync';
import { verifySameOriginRequest } from '@/lib/server/security';
import {
  getSessionUser,
  serializeClientState,
  setSessionCookie,
} from '@/lib/server/session';

export async function POST(req: NextRequest) {
  if (!verifySameOriginRequest(req)) {
    return NextResponse.json({ error: 'Origine de requÃªte non autorisÃ©e.' }, { status: 403 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'RequÃªte JSON invalide.' }, { status: 400 });
  }

  const store = await loadStoreAsync();
  const user = await getSessionUser(store);
  if (!user) {
    return NextResponse.json({ error: 'Authentification requise.' }, { status: 401 });
  }

  const action = String(body.action ?? '');

  if (action === 'initiate') {
    const planId = body.planId as PlanId | undefined;
    const courseId = body.courseId as string | undefined;
    const phoneOrLast4 = String(body.phoneOrLast4 ?? '').trim().slice(0, 24);
    const whatsappNumber = process.env.NEXT_PUBLIC_WHATSAPP_NUMBER?.trim();

    if (!whatsappNumber) {
      return NextResponse.json(
        { error: 'Le paiement WhatsApp n\'est pas encore configuré.' },
        { status: 503 }
      );
    }

    await hydrateStorePlansFromConvex(store);
    if (courseId) {
      await hydrateStoreCoursesFromConvex(store, { isStaff: isStaffRole(user.role) });
    }

    const plan = planId ? store.plans.find((p) => p.id === planId) : null;
    const course = courseId
      ? store.courses.find((c) => c.id === courseId)
      : null;

    if (!plan && !course) {
      return NextResponse.json(
        { error: 'Offre ou cours introuvable.' },
        { status: 404 }
      );
    }

    if (plan && isReinforcementPlan(plan) && !canAccessUnchk(user)) {
      return NextResponse.json(
        {
          error:
            'Les offres Renforcement UNCHK sont réservées aux étudiants UNCHK vérifiés (@unchk.edu.sn).',
        },
        { status: 403 }
      );
    }

    if (course && course.kind === 'reinforcement') {
      return NextResponse.json(
        {
          error:
            'Les offres Renforcement UNCHK sont réservées aux étudiants UNCHK vérifiés (@unchk.edu.sn).',
        },
        { status: 403 }
      );
    }

    if (plan && plan.priceFcfa <= 0) {
      return NextResponse.json(
        { error: 'Cette offre n’est pas payable.' },
        { status: 400 }
      );
    }

    if (
      course &&
      (course.isAvailable === false || course.status !== 'Publié')
    ) {
      return NextResponse.json(
        {
          error:
            course.status === 'Bientôt'
              ? 'Ce cours est bientôt disponible et ne peut pas encore être acheté.'
              : 'Ce cours est temporairement indisponible à l’achat.',
        },
        { status: 400 }
      );
    }

    // Rate limit WhatsApp payment requests per user/IP to prevent spam
    const rl = checkRateLimit(`payments:${user.id}:${getClientIp(req)}`, {
      max: 10,
      windowMs: 10 * 60_000,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { error: `Trop de demandes de paiement rapprochées. Réessaie dans ${rl.retryAfterSeconds}s.` },
        { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
      );
    }

    // BR-04 & BR-05: Always resolve price server-side
    const resolved = resolveCheckoutPrice({ plan, course });

    const createdAt = new Date();
    const formattedDate = createdAt.toLocaleDateString('fr-FR', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });

    const payment: PaymentRecord = {
      id: `pay_${createdAt.getTime()}`,
      reference: generatePaymentReference(createdAt),
      userId: user.id,
      userName: user.name,
      planId: plan?.id,
      courseId: course?.id,
      label: resolved.label,
      method: 'whatsapp',
      amountFcfa: resolved.amountFcfa,
      status: 'pending',
      date: formattedDate,
      phoneOrLast4,
    };

    store.payments.unshift(payment);
    store.auditLogs.unshift({
      id: `log_${createdAt.getTime()}`,
      actor: user.name,
      action: 'Demande paiement WhatsApp',
      target: `${payment.label} · ${payment.amountFcfa.toLocaleString('fr-FR')} FCFA (${payment.reference})`,
      date: formattedDate,
    });
    await saveStoreAsync(store);
    await syncPaymentPendingToConvex({
      reference: payment.reference,
      planId: payment.planId,
      courseSlug: course?.slug,
      label: payment.label,
      amountFcfa: payment.amountFcfa,
      phoneOrLast4: payment.phoneOrLast4,
    });

    const whatsappUrl = buildWhatsAppPaymentUrl({
      phoneNumber: whatsappNumber,
      reference: payment.reference,
      userName: user.name,
      userEmail: user.email,
      label: payment.label,
      amountFcfa: payment.amountFcfa,
    });

    const res = NextResponse.json({
      payment,
      whatsappUrl,
      state: serializeClientState(store, user),
    });
    setSessionCookie(res, req, user.id);
    return res;
  }

  return NextResponse.json({ error: 'Action inconnue.' }, { status: 400 });
}
