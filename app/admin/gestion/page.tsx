'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import {
  CreditCard,
  Download,
  FolderTree,
  HelpCircle,
  Loader2,
  MessageSquare,
  Newspaper,
  Pencil,
  Plus,
  Search,
  ShieldAlert,
  Sparkles,
  Tag,
  Trash2,
  Users,
} from 'lucide-react';
import { useConvexAuth, useMutation, useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import { isConvexAuthConfigured } from '@/lib/convex/config';
import dynamic from 'next/dynamic';
import { AdminPagination } from '@/components/admin/AdminPagination';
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
import { downloadPaymentReceiptPdf } from '@/lib/client/receipt-pdf';
import { type ClientQuiz, useAppState } from '@/components/providers/AppProvider';
import type { PlatformRole } from '@/lib/core/rbac';
import type { ContactMessage, Plan, QuizQuestion, User } from '@/lib/core/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';

const QUESTION_TYPES = ['Choix unique', 'Choix multiple', 'Vrai / Faux'];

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
          <TabsContent value="quiz" className="mt-0 space-y-8">
            <div className="flex flex-wrap items-end justify-between gap-4 pb-2 border-b border-border">
              <div className="space-y-1">
                <h2 className="text-xl font-extrabold text-foreground">Quiz &amp; questions</h2>
                <p className="text-sm text-muted-foreground">
                  Choisis un quiz à gauche pour gérer ses paramètres et ses questions avec plus d’espace.
                </p>
              </div>
              <Button
                type="button"
                onClick={() => setCreateQuizOpen(true)}
                className="px-5 h-10 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs sm:text-sm font-bold gap-2 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Nouveau quiz</span>
              </Button>
            </div>

            {pendingAiDrafts.length > 0 && (
              <Card className="rounded-3xl border border-[#F3D7B6] bg-[#FFF9F0] ring-0 py-0 shadow-none">
                <CardContent className="p-6 space-y-4">
                  <p className="text-sm font-extrabold text-foreground flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-[#FF5218]" />
                    <span>Brouillons IA en attente de validation humaine</span>
                  </p>
                  <div className="space-y-3">
                    {pendingAiDrafts.map((draft) => (
                      <div
                        key={draft.id}
                        className="rounded-2xl bg-white border border-border p-5 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="space-y-0.5">
                            <p className="text-sm font-bold text-foreground">
                              {draft.title} · {draft.courseTitle}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {draft.questions.filter((q) => q.verified).length}/{draft.questions.length} question(s) vérifiée(s)
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-xs"
                              onClick={() => void handleDiscardDraftFromQueue(draft.id)}
                              aria-label="Supprimer le brouillon IA"
                              className="h-9 w-9 rounded-xl text-[#D9383A] hover:bg-[#FEECEE] cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              disabled={draft.questions.every((q) => !q.verified)}
                              onClick={() => void handlePublishDraftFromQueue(draft.id)}
                              className="h-9 px-4 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
                            >
                              Publier les vérifiées
                            </Button>
                          </div>
                        </div>
                        <div className="space-y-2 pt-1">
                          {draft.questions.map((dq, idx) => (
                            <label
                              key={dq.id}
                              className="flex items-start gap-2.5 text-xs sm:text-sm text-[#3D3B37] cursor-pointer"
                            >
                              <input
                                type="checkbox"
                                checked={dq.verified}
                                onChange={(e) =>
                                  void handleVerifyDraftQuestion(draft.id, dq.id, e.target.checked)
                                }
                                className="mt-1 w-4 h-4 accent-[#1D9A56]"
                              />
                              <span>
                                <strong>Q{idx + 1}.</strong> {dq.prompt}
                              </span>
                            </label>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            )}

            {/* Spacious Master / Detail Layout */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              {/* Left Column: Clean Quiz Selector Cards */}
              <aside className="lg:col-span-4 space-y-3">
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground px-1">
                  {quizzes.length} quiz au catalogue
                </p>
                {quizzes.length === 0 ? (
                  <Card className="rounded-2xl border border-border bg-white ring-0 py-0 shadow-none">
                    <CardContent className="p-6 text-center text-sm text-muted-foreground">
                      Aucun quiz pour le moment. Clique sur « Nouveau quiz ».
                    </CardContent>
                  </Card>
                ) : (
                  <div className="space-y-3">
                    {quizzes.map((q) => {
                      const isSelected = q.id === activeQuiz?.id;
                      return (
                        <button
                          key={q.id}
                          type="button"
                          onClick={() => setSelectedQuizId(q.id)}
                          className={`w-full text-left rounded-2xl border p-4 sm:p-5 transition-all cursor-pointer space-y-2.5 ${
                            isSelected
                              ? 'bg-[#FFF5F0] border-[#FF5218] ring-2 ring-[#FF5218]/12'
                              : 'bg-white border-border hover:border-[#141413]/35'
                          }`}
                        >
                          <div className="space-y-1">
                            <p className="text-sm font-extrabold text-foreground leading-snug">
                              {q.title}
                            </p>
                            <p className="text-xs text-muted-foreground truncate">
                              {q.courseLabel}
                              {q.isFinalTest
                                ? ' · Test final'
                                : q.chapterTitle
                                  ? ` · ${q.chapterTitle}`
                                  : ''}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                            <span className="px-2.5 py-0.5 rounded-full bg-background border border-border text-foreground font-semibold">
                              {q.questions.length} Q
                            </span>
                            <span className="px-2.5 py-0.5 rounded-full bg-background border border-border text-muted-foreground">
                              Seuil {q.passScorePercent}%
                            </span>
                            <span className="px-2.5 py-0.5 rounded-full bg-[#FFEFE8] text-[#D94312] font-bold">
                              +{q.xpReward} XP
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </aside>

              {/* Right Column: Spacious Active Quiz Workspace */}
              <div className="lg:col-span-8 space-y-6">
                {activeQuiz ? (
                  <>
                    {/* Active Quiz Header */}
                    <Card className="rounded-3xl border border-border bg-white ring-0 py-0 shadow-none">
                      <CardContent className="p-6 sm:p-7 space-y-5">
                        <div className="flex flex-wrap items-start justify-between gap-4">
                          <div className="space-y-1.5 min-w-0">
                            <p className="text-[11px] font-bold uppercase tracking-wider text-[#FF5218]">
                              {activeQuiz.courseLabel} ·{' '}
                              {activeQuiz.isFinalTest
                                ? 'TEST FINAL'
                                : activeQuiz.chapterTitle ?? 'SECTION'}
                            </p>
                            <h3 className="text-xl sm:text-2xl font-extrabold text-foreground leading-snug">
                              {activeQuiz.title}
                            </h3>
                            <p className="text-xs sm:text-sm text-muted-foreground">
                              {activeQuiz.questions.length} question(s) · Seuil de réussite {activeQuiz.passScorePercent}% · +{activeQuiz.xpReward} XP
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => {
                                setAiGenDraftId(null);
                                setAiGenDraft([]);
                                setAiGenFocus('');
                                setAiGenOpen(true);
                              }}
                              className="px-3.5 h-9 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold cursor-pointer gap-1.5"
                            >
                              <Sparkles className="w-3.5 h-3.5" />
                              <span>Générer IA</span>
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() =>
                                setEditQuizMeta({
                                  id: activeQuiz.id,
                                  courseId: activeQuiz.courseId,
                                  chapterId: activeQuiz.isFinalTest
                                    ? '__all__'
                                    : activeQuiz.chapterId ?? '__all__',
                                  title: activeQuiz.title,
                                  passScorePercent: activeQuiz.passScorePercent,
                                  xpReward: activeQuiz.xpReward,
                                  durationSeconds: activeQuiz.durationSeconds,
                                })
                              }
                              className="px-3.5 h-9 rounded-xl border-input text-xs font-bold cursor-pointer gap-1.5"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              <span>Paramètres</span>
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              loading={busyAction === 'delete_quiz'}
                              onClick={() => void handleDeleteQuiz(activeQuiz.id, activeQuiz.title)}
                              className="px-3 h-9 rounded-xl border-[#F2C6C7] text-[#D9383A] hover:bg-[#FEECEE] text-xs font-bold cursor-pointer"
                              aria-label="Supprimer le quiz"
                            >
                              <Trash2 className="w-4 h-4" />
                            </Button>
                          </div>
                        </div>

                        <div className="pt-2 border-t border-border flex items-center justify-between gap-3">
                          <span className="text-xs font-semibold text-muted-foreground">
                            Questions du quiz
                          </span>
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => setAddQuestionOpen((v) => !v)}
                            className={`px-4 h-9 rounded-xl text-xs font-bold cursor-pointer gap-1.5 ${
                              addQuestionOpen
                                ? 'bg-muted text-foreground hover:bg-secondary'
                                : 'bg-[#141413] hover:bg-[#2A2926] text-white'
                            }`}
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>{addQuestionOpen ? 'Fermer le formulaire' : 'Ajouter une question'}</span>
                          </Button>
                        </div>
                      </CardContent>
                    </Card>

                    {/* Toggleable New Question Form */}
                    {addQuestionOpen && (
                      <Card className="rounded-3xl border border-[#FF5218]/35 bg-[#FFFBF9] ring-0 py-0 shadow-none">
                        <CardContent className="p-6 sm:p-7">
                          <form onSubmit={handleAddQuestion} className="space-y-5">
                            <div>
                              <h4 className="text-base font-extrabold text-foreground">
                                Nouvelle question
                              </h4>
                              <p className="text-xs text-muted-foreground mt-0.5">
                                Ajout dans : <strong className="text-foreground">{activeQuiz.title}</strong>
                              </p>
                            </div>

                            <div className="space-y-1.5">
                              <Label htmlFor="nq-prompt" className="text-xs font-bold text-foreground">
                                Énoncé de la question
                              </Label>
                              <Textarea
                                id="nq-prompt"
                                rows={3}
                                value={prompt}
                                onChange={(e) => setPrompt(e.target.value)}
                                placeholder="Ex : Quelle balise HTML définit le titre principal d'une page ?"
                                className="p-3.5 rounded-xl border-input bg-white text-sm"
                              />
                            </div>

                            <div className="space-y-1.5">
                              <Label htmlFor="nq-type" className="text-xs font-bold text-foreground">
                                Type de question
                              </Label>
                              <Select
                                value={qType}
                                onValueChange={(value) => {
                                  if (value !== null) setQType(value);
                                }}
                              >
                                <SelectTrigger
                                  id="nq-type"
                                  className="w-full !h-10 px-3 rounded-xl border-input bg-white text-xs sm:text-sm"
                                >
                                  <SelectValue>{qType}</SelectValue>
                                </SelectTrigger>
                                <SelectContent className="rounded-xl border-border bg-white">
                                  {QUESTION_TYPES.map((qt) => (
                                    <SelectItem key={qt} value={qt} className="text-xs sm:text-sm">
                                      {qt}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>

                            <div className="space-y-2.5">
                              <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                                RÉPONSES · COCHER LA BONNE
                              </p>
                              {[
                                { val: opt1, set: setOpt1, idx: 0, label: 'A' },
                                { val: opt2, set: setOpt2, idx: 1, label: 'B' },
                                { val: opt3, set: setOpt3, idx: 2, label: 'C' },
                              ].map((opt) => (
                                <div key={opt.idx} className="flex items-center gap-3">
                                  <input
                                    type="radio"
                                    name="correctOpt"
                                    checked={correctIdx === opt.idx}
                                    onChange={() => setCorrectIdx(opt.idx)}
                                    aria-label={`Bonne réponse ${opt.label}`}
                                    className="w-4 h-4 accent-[#1D9A56] cursor-pointer shrink-0"
                                  />
                                  <span className="w-7 h-7 rounded-lg bg-white border border-border text-xs font-mono font-bold text-foreground inline-flex items-center justify-center shrink-0">
                                    {opt.label}
                                  </span>
                                  <Input
                                    type="text"
                                    value={opt.val}
                                    onChange={(e) => opt.set(e.target.value)}
                                    placeholder={`Option ${opt.label}`}
                                    className="flex-1 h-10 px-3.5 rounded-xl border-input bg-white text-sm"
                                  />
                                </div>
                              ))}
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                              <div className="space-y-1.5">
                                <Label htmlFor="nq-hint" className="text-xs font-bold text-foreground">
                                  Indice pédagogique (optionnel)
                                </Label>
                                <Input
                                  id="nq-hint"
                                  type="text"
                                  value={newHint}
                                  onChange={(e) => setNewHint(e.target.value)}
                                  placeholder="Piste sans révéler la réponse..."
                                  className="h-10 px-3.5 rounded-xl border-input bg-white text-sm"
                                />
                              </div>
                              <div className="space-y-1.5">
                                <Label htmlFor="nq-exp" className="text-xs font-bold text-foreground">
                                  Explication après réponse
                                </Label>
                                <Input
                                  id="nq-exp"
                                  type="text"
                                  value={explanation}
                                  onChange={(e) => setExplanation(e.target.value)}
                                  placeholder="Pourquoi cette réponse est juste..."
                                  className="h-10 px-3.5 rounded-xl border-input bg-white text-sm"
                                />
                              </div>
                            </div>

                            <div className="flex justify-end gap-2 pt-2">
                              <Button
                                type="button"
                                variant="outline"
                                onClick={() => setAddQuestionOpen(false)}
                                className="px-5 h-10 rounded-xl border-input text-xs font-bold cursor-pointer"
                              >
                                Annuler
                              </Button>
                              <Button
                                type="submit"
                                loading={busyAction === 'add_question'}
                                className="px-6 h-10 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs sm:text-sm font-bold cursor-pointer"
                              >
                                Enregistrer la question
                              </Button>
                            </div>
                          </form>
                        </CardContent>
                      </Card>
                    )}

                    {/* Spacious Questions List */}
                    {activeQuiz.questions.length === 0 ? (
                      <Card className="rounded-3xl border border-border bg-white ring-0 py-0 shadow-none">
                        <CardContent className="p-10 text-center space-y-3">
                          <p className="text-sm font-bold text-foreground">
                            Aucune question dans ce quiz pour l’instant.
                          </p>
                          <p className="text-xs text-muted-foreground">
                            Clique sur « Ajouter une question » ou « Générer IA » ci-dessus.
                          </p>
                        </CardContent>
                      </Card>
                    ) : (
                      <div className="space-y-4">
                        {activeQuiz.questions.map((question, idx) => (
                          <Card
                            key={question.id}
                            className="rounded-2xl border border-border bg-white ring-0 py-0 shadow-none"
                          >
                            <CardContent className="p-5 sm:p-6 space-y-4">
                              <div className="flex items-start justify-between gap-4">
                                <div className="flex items-start gap-3 min-w-0">
                                  <span className="px-2.5 py-1 rounded-lg bg-background border border-border text-xs font-mono font-extrabold text-foreground shrink-0">
                                    Q{idx + 1}
                                  </span>
                                  <p className="text-sm sm:text-base font-bold text-foreground leading-snug pt-0.5">
                                    {question.prompt}
                                  </p>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon-xs"
                                    onClick={() =>
                                      setEditQuestionTarget({
                                        quizId: activeQuiz.id,
                                        questionId: question.id,
                                        prompt: question.prompt,
                                        opt1: question.choices[0]?.text ?? '',
                                        opt2: question.choices[1]?.text ?? '',
                                        opt3: question.choices[2]?.text ?? '',
                                        correctIdx: 0,
                                        hint: '',
                                        explanation: '',
                                      })
                                    }
                                    aria-label="Modifier question"
                                    className="h-8 w-8 rounded-lg text-foreground hover:bg-background cursor-pointer"
                                  >
                                    <Pencil className="w-4 h-4" />
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon-xs"
                                    loading={busyAction === `delete_question:${question.id}`}
                                    onClick={() => handleDeleteQuestion(activeQuiz.id, question.id)}
                                    aria-label="Supprimer question"
                                    className="h-8 w-8 rounded-lg text-[#D9383A] hover:bg-[#FEECEE] cursor-pointer"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </Button>
                                </div>
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                {question.choices.map((ch) => (
                                  <div
                                    key={ch.id}
                                    className="px-3.5 py-2.5 rounded-xl bg-background border border-border text-xs sm:text-sm text-[#3D3B37] flex items-center gap-2.5"
                                  >
                                    <span className="w-6 h-6 rounded-md bg-white border border-border text-[11px] font-mono font-bold text-foreground inline-flex items-center justify-center shrink-0">
                                      {ch.label}
                                    </span>
                                    <span className="truncate">{ch.text}</span>
                                  </div>
                                ))}
                              </div>
                            </CardContent>
                          </Card>
                        ))}
                      </div>
                    )}
                  </>
                ) : (
                  <Card className="rounded-3xl border border-border bg-white ring-0 py-0 shadow-none">
                    <CardContent className="p-12 text-center text-sm text-muted-foreground">
                      Sélectionne un quiz à gauche pour voir et modifier ses questions.
                    </CardContent>
                  </Card>
                )}
              </div>
            </div>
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
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {(state?.plans ?? []).map((p) => (
                <Card
                  key={p.id}
                  className="rounded-2xl border border-border ring-0 py-0 shadow-none"
                >
                  <CardContent className="p-5 flex flex-col justify-between h-full space-y-4">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-extrabold text-foreground">{p.name}</span>
                        <Badge
                          variant="secondary"
                          className="text-[10px] font-bold uppercase text-muted-foreground bg-muted h-auto"
                        >
                          {p.displayOn}
                        </Badge>
                      </div>
                      <p className="text-xl font-extrabold font-mono tabular-nums">
                        {p.priceFcfa.toLocaleString('fr-FR')} FCFA {p.periodLabel}
                      </p>
                      {p.discountBadge && (
                        <Badge className="bg-[#FFEFE8] text-[#D94312] text-[10px] font-bold h-auto">
                          {p.discountBadge}
                        </Badge>
                      )}
                      <p className="text-xs text-muted-foreground">{p.description}</p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setEditPlan({ ...p })}
                      className="w-full h-9 rounded-xl border-input text-xs font-bold cursor-pointer"
                    >
                      Modifier le tarif
                    </Button>
                  </CardContent>
                </Card>
              ))}
            </div>
          </TabsContent>

          {/* TAB: Paiements */}
          <TabsContent value="paiements" className="mt-0 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5 flex-1">
                <div className="relative flex-1 min-w-[200px] max-w-xs">
                  <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <Input
                    type="search"
                    value={paySearch}
                    onChange={(e) => {
                      setPaySearch(e.target.value);
                      setPayPage(1);
                    }}
                    placeholder="Référence, apprenant, offre..."
                    aria-label="Rechercher un paiement"
                    className="h-10 pl-9 pr-3 rounded-xl border-input bg-white text-xs"
                  />
                </div>
                <Select
                  value={payStatusFilter}
                  onValueChange={(v) => {
                    if (v === 'all' || v === 'paid' || v === 'pending' || v === 'refunded') {
                      setPayStatusFilter(v);
                      setPayPage(1);
                    }
                  }}
                >
                  <SelectTrigger className="w-40 !h-10 px-3 rounded-xl border-input bg-white text-xs">
                    <SelectValue>
                      {payStatusFilter === 'all'
                        ? 'Tous statuts'
                        : payStatusFilter === 'paid'
                          ? 'Payés (paid)'
                          : payStatusFilter === 'pending'
                            ? 'En attente'
                            : 'Remboursés'}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent className="rounded-xl border-border bg-white">
                    <SelectItem value="all" className="text-xs">Tous statuts</SelectItem>
                    <SelectItem value="paid" className="text-xs">Payés (paid)</SelectItem>
                    <SelectItem value="pending" className="text-xs">En attente</SelectItem>
                    <SelectItem value="refunded" className="text-xs">Remboursés</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <Button
                nativeButton={false}
                variant="outline"
                render={
                  <a
                    href={`/api/admin/payments/export?status=${payStatusFilter}`}
                    download="learnity-paiements.csv"
                    className="inline-flex items-center gap-2 px-4 h-10 rounded-xl border-input bg-white hover:border-[#141413] text-xs font-bold text-foreground"
                  />
                }
              >
                <Download className="w-3.5 h-3.5" />
                <span>Exporter CSV</span>
              </Button>
            </div>

            <Card className="rounded-2xl border border-border ring-0 py-0 overflow-hidden shadow-none">
              <Table className="min-w-[640px]">
                <TableHeader>
                  <TableRow className="border-b border-border hover:bg-transparent text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    <TableHead className="py-3.5 px-5 h-auto text-muted-foreground">RÉFÉRENCE</TableHead>
                    <TableHead className="py-3.5 px-4 h-auto text-muted-foreground">APPRENANT</TableHead>
                    <TableHead className="py-3.5 px-4 h-auto text-muted-foreground">OFFRE</TableHead>
                    <TableHead className="py-3.5 px-4 h-auto text-muted-foreground">MONTANT</TableHead>
                    <TableHead className="py-3.5 px-4 h-auto text-muted-foreground">STATUT</TableHead>
                    <TableHead className="py-3.5 px-5 h-auto text-right text-muted-foreground">
                      ACTIONS
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody className="divide-y divide-border text-sm">
                  {paginatedPayments.map((p) => (
                    <TableRow key={p.id} className="hover:bg-background/60">
                      <TableCell className="py-3.5 px-5 font-mono text-xs font-bold">
                        {p.reference}
                      </TableCell>
                      <TableCell className="py-3.5 px-4 text-xs">{p.userName}</TableCell>
                      <TableCell className="py-3.5 px-4 text-xs font-semibold">
                        {p.label}
                      </TableCell>
                      <TableCell className="py-3.5 px-4 font-mono text-xs tabular-nums">
                        {p.amountFcfa.toLocaleString('fr-FR')} FCFA
                      </TableCell>
                      <TableCell className="py-3.5 px-4">
                        <Badge
                          variant="secondary"
                          className={`px-2 py-0.5 rounded text-[11px] font-bold h-auto ${
                            p.status === 'paid'
                              ? 'bg-[#EAF7EF] text-[#1D9A56]'
                              : p.status === 'pending'
                                ? 'bg-[#FEF3C7] text-[#B45309]'
                                : 'bg-[#FEECEE] text-[#D9383A]'
                          }`}
                        >
                          {p.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="py-3.5 px-5 text-right space-x-2">
                        {p.status === 'pending' && (
                          <>
                            <Button
                              type="button"
                              size="xs"
                              loading={busyAction === `verify_payment:${p.id}`}
                              onClick={() => handlePaymentAction('verify_payment', p.id, p.reference)}
                              className="px-3 h-8 rounded-lg bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
                            >
                              Valider (argent reçu)
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="xs"
                              loading={busyAction === `reject_payment:${p.id}`}
                              onClick={() => handlePaymentAction('reject_payment', p.id, p.reference)}
                              className="px-3 h-8 rounded-lg border-input text-xs font-bold cursor-pointer"
                            >
                              Rejeter
                            </Button>
                          </>
                        )}
                        {p.status === 'paid' && (
                          <div className="inline-flex items-center gap-1.5">
                            <Button
                              type="button"
                              variant="outline"
                              size="xs"
                              onClick={() => {
                                const userEmail = state?.allUsers.find((u) => u.id === p.userId)?.email;
                                void downloadPaymentReceiptPdf(p, { userEmail }).then(
                                  () => toast.success(`Reçu PDF « ${p.reference} » téléchargé.`),
                                  () => toast.error('Impossible de générer le reçu PDF.')
                                );
                              }}
                              className="px-2.5 h-8 rounded-lg border-input text-xs font-bold gap-1 cursor-pointer"
                            >
                              <Download className="w-3 h-3" />
                              <span>Reçu PDF</span>
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="xs"
                              loading={busyAction === `refund_payment:${p.id}`}
                              onClick={() => handlePaymentAction('refund_payment', p.id, p.reference)}
                              className="px-3 h-8 rounded-lg border-input text-xs font-bold cursor-pointer"
                            >
                              Rembourser
                            </Button>
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <div className="px-5 pb-4">
                <AdminPagination
                  currentPage={payPage}
                  totalItems={filteredPayments.length}
                  pageSize={payPageSize}
                  onPageChange={setPayPage}
                  onPageSizeChange={setPayPageSize}
                  pageSizeOptions={[10, 20, 50]}
                  itemLabel="paiement"
                />
              </div>
            </Card>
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
        </Tabs>
      </div>

      {/* Create Quiz Dialog */}
      <Dialog open={createQuizOpen} onOpenChange={setCreateQuizOpen}>
        <DialogContent className="sm:max-w-md rounded-2xl border border-border bg-white p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-extrabold text-foreground">
              Créer un nouveau quiz
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateQuiz} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="cq-title" className="text-xs font-semibold text-foreground">
                Titre du quiz
              </Label>
              <Input
                id="cq-title"
                type="text"
                required
                value={newQuizTitle}
                onChange={(e) => setNewQuizTitle(e.target.value)}
                placeholder="Ex. Quiz · Paiement Mobile Money"
                className="h-10 px-3 rounded-xl border-input text-sm"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cq-course" className="text-xs font-semibold text-foreground">
                Formation associée
              </Label>
              <Select
                value={effectiveNewQuizCourseId}
                onValueChange={(v) => {
                  if (v !== null) {
                    setNewQuizCourseId(v);
                    const chs = allCourses.find((c) => c.id === v)?.chapters ?? [];
                    setNewQuizChapterId(chs[0]?.id ?? '__all__');
                  }
                }}
              >
                <SelectTrigger id="cq-course" className="w-full !h-10 px-3 rounded-xl border-input bg-white text-xs">
                  <SelectValue>
                    {allCourses.find((c) => c.id === effectiveNewQuizCourseId)?.title ?? 'Formation'}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent className="rounded-xl border-border bg-white">
                  {allCourses.map((c) => (
                    <SelectItem key={c.id} value={c.id} className="text-xs">
                      {c.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cq-ch" className="text-xs font-semibold text-foreground">
                Section / Chapitre ciblé
              </Label>
              <Select
                value={newQuizChapterId}
                onValueChange={(v) => {
                  if (v !== null) setNewQuizChapterId(v);
                }}
              >
                <SelectTrigger id="cq-ch" className="w-full !h-10 px-3 rounded-xl border-input bg-white text-xs">
                  <SelectValue>
                    {newQuizChapterId === '__all__'
                      ? 'Tous les chapitres (Test final)'
                      : (allCourses
                          .find((c) => c.id === effectiveNewQuizCourseId)
                          ?.chapters.find((ch) => ch.id === newQuizChapterId)?.title ?? 'Chapitre')}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent className="rounded-xl border-border bg-white">
                  {(allCourses.find((c) => c.id === effectiveNewQuizCourseId)?.chapters ?? []).map((ch) => (
                    <SelectItem key={ch.id} value={ch.id} className="text-xs">
                      {String(ch.order).padStart(2, '0')} · {ch.title}
                    </SelectItem>
                  ))}
                  <SelectItem value="__all__" className="text-xs font-bold">
                    Tous les chapitres (Test final)
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="cq-pass" className="text-xs font-semibold text-foreground">
                  Seuil réussite (%)
                </Label>
                <Input
                  id="cq-pass"
                  type="number"
                  min={10}
                  max={100}
                  value={newQuizPass}
                  onChange={(e) => setNewQuizPass(e.target.value)}
                  className="h-10 px-3 rounded-xl border-input text-xs font-mono"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cq-xp" className="text-xs font-semibold text-foreground">
                  Récompense XP
                </Label>
                <Input
                  id="cq-xp"
                  type="number"
                  min={10}
                  value={newQuizXp}
                  onChange={(e) => setNewQuizXp(e.target.value)}
                  className="h-10 px-3 rounded-xl border-input text-xs font-mono"
                />
              </div>
            </div>
            <DialogFooter className="bg-transparent border-t-0 p-0 m-0 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateQuizOpen(false)}
                className="rounded-xl border-input text-xs font-bold cursor-pointer"
              >
                Annuler
              </Button>
              <Button
                type="submit"
                loading={busyAction === 'create_quiz'}
                className="rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
              >
                Créer le quiz
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Spacious Edit Quiz Settings Drawer (replaces cramped dialog) */}
      <Sheet open={Boolean(editQuizMeta)} onOpenChange={(o) => !o && setEditQuizMeta(null)}>
        <SheetContent
          side="right"
          className="w-full sm:max-w-lg bg-background border-l border-border p-0 flex flex-col"
        >
          <SheetHeader className="px-6 py-5 bg-white border-b border-border">
            <SheetTitle className="text-lg font-extrabold text-foreground">
              Paramètres du quiz
            </SheetTitle>
            <SheetDescription className="text-xs text-muted-foreground">
              Ajuste le rattachement, le seuil de réussite, les XP et le chronomètre.
            </SheetDescription>
          </SheetHeader>

          {editQuizMeta && (
            <form
              id="edit-quiz-settings-form"
              onSubmit={handleUpdateQuiz}
              className="flex-1 overflow-y-auto px-6 py-6 space-y-6"
            >
              {/* Live Preview Card */}
              <div className="rounded-2xl bg-[#141413] text-white p-5 space-y-3">
                <p className="text-[10px] font-bold uppercase tracking-widest text-[#FF8A65]">
                  Aperçu étudiant
                </p>
                <div className="space-y-1">
                  <p className="text-base font-extrabold leading-snug">
                    {editQuizMeta.title || 'Titre du quiz'}
                  </p>
                  <p className="text-xs text-[#A6A199]">
                    {allCourses.find((c) => c.id === editQuizMeta.courseId)?.title ?? 'Formation'} ·{' '}
                    {editQuizMeta.chapterId === '__all__'
                      ? 'Test final'
                      : (allCourses
                          .find((c) => c.id === editQuizMeta.courseId)
                          ?.chapters.find((ch) => ch.id === editQuizMeta.chapterId)?.title ??
                        'Chapitre')}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono pt-1">
                  <span className="px-2.5 py-1 rounded-full bg-[#262522] text-[#FAF8F5]">
                    Seuil {editQuizMeta.passScorePercent}%
                  </span>
                  <span className="px-2.5 py-1 rounded-full bg-[#FF5218]/20 text-[#FF9B76]">
                    +{editQuizMeta.xpReward} XP
                  </span>
                  <span className="px-2.5 py-1 rounded-full bg-[#262522] text-[#D8D4CC]">
                    {Math.floor(editQuizMeta.durationSeconds / 60)} min{' '}
                    {editQuizMeta.durationSeconds % 60 > 0
                      ? `${editQuizMeta.durationSeconds % 60} s`
                      : ''}
                  </span>
                </div>
              </div>

              {/* Section 1: Identity & Scope */}
              <div className="rounded-2xl bg-white border border-border p-5 space-y-4">
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Identité &amp; rattachement
                </p>
                <div className="space-y-1.5">
                  <Label htmlFor="eq-title" className="text-xs font-bold text-foreground">
                    Titre du quiz
                  </Label>
                  <Input
                    id="eq-title"
                    type="text"
                    required
                    value={editQuizMeta.title}
                    onChange={(e) => setEditQuizMeta({ ...editQuizMeta, title: e.target.value })}
                    className="h-11 px-3.5 rounded-xl border-input bg-white text-sm"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="eq-course" className="text-xs font-bold text-foreground">
                    Formation liée
                  </Label>
                  <Select
                    value={editQuizMeta.courseId}
                    onValueChange={(v) => {
                      if (v !== null) {
                        const chs = allCourses.find((c) => c.id === v)?.chapters ?? [];
                        setEditQuizMeta({
                          ...editQuizMeta,
                          courseId: v,
                          chapterId: chs[0]?.id ?? '__all__',
                        });
                      }
                    }}
                  >
                    <SelectTrigger
                      id="eq-course"
                      className="w-full !h-11 px-3.5 rounded-xl border-input bg-white text-sm"
                    >
                      <SelectValue>
                        {allCourses.find((c) => c.id === editQuizMeta.courseId)?.title ?? 'Formation'}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent className="rounded-xl border-border bg-white">
                      {allCourses.map((c) => (
                        <SelectItem key={c.id} value={c.id} className="text-sm">
                          {c.title}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="eq-ch" className="text-xs font-bold text-foreground">
                    Chapitre / Scope
                  </Label>
                  <Select
                    value={editQuizMeta.chapterId}
                    onValueChange={(v) => {
                      if (v !== null) setEditQuizMeta({ ...editQuizMeta, chapterId: v });
                    }}
                  >
                    <SelectTrigger
                      id="eq-ch"
                      className="w-full !h-11 px-3.5 rounded-xl border-input bg-white text-sm"
                    >
                      <SelectValue>
                        {editQuizMeta.chapterId === '__all__'
                          ? 'Tous les chapitres (Test final)'
                          : (allCourses
                              .find((c) => c.id === editQuizMeta.courseId)
                              ?.chapters.find((ch) => ch.id === editQuizMeta.chapterId)?.title ??
                            'Chapitre')}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent className="rounded-xl border-border bg-white">
                      {(allCourses.find((c) => c.id === editQuizMeta.courseId)?.chapters ?? []).map(
                        (ch) => (
                          <SelectItem key={ch.id} value={ch.id} className="text-sm">
                            {String(ch.order).padStart(2, '0')} · {ch.title}
                          </SelectItem>
                        )
                      )}
                      <SelectItem value="__all__" className="text-sm font-bold">
                        Tous les chapitres (Test final)
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Section 2: Scoring & Timer */}
              <div className="rounded-2xl bg-white border border-border p-5 space-y-4">
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Barème &amp; chronomètre
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="eq-pass" className="text-xs font-bold text-foreground">
                      Seuil de réussite (%)
                    </Label>
                    <Input
                      id="eq-pass"
                      type="number"
                      min={10}
                      max={100}
                      value={editQuizMeta.passScorePercent}
                      onChange={(e) =>
                        setEditQuizMeta({
                          ...editQuizMeta,
                          passScorePercent: Number(e.target.value) || 60,
                        })
                      }
                      className="h-11 px-3.5 rounded-xl border-input text-sm font-mono"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="eq-xp" className="text-xs font-bold text-foreground">
                      Récompense XP
                    </Label>
                    <Input
                      id="eq-xp"
                      type="number"
                      min={0}
                      value={editQuizMeta.xpReward}
                      onChange={(e) =>
                        setEditQuizMeta({
                          ...editQuizMeta,
                          xpReward: Number(e.target.value) || 50,
                        })
                      }
                      className="h-11 px-3.5 rounded-xl border-input text-sm font-mono"
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="eq-dur" className="text-xs font-bold text-foreground">
                      Durée (en secondes)
                    </Label>
                    <span className="text-[11px] font-mono text-muted-foreground">
                      ≈ {Math.round(editQuizMeta.durationSeconds / 60)} min
                    </span>
                  </div>
                  <Input
                    id="eq-dur"
                    type="number"
                    min={60}
                    step={30}
                    value={editQuizMeta.durationSeconds}
                    onChange={(e) =>
                      setEditQuizMeta({
                        ...editQuizMeta,
                        durationSeconds: Number(e.target.value) || 600,
                      })
                    }
                    className="h-11 px-3.5 rounded-xl border-input text-sm font-mono"
                  />
                </div>
              </div>
            </form>
          )}

          <SheetFooter className="px-6 py-4 bg-white border-t border-border flex-row justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setEditQuizMeta(null)}
              className="px-5 h-10 rounded-xl border-input text-xs font-bold cursor-pointer"
            >
              Annuler
            </Button>
            <Button
              type="submit"
              form="edit-quiz-settings-form"
              loading={busyAction === 'update_quiz'}
              className="px-6 h-10 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold cursor-pointer"
            >
              Enregistrer
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      {/* Edit Question Dialog */}
      <Dialog
        open={Boolean(editQuestionTarget)}
        onOpenChange={(o) => !o && setEditQuestionTarget(null)}
      >
        <DialogContent className="sm:max-w-lg rounded-2xl border border-border bg-white p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-extrabold text-foreground">
              Modifier la question
            </DialogTitle>
          </DialogHeader>
          {editQuestionTarget && (
            <form onSubmit={handleUpdateQuestion} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="edq-prompt" className="text-xs font-semibold text-foreground">Énoncé</Label>
                <Textarea
                  id="edq-prompt"
                  rows={2}
                  required
                  value={editQuestionTarget.prompt}
                  onChange={(e) =>
                    setEditQuestionTarget({ ...editQuestionTarget, prompt: e.target.value })
                  }
                  className="p-3 rounded-xl border-input text-xs"
                />
              </div>
              <div className="space-y-2">
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  OPTIONS · COCHER LA BONNE RÉPONSE
                </p>
                {(['opt1', 'opt2', 'opt3'] as const).map((field, idx) => (
                  <div key={field} className="flex items-center gap-2.5">
                    <input
                      type="radio"
                      name="editCorrectOpt"
                      checked={editQuestionTarget.correctIdx === idx}
                      onChange={() =>
                        setEditQuestionTarget({ ...editQuestionTarget, correctIdx: idx })
                      }
                      className="w-4 h-4 accent-[#1D9A56] cursor-pointer"
                    />
                    <Input
                      type="text"
                      value={editQuestionTarget[field]}
                      onChange={(e) =>
                        setEditQuestionTarget({ ...editQuestionTarget, [field]: e.target.value })
                      }
                      className="flex-1 h-9 px-3 rounded-xl border-input text-xs font-mono"
                    />
                  </div>
                ))}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edq-hint" className="text-xs font-semibold text-foreground">
                  Indice pédagogique (optionnel)
                </Label>
                <Input
                  id="edq-hint"
                  type="text"
                  value={editQuestionTarget.hint}
                  onChange={(e) =>
                    setEditQuestionTarget({ ...editQuestionTarget, hint: e.target.value })
                  }
                  placeholder="Laisser vide pour conserver l'indice existant"
                  className="h-9 px-3 rounded-xl border-input text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edq-exp" className="text-xs font-semibold text-foreground">
                  Explication (optionnel)
                </Label>
                <Textarea
                  id="edq-exp"
                  rows={2}
                  value={editQuestionTarget.explanation}
                  onChange={(e) =>
                    setEditQuestionTarget({ ...editQuestionTarget, explanation: e.target.value })
                  }
                  placeholder="Laisser vide pour conserver l'explication existante"
                  className="p-3 rounded-xl border-input text-xs"
                />
              </div>
              <DialogFooter className="bg-transparent border-t-0 p-0 m-0 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditQuestionTarget(null)}
                  className="rounded-xl border-input text-xs font-bold cursor-pointer"
                >
                  Annuler
                </Button>
                <Button
                  type="submit"
                  loading={busyAction === 'update_question'}
                  className="rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
                >
                  Enregistrer
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* AI Question Generator for Active Quiz */}
      <Dialog open={aiGenOpen} onOpenChange={setAiGenOpen}>
        <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-border bg-white p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-extrabold text-foreground flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#FF5218]" />
              <span>Générer des questions pour « {activeQuiz?.title} »</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Basé sur le contenu du cours « {activeQuiz?.courseLabel} » (
              {activeQuiz?.isFinalTest
                ? 'tous les chapitres'
                : activeQuiz?.chapterTitle ?? 'chapitre lié'}
              ).
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              <div className="space-y-1.5">
                <Label htmlFor="aig-cnt" className="text-xs font-semibold text-foreground">
                  Nombre
                </Label>
                <Select
                  value={aiGenCount}
                  onValueChange={(v) => {
                    if (v !== null) setAiGenCount(v);
                  }}
                >
                  <SelectTrigger id="aig-cnt" className="w-full !h-10 px-3 rounded-xl border-input bg-white text-xs">
                    <SelectValue>{aiGenCount} questions</SelectValue>
                  </SelectTrigger>
                  <SelectContent className="rounded-xl border-border bg-white">
                    {['2', '3', '4', '5'].map((n) => (
                      <SelectItem key={n} value={n} className="text-xs">
                        {n} questions
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="aig-focus" className="text-xs font-semibold text-foreground">
                  Focus souhaité (optionnel)
                </Label>
                <div className="flex gap-2">
                  <Input
                    id="aig-focus"
                    type="text"
                    value={aiGenFocus}
                    onChange={(e) => setAiGenFocus(e.target.value)}
                    placeholder="Ex. Cas limites, syntaxe, erreurs classiques..."
                    className="h-10 px-3 rounded-xl border-input text-xs flex-1"
                  />
                  <Button
                    type="button"
                    disabled={aiGenLoading}
                    onClick={handleGenerateQuestionsForActiveQuiz}
                    className="h-10 px-4 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold gap-1.5 shrink-0 cursor-pointer"
                  >
                    {aiGenLoading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    <span>{aiGenLoading ? 'Génération…' : 'Proposer'}</span>
                  </Button>
                </div>
              </div>
            </div>

            {aiGenDraft.length > 0 && (
              <div className="space-y-2.5 max-h-[300px] overflow-y-auto pr-1">
                {aiGenDraft.map((q, idx) => (
                  <div
                    key={q.id}
                    className="p-3.5 rounded-xl border border-border bg-background space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-bold text-foreground">
                        {idx + 1}. {q.prompt}
                      </p>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        onClick={() =>
                          setAiGenDraft((prev) => prev.filter((item) => item.id !== q.id))
                        }
                        aria-label="Retirer"
                        className="h-6 w-6 text-[#D9383A] hover:bg-[#FEECEE] cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </Button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {q.choices.map((ch) => (
                        <div
                          key={ch.id}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] border ${
                            q.correctChoiceIds.includes(ch.id)
                              ? 'bg-[#EAF7EF] border-[#28A766] text-[#14532D] font-bold'
                              : 'bg-white border-border text-[#5C5953]'
                          }`}
                        >
                          {ch.label}. {ch.text}
                        </div>
                      ))}
                    </div>
                    <p className="text-[11px] text-[#3D3B37]">
                      <strong className="text-foreground">Explication :</strong> {q.explanation}
                    </p>
                    <label className="flex items-center gap-2 pt-1 text-xs font-bold text-foreground cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(q.verified)}
                        onChange={(e) => {
                          if (aiGenDraftId) {
                            void handleVerifyDraftQuestion(aiGenDraftId, q.id, e.target.checked);
                          }
                        }}
                        className="w-4 h-4 accent-[#1D9A56]"
                      />
                      <span>
                        {q.verified
                          ? 'Vérifiée et approuvée'
                          : 'Vérifiée (obligatoire avant ajout)'}
                      </span>
                    </label>
                  </div>
                ))}
              </div>
            )}

            <DialogFooter className="bg-transparent border-t-0 p-0 m-0 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setAiGenOpen(false)}
                className="rounded-xl border-input text-xs font-bold cursor-pointer"
              >
                Fermer
              </Button>
              <Button
                type="button"
                disabled={
                  aiGenDraft.length === 0 ||
                  aiGenSaving ||
                  aiGenDraft.every((q) => !q.verified)
                }
                onClick={handleSaveGeneratedQuestions}
                className="rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
              >
                {aiGenSaving
                  ? 'Publication en cours…'
                  : `Publier ${aiGenDraft.filter((q) => q.verified).length}/${aiGenDraft.length} question(s) vérifiée(s)`}
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

      {/* Edit Plan / Offre Dialog */}
      <Dialog open={Boolean(editPlan)} onOpenChange={(o) => !o && setEditPlan(null)}>
        <DialogContent className="sm:max-w-md rounded-2xl border border-border bg-white p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-extrabold text-foreground">
              Modifier l&apos;offre tarifaire
            </DialogTitle>
          </DialogHeader>
          {editPlan && (
            <form onSubmit={handleUpdatePlan} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="ep-name" className="text-xs font-semibold text-foreground">Nom</Label>
                <Input
                  id="ep-name"
                  type="text"
                  required
                  value={editPlan.name}
                  onChange={(e) => setEditPlan({ ...editPlan, name: e.target.value })}
                  className="h-10 px-3 rounded-xl border-input text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="ep-price" className="text-xs font-semibold text-foreground">
                    Prix (FCFA)
                  </Label>
                  <Input
                    id="ep-price"
                    type="number"
                    min={0}
                    value={editPlan.priceFcfa}
                    onChange={(e) =>
                      setEditPlan({ ...editPlan, priceFcfa: Number(e.target.value) || 0 })
                    }
                    className="h-10 px-3 rounded-xl border-input text-xs font-mono"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ep-period" className="text-xs font-semibold text-foreground">
                    Périodicité
                  </Label>
                  <Input
                    id="ep-period"
                    type="text"
                    value={editPlan.periodLabel}
                    onChange={(e) => setEditPlan({ ...editPlan, periodLabel: e.target.value })}
                    className="h-10 px-3 rounded-xl border-input text-xs"
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ep-badge" className="text-xs font-semibold text-foreground">
                  Badge promo (optionnel)
                </Label>
                <Input
                  id="ep-badge"
                  type="text"
                  value={editPlan.discountBadge ?? ''}
                  onChange={(e) => setEditPlan({ ...editPlan, discountBadge: e.target.value })}
                  placeholder="Ex. 2 mois offerts"
                  className="h-10 px-3 rounded-xl border-input text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ep-desc" className="text-xs font-semibold text-foreground">
                  Description
                </Label>
                <Textarea
                  id="ep-desc"
                  rows={2}
                  value={editPlan.description}
                  onChange={(e) => setEditPlan({ ...editPlan, description: e.target.value })}
                  className="p-3 rounded-xl border-input text-xs"
                />
              </div>
              <div className="flex items-center gap-2.5">
                <Checkbox
                  id="ep-hi"
                  checked={Boolean(editPlan.highlighted)}
                  onCheckedChange={(checked) =>
                    setEditPlan({ ...editPlan, highlighted: Boolean(checked) })
                  }
                />
                <Label htmlFor="ep-hi" className="text-xs font-medium text-foreground cursor-pointer">
                  Mettre en avant sur les pages tarifs
                </Label>
              </div>
              <DialogFooter className="bg-transparent border-t-0 p-0 m-0 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditPlan(null)}
                  className="rounded-xl border-input text-xs font-bold cursor-pointer"
                >
                  Annuler
                </Button>
                <Button
                  type="submit"
                  loading={busyAction === 'update_plan'}
                  className="rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
                >
                  Enregistrer l&apos;offre
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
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
