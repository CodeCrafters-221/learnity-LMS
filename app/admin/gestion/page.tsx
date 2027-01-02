'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import {
  CreditCard,
  FolderTree,
  Gauge,
  Headphones,
  HelpCircle,
  Lock,
  MessageSquare,
  Newspaper,
  ShieldAlert,
  Tag,
  Users,
} from 'lucide-react';
import { useConvexAuth, useMutation, useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import { isConvexAuthConfigured } from '@/lib/convex/config';
import dynamic from 'next/dynamic';
import { AdminShell } from '@/components/layout/AdminShell';

const panelFallback = () => (
  <div className="rounded-2xl border border-border bg-card p-8 text-center text-xs text-muted-foreground animate-pulse">
    Chargement du module…
  </div>
);

const BlogPanel = dynamic(
  () => import('@/components/admin/BlogPanel').then((m) => m.BlogPanel),
  { ssr: false, loading: panelFallback }
);
const LiveAiConfigPanel = dynamic(
  () => import('@/components/admin/LiveAiConfigPanel').then((m) => m.LiveAiConfigPanel),
  { ssr: false, loading: panelFallback }
);
const AiQuotasAdminPanel = dynamic(
  () => import('@/components/admin/AiQuotasAdminPanel').then((m) => m.AiQuotasAdminPanel),
  { ssr: false, loading: panelFallback }
);
const CategoriesPanel = dynamic(
  () => import('@/components/admin/CategoriesPanel').then((m) => m.CategoriesPanel),
  { ssr: false, loading: panelFallback }
);
const CommunityPanel = dynamic(
  () => import('@/components/admin/CommunityPanel').then((m) => m.CommunityPanel),
  { ssr: false, loading: panelFallback }
);
const LearnersPanel = dynamic(
  () => import('@/components/admin/LearnersPanel').then((m) => m.LearnersPanel),
  { ssr: false, loading: panelFallback }
);
const ModerationPanel = dynamic(
  () => import('@/components/admin/ModerationPanel').then((m) => m.ModerationPanel),
  { ssr: false, loading: panelFallback }
);
const OffersTab = dynamic(
  () => import('@/components/admin/gestion/OffersTab').then((m) => m.OffersTab),
  { ssr: false, loading: panelFallback }
);
const PaymentsTab = dynamic(
  () => import('@/components/admin/gestion/PaymentsTab').then((m) => m.PaymentsTab),
  { ssr: false, loading: panelFallback }
);
const QuizTab = dynamic(
  () => import('@/components/admin/gestion/QuizTab').then((m) => m.QuizTab),
  { ssr: false, loading: panelFallback }
);
const QuizModals = dynamic(
  () => import('@/components/admin/gestion/QuizModals').then((m) => m.QuizModals),
  { ssr: false }
);
const EditPlanDialog = dynamic(
  () => import('@/components/admin/gestion/EditPlanDialog').then((m) => m.EditPlanDialog),
  { ssr: false }
);
import { type ClientQuiz, useAppState } from '@/components/providers/AppProvider';
import { isAdminRole, type PlatformRole } from '@/lib/core/rbac';
import type { ContactMessage, Plan, QuizQuestion, User } from '@/lib/core/types';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

function AdminGestionContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialTab = searchParams.get('tab') || 'quiz';
  const initialQuizId = searchParams.get('quizId') || '';

  useEffect(() => {
    if (initialTab === 'pratique') {
      router.replace('/admin/pratique');
    }
  }, [initialTab, router]);

  if (initialTab === 'pratique') {
    return (
      <AdminShell>
        <div className="py-12 text-center text-sm text-muted-foreground">
          Redirection vers Pratique &amp; Projets…
        </div>
      </AdminShell>
    );
  }

  return (
    <AdminGestionInner
      key={`${initialTab}:${initialQuizId}`}
      initialTab={initialTab}
      initialQuizId={initialQuizId}
    />
  );
}

function AdminGestionInner({
  initialTab,
  initialQuizId,
}: {
  initialTab: string;
  initialQuizId: string;
}) {
  const { state, setStateDirect, updateState } = useAppState();
  const convexAuth = isConvexAuthConfigured();
  const { isAuthenticated: isConvexAuthenticated } = useConvexAuth();
  const convexMe = useQuery(
    api.users.me,
    convexAuth && isConvexAuthenticated ? {} : 'skip'
  );
  const isConvexAdmin =
    convexMe?.roleName === 'Admin' || convexMe?.roleName === 'SuperAdmin';
  const canManageAiQuotas = convexAuth
    ? isConvexAdmin
    : isAdminRole(state?.user?.role);
  const convexAdminUsers = useQuery(
    api.users.listForAdmin,
    convexAuth && isConvexAuthenticated && isConvexAdmin ? {} : 'skip'
  );
  const convexContactMessages = useQuery(
    api.contactMessages.listAll,
    convexAuth && isConvexAuthenticated && isConvexAdmin ? {} : 'skip'
  );
  const assignRoleConvex = useMutation(api.users.assignRole);
  const deleteUserConvex = useMutation(api.users.deleteUserAccount);
  const updateContactStatusConvex = useMutation(api.contactMessages.updateStatus);

  const displayedContactMessages: ContactMessage[] = convexAuth
    ? isConvexAdmin
      ? (convexContactMessages ?? []).map((m) => {
          const d = new Date(m.createdAt);
          const isToday = d.toDateString() === new Date().toDateString();
          const dateLabel = isToday
            ? "Aujourd'hui"
            : d.toLocaleDateString('fr-FR', {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
              });
          return {
            id: String(m._id),
            name: m.name,
            email: m.email,
            subject: m.subject,
            message: m.message,
            date: dateLabel,
            status: m.status,
          };
        })
      : []
    : (state?.contactMessages ?? []);

  const displayedUsers: User[] = convexAuth
    ? isConvexAdmin
      ? (convexAdminUsers ?? []).map((u) => ({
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
          ) as User['role'],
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
      : []
    : (state?.allUsers ?? []);
  const [tab, setTab] = useState(initialTab);
  const [notice, setNotice] = useState('');

  // Active quiz selection & creation/edit
  const allCourses = [...(state?.courses ?? []), ...(state?.renforcementCourses ?? [])];
  const validCourseIdSet = new Set(allCourses.map((c) => c.id));
  const quizzes = (state?.quizzes ?? []).filter((q) => validCourseIdSet.has(q.courseId));
  const pendingAiDrafts = (state?.aiQuizDrafts ?? []).filter(
    (d) => d.status !== 'published' && validCourseIdSet.has(d.courseId)
  );
  const [selectedQuizId, setSelectedQuizId] = useState<string>(initialQuizId);
  const activeQuiz: ClientQuiz | undefined =
    quizzes.find((q) => q.id === selectedQuizId) ?? quizzes[0];

  const [createQuizOpen, setCreateQuizOpen] = useState(false);
  const [addQuestionOpen, setAddQuestionOpen] = useState(false);
  const [newQuizTitle, setNewQuizTitle] = useState('');
  const [newQuizCourseId, setNewQuizCourseId] = useState('course_react');
  const [newQuizChapterId, setNewQuizChapterId] = useState('__all__');
  const [newQuizPass, setNewQuizPass] = useState('60');
  const [newQuizXp, setNewQuizXp] = useState('50');

  const [editQuizMeta, setEditQuizMeta] = useState<{
    id: string;
    courseId: string;
    chapterId: string;
    title: string;
    passScorePercent: number;
    xpReward: number;
    durationSeconds: number;
  } | null>(null);

  const [editQuestionTarget, setEditQuestionTarget] = useState<{
    quizId: string;
    questionId: string;
    prompt: string;
    opt1: string;
    opt2: string;
    opt3: string;
    correctIdx: number;
    hint: string;
    explanation: string;
  } | null>(null);

  // AI Question Generator for activeQuiz
  const [aiGenOpen, setAiGenOpen] = useState(false);
  const [aiGenCount, setAiGenCount] = useState('3');
  const [aiGenFocus, setAiGenFocus] = useState('');
  const [aiGenLoading, setAiGenLoading] = useState(false);
  const [aiGenSaving, setAiGenSaving] = useState(false);
  const [aiGenDraftId, setAiGenDraftId] = useState<string | null>(null);
  const [aiGenDraft, setAiGenDraft] = useState<(QuizQuestion & { verified?: boolean })[]>([]);

  // New question form
  const [prompt, setPrompt] = useState('Que renvoie typeof null en JavaScript ?');
  const [qType, setQType] = useState('Choix unique');
  const [opt1, setOpt1] = useState('"null"');
  const [opt2, setOpt2] = useState('"object"');
  const [opt3, setOpt3] = useState('"undefined"');
  const [correctIdx, setCorrectIdx] = useState(1);
  const [newHint, setNewHint] = useState('');
  const [explanation, setExplanation] = useState(
    'Un bug historique du langage, conservé pour ne rien casser. Pour tester null, écris valeur === null.'
  );

  // Category form
  const [catDomain, setCatDomain] = useState('Développement web');
  const [catTech, setCatTech] = useState('');

  // Offres edit modal
  const [editPlan, setEditPlan] = useState<Plan | null>(null);

  // Payments filters & pagination
  const [payStatusFilter, setPayStatusFilter] = useState<'all' | 'paid' | 'pending' | 'refunded'>(
    'all'
  );
  const [paySearch, setPaySearch] = useState('');
  const [payPage, setPayPage] = useState(1);
  const [payPageSize, setPayPageSize] = useState(10);

  // Moderation reply
  const [replyByQ, setReplyByQ] = useState<Record<string, string>>({});

  // Per-action busy key (the action name, optionally suffixed with an item id).
  // Buttons bind `loading={busyAction === '<action>'}` so the user sees the
  // spinner and the button cannot be double-submitted while in flight.
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const postAdminAction = async (key: string, body: Record<string, unknown>) => {
    setBusyAction(key);
    try {
      return await fetch('/api/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    } finally {
      setBusyAction(null);
    }
  };

  const effectiveNewQuizCourseId = allCourses.some((c) => c.id === newQuizCourseId)
    ? newQuizCourseId
    : (allCourses[0]?.id ?? '');

  const handleCreateQuiz = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newQuizTitle.trim() || !effectiveNewQuizCourseId) return;
    const res = await postAdminAction('create_quiz', {
        action: 'create_quiz',
        title: newQuizTitle.trim(),
        courseId: effectiveNewQuizCourseId,
        chapterId: newQuizChapterId,
        isFinalTest: newQuizChapterId === '__all__',
        passScorePercent: Number(newQuizPass) || 60,
        xpReward: Number(newQuizXp) || 50,
      });
    if (res.ok) {
      const data = await res.json();
      setStateDirect(data.state);
      if (data.createdQuizId) setSelectedQuizId(data.createdQuizId);
      setNewQuizTitle('');
      setCreateQuizOpen(false);
      toast.success('Quiz créé.');
    } else {
      const err = await res.json().catch(() => null);
      toast.error(err?.error ?? 'Impossible de créer ce quiz.');
    }
  };

  const handleUpdateQuiz = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editQuizMeta) return;
    const res = await postAdminAction('update_quiz', {
        action: 'update_quiz',
        quizId: editQuizMeta.id,
        courseId: editQuizMeta.courseId,
        chapterId: editQuizMeta.chapterId,
        isFinalTest: editQuizMeta.chapterId === '__all__',
        title: editQuizMeta.title,
        passScorePercent: editQuizMeta.passScorePercent,
        xpReward: editQuizMeta.xpReward,
        durationSeconds: editQuizMeta.durationSeconds,
      });
    if (res.ok) {
      const data = await res.json();
      setStateDirect(data.state);
      setEditQuizMeta(null);
      toast.success('Paramètres du quiz mis à jour.');
    } else {
      toast.error('Impossible de mettre à jour le quiz.');
    }
  };

  const handleAddQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeQuiz) return;
    const targetQuizId = activeQuiz.id;
    const res = await postAdminAction('add_question', {
        action: 'add_question',
        quizId: targetQuizId,
        prompt,
        options: [opt1, opt2, opt3],
        correctIndex: correctIdx,
        hint: newHint,
        explanation,
      });
    if (res.ok) {
      const data = await res.json();
      setStateDirect(data.state);
      setNewHint('');
      const msg = `Question ajoutée au quiz « ${activeQuiz.title} ».`;
      setNotice(msg);
      toast.success(msg);
    } else {
      toast.error('Impossible d’ajouter cette question.');
    }
  };

  const handleGenerateQuestionsForActiveQuiz = async () => {
    if (!activeQuiz) return;
    setAiGenLoading(true);
    try {
      const res = await fetch('/api/admin/ai-quiz', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          courseId: activeQuiz.courseId,
          chapterId: activeQuiz.isFinalTest ? '__all__' : activeQuiz.chapterId ?? '__all__',
          count: Number(aiGenCount) || 3,
          focus: aiGenFocus,
          saveToQuizId: activeQuiz.id,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(data?.error ?? "Impossible de générer des questions avec l'IA.");
        return;
      }
      if (data.state) setStateDirect(data.state);
      setAiGenDraftId(data?.draft?.id ?? null);
      setAiGenDraft(
        Array.isArray(data?.questions)
          ? data.questions.map((q: QuizQuestion & { verified?: boolean }) => ({
              ...q,
              verified: Boolean(q.verified),
            }))
          : []
      );
      toast.success('Brouillon IA généré : cochez chaque question vérifiée avant ajout.');
    } finally {
      setAiGenLoading(false);
    }
  };

  const handleVerifyDraftQuestion = async (
    draftId: string,
    questionId: string,
    verified: boolean
  ) => {
    if (draftId === aiGenDraftId) {
      setAiGenDraft((prev) =>
        prev.map((q) => (q.id === questionId ? { ...q, verified } : q))
      );
    }
    const res = await fetch('/api/admin/ai-quiz', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'verify_question',
        draftId,
        questionId,
        verified,
      }),
    });
    const data = await res.json().catch(() => null);
    if (data?.state) {
      setStateDirect(data.state);
    }
    if (!res.ok) {
      toast.error(data?.error ?? 'Impossible de vérifier cette question.');
    }
  };

  const handlePublishDraftFromQueue = async (draftId: string) => {
    const res = await fetch('/api/admin/ai-quiz', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'publish_draft', draftId }),
    });
    const data = await res.json().catch(() => null);
    if (data?.state) {
      setStateDirect(data.state);
    }
    if (!res.ok) {
      toast.error(data?.error ?? 'Vérification humaine requise avant publication.');
      return;
    }
    toast.success('Brouillon vérifié et publié.');
  };

  const handleDiscardDraftFromQueue = async (draftId: string) => {
    const res = await fetch('/api/admin/ai-quiz', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'discard_draft', draftId }),
    });
    const data = await res.json().catch(() => null);
    if (data?.state) {
      setStateDirect(data.state);
    }
    if (!res.ok) {
      toast.error(data?.error ?? 'Impossible de supprimer ce brouillon.');
      return;
    }
    toast.info('Brouillon IA supprimé.');
  };

  const handleDeleteQuiz = async (quizId: string, quizTitle: string) => {
    const res = await postAdminAction('delete_quiz', { action: 'delete_quiz', quizId });
    const data = await res.json().catch(() => null);
    if (res.ok && data?.state) {
      setStateDirect(data.state);
      if (selectedQuizId === quizId) {
        setSelectedQuizId('');
      }
      toast.info(`Quiz « ${quizTitle} » supprimé.`);
    } else {
      toast.error(data?.error ?? 'Impossible de supprimer ce quiz.');
    }
  };

  const handleSaveGeneratedQuestions = async () => {
    if (!activeQuiz || aiGenDraft.length === 0) return;
    const verifiedCount = aiGenDraft.filter((q) => q.verified).length;
    if (verifiedCount === 0) {
      toast.error('Cochez au moins une question vérifiée avant publication.');
      return;
    }
    setAiGenSaving(true);
    try {
      if (aiGenDraftId) {
        const res = await fetch('/api/admin/ai-quiz', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'publish_draft',
            draftId: aiGenDraftId,
            saveToQuizId: activeQuiz.id,
          }),
        });
        const data = await res.json().catch(() => null);
        if (data?.state) {
          setStateDirect(data.state);
        }
        if (!res.ok) {
          toast.error(data?.error ?? 'Impossible d’enregistrer les questions.');
          return;
        }
        setAiGenOpen(false);
        setAiGenDraft([]);
        setAiGenDraftId(null);
        toast.success(`${verifiedCount} question(s) vérifiée(s) ajoutée(s) au quiz « ${activeQuiz.title} ».`);
        return;
      }
    } finally {
      setAiGenSaving(false);
    }
  };

  const handleUpdateQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editQuestionTarget) return;
    const res = await postAdminAction('update_question', {
        action: 'update_question',
        quizId: editQuestionTarget.quizId,
        questionId: editQuestionTarget.questionId,
        prompt: editQuestionTarget.prompt,
        options: [editQuestionTarget.opt1, editQuestionTarget.opt2, editQuestionTarget.opt3],
        correctIndex: editQuestionTarget.correctIdx,
        hint: editQuestionTarget.hint,
        explanation: editQuestionTarget.explanation,
      });
    if (res.ok) {
      const data = await res.json();
      setStateDirect(data.state);
      setEditQuestionTarget(null);
      toast.success('Question mise à jour.');
    } else {
      toast.error('Impossible de mettre à jour la question.');
    }
  };

  const handleDeleteQuestion = async (quizId: string, questionId: string) => {
    const res = await postAdminAction(`delete_question:${questionId}`, {
      action: 'delete_question',
      quizId,
      questionId,
    });
    if (res.ok) {
      const data = await res.json();
      setStateDirect(data.state);
      toast.info('Question supprimée du quiz.');
    } else {
      toast.error('Impossible de supprimer cette question.');
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catTech.trim()) return;
    const res = await postAdminAction('add_category', {
      action: 'add_category',
      domain: catDomain,
      technology: catTech,
    });
    if (res.ok) {
      const data = await res.json();
      setStateDirect(data.state);
      setCatTech('');
      const msg = 'Technologie ajoutée.';
      setNotice(msg);
      toast.success(msg);
    } else {
      toast.error("Impossible d'ajouter cette technologie.");
    }
  };

  const handleGrant = async (userId: string, scope: 'all_courses' | 'reinforcement') => {
    const res = await postAdminAction('grant_entitlement', { action: 'grant_entitlement', userId, scope });
    if (res.ok) {
      const data = await res.json();
      setStateDirect(data.state);
      const msg = 'Accès prolongé de 30 jours.';
      setNotice(msg);
      toast.success(msg);
    } else {
      toast.error("Impossible d'accorder cet accès.");
    }
  };

  const handleAssignRole = async (userId: string, roleName: PlatformRole) => {
    if (convexAuth) {
      if (userId.startsWith('user_')) {
        toast.error(
          'Cet utilisateur local ne peut pas être modifié dans Convex.'
        );
        return;
      }
      try {
        await assignRoleConvex({
          targetUserId: userId as Id<'users'>,
          roleName,
        });
        updateState((prev) => {
          if (!prev) return prev;
          const mappedRole =
            roleName === 'SuperAdmin'
              ? 'SuperAdmin'
              : roleName === 'Admin'
                ? 'admin'
                : roleName === 'Instructor'
                  ? 'Instructor'
                  : 'learner';
          return {
            ...prev,
            allUsers: prev.allUsers.map((u) =>
              u.id === userId ? { ...u, role: mappedRole } : u
            ),
          };
        });
        toast.success(`Rôle mis à jour : ${roleName}`);
      } catch (err) {
        toast.error(
          err instanceof Error ? err.message : 'Modification du rôle refusée.'
        );
      }
      return;
    }

    const res = await postAdminAction(`assign_user_role:${userId}`, {
      action: 'assign_user_role',
      userId,
      roleName,
    });
    const data = await res.json().catch(() => null);
    if (res.ok && data?.state) {
      setStateDirect(data.state);
      toast.success(`Rôle mis à jour : ${roleName}`);
    } else {
      toast.error(data?.error ?? 'Modification du rôle refusée.');
    }
  };

  const handleDeleteUser = async (userId: string) => {
    if (!convexAuth) {
      toast.error('La suppression définitive nécessite Convex.');
      return;
    }
    if (userId.startsWith('user_')) {
      toast.error(
        'Cet utilisateur local ne peut pas être supprimé dans Convex.'
      );
      return;
    }
    try {
      await deleteUserConvex({ targetUserId: userId as Id<'users'> });
      updateState((prev) =>
        prev
          ? {
              ...prev,
              allUsers: prev.allUsers.filter((u) => u.id !== userId),
            }
          : prev
      );
      toast.success('Compte utilisateur supprimé et données nettoyées.');
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : 'Impossible de supprimer ce compte.'
      );
    }
  };

  const handleRevokeEntitlement = async (entitlementId: string) => {
    const res = await postAdminAction(`revoke_entitlement:${entitlementId}`, {
      action: 'revoke_entitlement',
      entitlementId,
    });
    if (res.ok) {
      const data = await res.json();
      setStateDirect(data.state);
      toast.info('Accès révoqué.');
    } else {
      toast.error('Impossible de révoquer cet accès.');
    }
  };

  const handleUpdatePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editPlan) return;
    const res = await postAdminAction('update_plan', {
      action: 'update_plan',
      planId: editPlan.id,
      name: editPlan.name,
      priceFcfa: editPlan.priceFcfa,
      periodLabel: editPlan.periodLabel,
      description: editPlan.description,
      discountBadge: editPlan.discountBadge ?? '',
      highlighted: Boolean(editPlan.highlighted),
    });
    if (res.ok) {
      const data = await res.json();
      setStateDirect(data.state);
      setEditPlan(null);
      if (data.convexSynced === false) {
        toast.warning(
          'Tarif enregistré localement, mais la synchronisation avec la base Convex a échoué. Vérifie les logs serveur.'
        );
      } else {
        toast.success('Offre tarifaire mise à jour.');
      }
    } else {
      toast.error("Impossible de mettre à jour l'offre.");
    }
  };

  const handlePaymentAction = async (
    action: 'verify_payment' | 'reject_payment' | 'refund_payment',
    paymentId: string,
    reference?: string
  ) => {
    const res = await postAdminAction(`${action}:${paymentId}`, {
      action,
      paymentId,
      reference,
    });
    if (res.ok) {
      const data = await res.json();
      setStateDirect(data.state);
      const msg =
        action === 'verify_payment'
          ? 'Paiement confirmé.'
          : action === 'reject_payment'
            ? 'Paiement rejeté.'
            : 'Paiement remboursé.';
      setNotice(msg);
      toast.success(msg);
    } else {
      const err = await res.json().catch(() => null);
      toast.error(err?.error ?? 'Impossible de traiter ce paiement.');
    }
  };

  const handleAnswerQuestion = async (questionId: string) => {
    const reply = replyByQ[questionId];
    if (!reply?.trim()) return;
    const res = await postAdminAction(`answer_question:${questionId}`, {
      action: 'answer_question',
      questionId,
      reply,
    });
    if (res.ok) {
      const data = await res.json();
      setStateDirect(data.state);
      setReplyByQ((prev) => ({ ...prev, [questionId]: '' }));
      const msg = 'Réponse publiée et apprenant notifié.';
      setNotice(msg);
      toast.success(msg);
    } else {
      toast.error('Impossible de publier la réponse.');
    }
  };

  const handleModerateReview = async (
    reviewId: string,
    status: 'Publié' | 'Masqué'
  ) => {
    const res = await postAdminAction(`moderate_review:${reviewId}`, {
      action: 'moderate_review',
      reviewId,
      status,
    });
    if (res.ok) {
      const data = await res.json();
      setStateDirect(data.state);
      toast.success(status === 'Publié' ? 'Avis publié.' : 'Avis masqué.');
    } else {
      toast.error("Impossible de modérer l'avis.");
    }
  };

  const handleContactStatus = async (messageId: string, status: 'Nouveau' | 'Traité') => {
    if (convexAuth && !messageId.startsWith('msg_')) {
      try {
        await updateContactStatusConvex({
          id: messageId as Id<'contactMessages'>,
          status,
        });
        toast.success(status === 'Traité' ? 'Message marqué comme traité.' : 'Message rouvert.');
      } catch (err) {
        toast.error(
          err instanceof Error
            ? err.message
            : 'Impossible de mettre à jour ce message.'
        );
      }
      return;
    }

    const res = await postAdminAction(`mark_contact_status:${messageId}`, {
      action: 'mark_contact_status',
      messageId,
      status,
    });
    if (res.ok) {
      const data = await res.json();
      setStateDirect(data.state);
      toast.success(status === 'Traité' ? 'Message marqué comme traité.' : 'Message rouvert.');
    } else {
      toast.error('Impossible de mettre à jour ce message.');
    }
  };

  const filteredPayments = (state?.payments ?? []).filter((p) => {
    if (payStatusFilter !== 'all' && p.status !== payStatusFilter) return false;
    if (paySearch.trim()) {
      const q = paySearch.toLowerCase();
      return `${p.reference} ${p.userName} ${p.label}`.toLowerCase().includes(q);
    }
    return true;
  });
  const paginatedPayments = filteredPayments.slice(
    (payPage - 1) * payPageSize,
    payPage * payPageSize
  );

  const pendingModerationCount =
    (state?.lessonQuestions?.filter((q) => q.status === 'En attente').length ?? 0) +
    (state?.allReviews?.filter((r) => r.status === 'En attente').length ?? 0) +
    displayedContactMessages.filter((m) => m.status === 'Nouveau').length;

  return (
    <AdminShell activeTab={tab}>
      <div className="space-y-6">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
            Gestion &amp; Modération
          </h1>
          <p className="text-sm text-muted-foreground">
            Administre tes quiz, catégories, apprenants, paiements et la modération en un seul endroit.
          </p>
        </div>

        <Tabs
          value={tab}
          onValueChange={(value) => {
            if (value !== null) {
              setTab(value);
              setNotice('');
            }
          }}
          className="flex flex-col w-full gap-6"
        >
          <TabsList className="inline-flex flex-wrap w-fit !h-auto items-center gap-1 p-1.5 rounded-2xl bg-muted">
            {[
              { id: 'quiz', label: 'Quiz', icon: HelpCircle },
              { id: 'categories', label: 'Catégories', icon: FolderTree },
              { id: 'apprenants', label: 'Utilisateurs', icon: Users },
              { id: 'offres', label: 'Offres', icon: Tag },
              { id: 'paiements', label: 'Paiements', icon: CreditCard },
              { id: 'moderation', label: 'Modération', icon: ShieldAlert, badge: pendingModerationCount },
              { id: 'communaute', label: 'Communauté', icon: MessageSquare },
              { id: 'blog', label: 'Blog', icon: Newspaper },
              { id: 'live-ia', label: 'Coach Live IA', icon: Headphones },
              ...(canManageAiQuotas
                ? [{ id: 'quotas-ia', label: 'Quotas IA', icon: Gauge }]
                : []),
            ].map((t) => {
              const Icon = t.icon;
              return (
                <TabsTrigger
                  key={t.id}
                  value={t.id}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-muted-foreground data-active:bg-white data-active:text-[#141413] data-active:shadow-xs cursor-pointer"
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{t.label}</span>
                  {t.badge && t.badge > 0 ? (
                    <span className="ml-0.5 px-1.5 py-0.5 rounded-full bg-[#FF5218] text-white text-[10px] font-bold tabular-nums leading-none">
                      {t.badge}
                    </span>
                  ) : null}
                </TabsTrigger>
              );
            })}
          </TabsList>

          {notice && (
            <p className="text-xs font-bold text-[#1D9A56] bg-[#EAF7EF] px-4 py-2.5 rounded-xl">
              {notice}
            </p>
          )}

          {/* TAB: Quiz */}
          <TabsContent value="quiz" className="mt-0">
            <QuizTab
              quizzes={quizzes}
              activeQuiz={activeQuiz}
              pendingAiDrafts={pendingAiDrafts}
              busyAction={busyAction}
              setSelectedQuizId={setSelectedQuizId}
              onOpenCreateQuiz={() => setCreateQuizOpen(true)}
              onOpenAiGen={() => {
                setAiGenDraftId(null);
                setAiGenDraft([]);
                setAiGenFocus('');
                setAiGenOpen(true);
              }}
              onEditQuizMeta={setEditQuizMeta}
              onDeleteQuiz={(quizId, title) => void handleDeleteQuiz(quizId, title)}
              onVerifyDraftQuestion={(draftId, questionId, verified) =>
                void handleVerifyDraftQuestion(draftId, questionId, verified)
              }
              onPublishDraftFromQueue={(draftId) => void handlePublishDraftFromQueue(draftId)}
              onDiscardDraftFromQueue={(draftId) => void handleDiscardDraftFromQueue(draftId)}
              addQuestionOpen={addQuestionOpen}
              setAddQuestionOpen={setAddQuestionOpen}
              prompt={prompt}
              setPrompt={setPrompt}
              qType={qType}
              setQType={setQType}
              opt1={opt1}
              setOpt1={setOpt1}
              opt2={opt2}
              setOpt2={setOpt2}
              opt3={opt3}
              setOpt3={setOpt3}
              correctIdx={correctIdx}
              setCorrectIdx={setCorrectIdx}
              newHint={newHint}
              setNewHint={setNewHint}
              explanation={explanation}
              setExplanation={setExplanation}
              onAddQuestion={handleAddQuestion}
              onEditQuestion={setEditQuestionTarget}
              onDeleteQuestion={handleDeleteQuestion}
            />
          </TabsContent>

          {/* TAB: Catégories */}
          <TabsContent value="categories" className="mt-0">
            <CategoriesPanel />
          </TabsContent>

          {/* TAB: Apprenants */}
          <TabsContent value="apprenants" className="mt-0">
            <LearnersPanel
              users={displayedUsers}
              entitlements={state?.allEntitlements ?? []}
              currentUserId={convexAuth ? (convexMe ? String(convexMe._id) : state?.user?.id) : state?.user?.id}
              onAssignRole={(userId, role) => void handleAssignRole(userId, role)}
              onGrant={(userId, scope) => void handleGrant(userId, scope)}
              onRevokeEntitlement={(entitlementId) => void handleRevokeEntitlement(entitlementId)}
              onDeleteUser={(userId) => handleDeleteUser(userId)}
            />
          </TabsContent>

          {/* TAB: Offres */}
          <TabsContent value="offres" className="mt-0">
            <OffersTab
              plans={state?.plans ?? []}
              onEditPlan={(plan) => setEditPlan(plan)}
            />
          </TabsContent>

          {/* TAB: Paiements */}
          <TabsContent value="paiements" className="mt-0 space-y-4">
            <PaymentsTab
              paginatedPayments={paginatedPayments}
              totalFilteredCount={filteredPayments.length}
              allUsers={state?.allUsers ?? []}
              paySearch={paySearch}
              onPaySearchChange={(value) => {
                setPaySearch(value);
                setPayPage(1);
              }}
              payStatusFilter={payStatusFilter}
              onPayStatusFilterChange={(value) => {
                setPayStatusFilter(value);
                setPayPage(1);
              }}
              payPage={payPage}
              payPageSize={payPageSize}
              onPayPageChange={setPayPage}
              onPayPageSizeChange={setPayPageSize}
              busyAction={busyAction}
              onPaymentAction={handlePaymentAction}
            />
          </TabsContent>

          {/* TAB: Modération & Audit */}
          <TabsContent value="moderation" className="mt-0">
            <ModerationPanel
              reviews={state?.allReviews ?? []}
              lessonQuestions={state?.lessonQuestions ?? []}
              contactMessages={displayedContactMessages}
              auditLogs={state?.auditLogs ?? []}
              allCourses={allCourses}
              replyByQ={replyByQ}
              onReplyChange={(questionId, value) =>
                setReplyByQ((prev) => ({ ...prev, [questionId]: value }))
              }
              onAnswerQuestion={handleAnswerQuestion}
              onModerateReview={handleModerateReview}
              onContactStatus={handleContactStatus}
            />
          </TabsContent>

          {/* TAB: Communauté */}
          <TabsContent value="communaute" className="mt-0">
            <CommunityPanel />
          </TabsContent>

          {/* TAB: Blog */}
          <TabsContent value="blog" className="mt-0">
            <BlogPanel />
          </TabsContent>

          {/* TAB: Coach Live IA */}
          <TabsContent value="live-ia" className="mt-0">
            <LiveAiConfigPanel />
          </TabsContent>

          {/* TAB: Quotas IA (Admin / SuperAdmin uniquement) */}
          <TabsContent value="quotas-ia" className="mt-0">
            {canManageAiQuotas ? (
              <AiQuotasAdminPanel />
            ) : (
              <div className="rounded-2xl border border-border bg-card p-8 flex flex-col items-center justify-center text-center gap-2">
                <Lock className="w-5 h-5 text-muted-foreground" />
                <p className="text-sm font-bold text-foreground">
                  Accès réservé aux administrateurs
                </p>
                <p className="text-xs text-muted-foreground max-w-md">
                  La gestion des quotas IA est réservée aux rôles Admin et SuperAdmin.
                </p>
              </div>
            )}
          </TabsContent>
        </Tabs>
      </div>

      {(createQuizOpen || Boolean(editQuizMeta) || Boolean(editQuestionTarget) || aiGenOpen) && (
        <QuizModals
          allCourses={allCourses}
          activeQuiz={activeQuiz}
          busyAction={busyAction}
          createQuizOpen={createQuizOpen}
          setCreateQuizOpen={setCreateQuizOpen}
          newQuizTitle={newQuizTitle}
          setNewQuizTitle={setNewQuizTitle}
          effectiveNewQuizCourseId={effectiveNewQuizCourseId}
          setNewQuizCourseId={setNewQuizCourseId}
          newQuizChapterId={newQuizChapterId}
          setNewQuizChapterId={setNewQuizChapterId}
          newQuizPass={newQuizPass}
          setNewQuizPass={setNewQuizPass}
          newQuizXp={newQuizXp}
          setNewQuizXp={setNewQuizXp}
          onCreateQuiz={handleCreateQuiz}
          editQuizMeta={editQuizMeta}
          setEditQuizMeta={setEditQuizMeta}
          onUpdateQuiz={handleUpdateQuiz}
          editQuestionTarget={editQuestionTarget}
          setEditQuestionTarget={setEditQuestionTarget}
          onUpdateQuestion={handleUpdateQuestion}
          aiGenOpen={aiGenOpen}
          setAiGenOpen={setAiGenOpen}
          aiGenCount={aiGenCount}
          setAiGenCount={setAiGenCount}
          aiGenFocus={aiGenFocus}
          setAiGenFocus={setAiGenFocus}
          aiGenLoading={aiGenLoading}
          aiGenSaving={aiGenSaving}
          aiGenDraftId={aiGenDraftId}
          aiGenDraft={aiGenDraft}
          setAiGenDraft={setAiGenDraft}
          onGenerateQuestions={handleGenerateQuestionsForActiveQuiz}
          onVerifyDraftQuestion={(draftId, questionId, verified) =>
            void handleVerifyDraftQuestion(draftId, questionId, verified)
          }
          onSaveGeneratedQuestions={handleSaveGeneratedQuestions}
        />
      )}

      {Boolean(editPlan) && (
        <EditPlanDialog
          editPlan={editPlan}
          setEditPlan={setEditPlan}
          busyAction={busyAction}
          onUpdatePlan={handleUpdatePlan}
        />
      )}
    </AdminShell>
  );
}

export default function AdminGestionPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm">Chargement…</div>}>
      <AdminGestionContent />
    </Suspense>
  );
}
