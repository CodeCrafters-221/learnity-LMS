import { NextResponse } from 'next/server';
import { hasPermission, isAdminRole } from '@/lib/core/rbac';
import {
  syncAnswerLessonQuestionToConvex,
  syncContactMessageStatusToConvex,
  syncReviewModerationToConvex,
} from '@/lib/server/convex-sync';
import {
  hydrateStoreCoursesFromConvex,
  persistCategoryToConvex,
} from '@/lib/server/course-catalog-sync';
import { serializeClientState } from '@/lib/server/session';
import { saveStoreAsync } from '@/lib/server/store';
import type { AdminActionContext } from './billing-users';

/**
 * Handles admin actions for Q&A moderation, reviews, contact messages, and categories.
 */
export async function handleAdminModerationAction(
  ctx: AdminActionContext
): Promise<NextResponse | null> {
  const { action, body, store, actor, actorRole, logAudit } = ctx;

  if (action === 'answer_question') {
    if (!hasPermission(actorRole, 'question:manage')) {
      return NextResponse.json({ error: 'Permission question:manage requise.' }, { status: 403 });
    }
    const qId = String(body.questionId ?? '');
    const reply = String(body.reply ?? '').trim();
    const q = store.lessonQuestions.find((item) => item.id === qId);
    if (q && reply) {
      q.status = 'Répondu';
      q.replies.push({
        id: `lqr_${Date.now()}`,
        author: 'Équipe Learnity',
        role: 'team',
        date: "Aujourd'hui",
        content: reply,
      });
      logAudit('Réponse question', q.author);
      await saveStoreAsync(store);
      void syncAnswerLessonQuestionToConvex({
        questionId: qId,
        reply,
        authorName: actor.name,
      });
    }
    return NextResponse.json({ state: serializeClientState(store, actor) });
  }

  if (action === 'moderate_review') {
    if (!hasPermission(actorRole, 'review:moderate')) {
      return NextResponse.json({ error: 'Permission review:moderate requise.' }, { status: 403 });
    }
    const reviewId = String(body.reviewId ?? '');
    const status = body.status as 'Publié' | 'Masqué' | 'En attente';
    const rev = store.reviews.find((r) => r.id === reviewId);
    if (rev) {
      rev.status = status;
      logAudit('Modération avis', `${rev.author} → ${status}`);
      await saveStoreAsync(store);
    }
    await syncReviewModerationToConvex({ reviewId, status });
    return NextResponse.json({ state: serializeClientState(store, actor) });
  }

  if (action === 'mark_contact_status') {
    if (!isAdminRole(actorRole)) {
      return NextResponse.json({ error: 'Droits administrateur requis.' }, { status: 403 });
    }
    const messageId = String(body.messageId ?? '');
    const status = body.status === 'Traité' ? 'Traité' : 'Nouveau';
    const msg = (store.contactMessages ?? []).find((m) => m.id === messageId);
    if (msg) {
      msg.status = status;
      logAudit('Traitement message contact', `${msg.name} → ${status}`);
      await saveStoreAsync(store).catch(() => {});
    }
    await syncContactMessageStatusToConvex({ localId: messageId, status });
    return NextResponse.json({ state: serializeClientState(store, actor) });
  }

  if (action === 'add_category') {
    if (!hasPermission(actorRole, 'category:manage')) {
      return NextResponse.json({ error: 'Permission category:manage requise.' }, { status: 403 });
    }
    const domain = String(body.domain ?? '').trim();
    const tech = String(body.technology ?? '').trim();
    if (domain && tech) {
      const cat = store.categories.find(
        (c) => c.domain.toLowerCase() === domain.toLowerCase()
      );
      if (cat) {
        if (!cat.technologies.includes(tech)) cat.technologies.push(tech);
      } else {
        store.categories.push({
          id: `cat_${Date.now()}`,
          domain,
          technologies: [tech],
        });
      }
      logAudit('Ajout catégorie', `${domain} › ${tech}`);
      await persistCategoryToConvex({ domain, technologies: [tech] });
      await hydrateStoreCoursesFromConvex(store, { isStaff: true, force: true });
      await saveStoreAsync(store);
    }
    return NextResponse.json({ state: serializeClientState(store, actor) });
  }

  return null;
}
