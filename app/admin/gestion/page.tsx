'use client';

import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { Download, Loader2, Pencil, Plus, Search, Sparkles, Star, Trash2 } from 'lucide-react';
import { AdminShell } from '@/components/layout/AdminShell';
import { type ClientQuiz, useAppState } from '@/components/providers/AppProvider';
import { normalizeRole, type PlatformRole } from '@/lib/core/rbac';
import type { Plan, QuizQuestion, User } from '@/lib/core/types';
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
  const searchParams = useSearchParams();
  const initialTab = searchParams.get('tab') || 'quiz';
  const initialQuizId = searchParams.get('quizId') || '';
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
  const { state, setStateDirect } = useAppState();
  const [tab, setTab] = useState(initialTab);
  const [notice, setNotice] = useState('');

  // Active quiz selection & creation/edit
  const quizzes = state?.quizzes ?? [];
  const [selectedQuizId, setSelectedQuizId] = useState<string>(initialQuizId);
  const activeQuiz: ClientQuiz | undefined =
    quizzes.find((q) => q.id === selectedQuizId) ?? quizzes[0];

  const [createQuizOpen, setCreateQuizOpen] = useState(false);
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

  // Learners search & details modal
  const [userSearch, setUserSearch] = useState('');
  const [detailUser, setDetailUser] = useState<User | null>(null);

  // Offres edit modal
  const [editPlan, setEditPlan] = useState<Plan | null>(null);

  // Payments filters
  const [payStatusFilter, setPayStatusFilter] = useState<'all' | 'paid' | 'pending' | 'refunded'>(
    'all'
  );
  const [paySearch, setPaySearch] = useState('');

  // Moderation reply
  const [replyByQ, setReplyByQ] = useState<Record<string, string>>({});

  const allCourses = [...(state?.courses ?? []), ...(state?.renforcementCourses ?? [])];

  const handleCreateQuiz = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newQuizTitle.trim()) return;
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'create_quiz',
        title: newQuizTitle.trim(),
        courseId: newQuizCourseId,
        chapterId: newQuizChapterId,
        isFinalTest: newQuizChapterId === '__all__',
        passScorePercent: Number(newQuizPass) || 60,
        xpReward: Number(newQuizXp) || 50,
      }),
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
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'update_quiz',
        quizId: editQuizMeta.id,
        courseId: editQuizMeta.courseId,
        chapterId: editQuizMeta.chapterId,
        isFinalTest: editQuizMeta.chapterId === '__all__',
        title: editQuizMeta.title,
        passScorePercent: editQuizMeta.passScorePercent,
        xpReward: editQuizMeta.xpReward,
        durationSeconds: editQuizMeta.durationSeconds,
      }),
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
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'add_question',
        quizId: targetQuizId,
        prompt,
        options: [opt1, opt2, opt3],
        correctIndex: correctIdx,
        hint: newHint,
        explanation,
      }),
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
    if (res.ok && data?.state) {
      setStateDirect(data.state);
    }
  };

  const handlePublishDraftFromQueue = async (draftId: string) => {
    const res = await fetch('/api/admin/ai-quiz', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'publish_draft', draftId }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      toast.error(data?.error ?? 'Vérification humaine requise avant publication.');
      return;
    }
    setStateDirect(data.state);
    toast.success('Brouillon vérifié et publié.');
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
        if (!res.ok) {
          toast.error(data?.error ?? 'Impossible d’enregistrer les questions.');
          return;
        }
        setStateDirect(data.state);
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
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'update_question',
        quizId: editQuestionTarget.quizId,
        questionId: editQuestionTarget.questionId,
        prompt: editQuestionTarget.prompt,
        options: [editQuestionTarget.opt1, editQuestionTarget.opt2, editQuestionTarget.opt3],
        correctIndex: editQuestionTarget.correctIdx,
        hint: editQuestionTarget.hint,
        explanation: editQuestionTarget.explanation,
      }),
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
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete_question', quizId, questionId }),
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
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'add_category',
        domain: catDomain,
        technology: catTech,
      }),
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
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'grant_entitlement', userId, scope }),
    });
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
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'assign_user_role', userId, roleName }),
    });
    const data = await res.json().catch(() => null);
    if (res.ok && data?.state) {
      setStateDirect(data.state);
      toast.success(`Rôle mis à jour : ${roleName}`);
    } else {
      toast.error(data?.error ?? 'Modification du rôle refusée.');
    }
  };

  const handleRevokeEntitlement = async (entitlementId: string) => {
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'revoke_entitlement', entitlementId }),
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
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'update_plan',
        planId: editPlan.id,
        name: editPlan.name,
        priceFcfa: editPlan.priceFcfa,
        periodLabel: editPlan.periodLabel,
        description: editPlan.description,
        discountBadge: editPlan.discountBadge ?? '',
        highlighted: Boolean(editPlan.highlighted),
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setStateDirect(data.state);
      setEditPlan(null);
      toast.success('Offre tarifaire mise à jour.');
    } else {
      toast.error("Impossible de mettre à jour l'offre.");
    }
  };

  const handlePaymentAction = async (
    action: 'verify_payment' | 'refund_payment',
    paymentId: string
  ) => {
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, paymentId }),
    });
    if (res.ok) {
      const data = await res.json();
      setStateDirect(data.state);
      const msg = action === 'verify_payment' ? 'Paiement confirmé.' : 'Paiement remboursé.';
      setNotice(msg);
      toast.success(msg);
    } else {
      toast.error('Impossible de traiter ce paiement.');
    }
  };

  const handleAnswerQuestion = async (questionId: string) => {
    const reply = replyByQ[questionId];
    if (!reply?.trim()) return;
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'answer_question', questionId, reply }),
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
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'moderate_review', reviewId, status }),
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
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'mark_contact_status', messageId, status }),
    });
    if (res.ok) {
      const data = await res.json();
      setStateDirect(data.state);
      toast.success(status === 'Traité' ? 'Message marqué comme traité.' : 'Message rouvert.');
    } else {
      toast.error('Impossible de mettre à jour ce message.');
    }
  };

  const filteredUsers = (state?.allUsers ?? []).filter((u) => {
    if (!userSearch.trim()) return true;
    const q = userSearch.toLowerCase();
    return `${u.name} ${u.email} ${u.academic.filiere} ${u.academic.level}`
      .toLowerCase()
      .includes(q);
  });

  const filteredPayments = (state?.payments ?? []).filter((p) => {
    if (payStatusFilter !== 'all' && p.status !== payStatusFilter) return false;
    if (paySearch.trim()) {
      const q = paySearch.toLowerCase();
      return `${p.reference} ${p.userName} ${p.label}`.toLowerCase().includes(q);
    }
    return true;
  });

  return (
    <AdminShell activeTab={tab}>
      <div className="space-y-6">
        <h1 className="text-3xl font-extrabold tracking-tight text-[#141413]">Gestion</h1>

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
          <TabsList className="inline-flex flex-wrap w-fit !h-auto items-center gap-1 p-1 rounded-xl bg-[#EFECE6]">
            {[
              { id: 'quiz', label: 'Quiz' },
              { id: 'categories', label: 'Catégories' },
              { id: 'apprenants', label: 'Apprenants' },
              { id: 'offres', label: 'Offres' },
              { id: 'paiements', label: 'Paiements' },
              { id: 'moderation', label: 'Modération' },
            ].map((t) => (
              <TabsTrigger
                key={t.id}
                value={t.id}
                className="px-4 py-1.5 rounded-lg text-xs font-semibold text-[#6E6B65] data-active:bg-white data-active:text-[#141413] data-active:shadow-xs cursor-pointer"
              >
                {t.label}
              </TabsTrigger>
            ))}
          </TabsList>

          {notice && (
            <p className="text-xs font-bold text-[#1D9A56] bg-[#EAF7EF] px-4 py-2.5 rounded-xl">
              {notice}
            </p>
          )}

          {/* TAB: Quiz */}
          <TabsContent value="quiz" className="mt-0 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-[#6E6B65]">
                Sélectionne un quiz pour éditer ses paramètres, modifier ses questions ou en ajouter de nouvelles.
              </p>
              <Button
                type="button"
                onClick={() => setCreateQuizOpen(true)}
                className="px-4 h-9 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Nouveau quiz</span>
              </Button>
            </div>

            {(state?.aiQuizDrafts ?? []).filter((d) => d.status !== 'published').length > 0 && (
              <Card className="rounded-2xl border border-[#F3D7B6] bg-[#FFF9F0] ring-0 py-0 shadow-none">
                <CardContent className="p-4 space-y-3">
                  <p className="text-xs font-extrabold text-[#141413] flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-[#FF5218]" />
                    <span>Brouillons IA en attente de validation humaine</span>
                  </p>
                  <div className="space-y-3">
                    {(state?.aiQuizDrafts ?? [])
                      .filter((d) => d.status !== 'published')
                      .map((draft) => (
                        <div
                          key={draft.id}
                          className="rounded-xl bg-white border border-[#E8E5DE] p-3.5 space-y-2.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <p className="text-xs font-bold text-[#141413]">
                                {draft.title} · {draft.courseTitle}
                              </p>
                              <p className="text-[11px] text-[#6E6B65]">
                                {draft.questions.filter((q) => q.verified).length}/{draft.questions.length} question(s) vérifiée(s)
                              </p>
                            </div>
                            <Button
                              type="button"
                              size="sm"
                              disabled={draft.questions.every((q) => !q.verified)}
                              onClick={() => void handlePublishDraftFromQueue(draft.id)}
                              className="h-8 px-3 rounded-lg bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
                            >
                              Publier les vérifiées
                            </Button>
                          </div>
                          <div className="space-y-1.5">
                            {draft.questions.map((dq, idx) => (
                              <label
                                key={dq.id}
                                className="flex items-start gap-2 text-xs text-[#3D3B37] cursor-pointer"
                              >
                                <input
                                  type="checkbox"
                                  checked={dq.verified}
                                  onChange={(e) =>
                                    void handleVerifyDraftQuestion(draft.id, dq.id, e.target.checked)
                                  }
                                  className="mt-0.5 w-3.5 h-3.5 accent-[#1D9A56]"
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

            {(state?.aiQuizDrafts ?? []).filter((d) => d.status !== 'published').length > 0 && (
              <Card className="rounded-2xl border border-[#F3D7B6] bg-[#FFF9F0] ring-0 py-0 shadow-none">
                <CardContent className="p-4 space-y-3">
                  <p className="text-xs font-extrabold text-[#141413] flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-[#FF5218]" />
                    <span>Brouillons IA en attente de validation humaine</span>
                  </p>
                  <div className="space-y-3">
                    {(state?.aiQuizDrafts ?? [])
                      .filter((d) => d.status !== 'published')
                      .map((draft) => (
                        <div
                          key={draft.id}
                          className="rounded-xl bg-white border border-[#E8E5DE] p-3.5 space-y-2.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <p className="text-xs font-bold text-[#141413]">
                                {draft.title} · {draft.courseTitle}
                              </p>
                              <p className="text-[11px] text-[#6E6B65]">
                                {draft.questions.filter((q) => q.verified).length}/{draft.questions.length} question(s) vérifiée(s)
                              </p>
                            </div>
                            <Button
                              type="button"
                              size="sm"
                              disabled={draft.questions.every((q) => !q.verified)}
                              onClick={() => void handlePublishDraftFromQueue(draft.id)}
                              className="h-8 px-3 rounded-lg bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
                            >
                              Publier les vérifiées
                            </Button>
                          </div>
                          <div className="space-y-1.5">
                            {draft.questions.map((dq, idx) => (
                              <label
                                key={dq.id}
                                className="flex items-start gap-2 text-xs text-[#3D3B37] cursor-pointer"
                              >
                                <input
                                  type="checkbox"
                                  checked={dq.verified}
                                  onChange={(e) =>
                                    void handleVerifyDraftQuestion(draft.id, dq.id, e.target.checked)
                                  }
                                  className="mt-0.5 w-3.5 h-3.5 accent-[#1D9A56]"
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

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-7 space-y-6">
                <Card className="rounded-2xl border border-[#E8E5DE] ring-0 py-0 overflow-hidden shadow-none">
                  <Table className="min-w-[480px]">
                    <TableHeader>
                      <TableRow className="border-b border-[#E8E5DE] hover:bg-transparent text-[10px] font-bold uppercase tracking-wider text-[#6E6B65]">
                        <TableHead className="py-3.5 px-5 h-auto text-[#6E6B65]">QUIZ</TableHead>
                        <TableHead className="py-3.5 px-4 h-auto text-[#6E6B65]">COURS</TableHead>
                        <TableHead className="py-3.5 px-4 h-auto text-[#6E6B65]">QUESTIONS</TableHead>
                        <TableHead className="py-3.5 px-4 h-auto text-[#6E6B65]">SEUIL</TableHead>
                        <TableHead className="py-3.5 px-4 h-auto text-[#6E6B65]">XP</TableHead>
                        <TableHead className="py-3.5 px-5 h-auto text-[#6E6B65]" />
                      </TableRow>
                    </TableHeader>
                    <TableBody className="divide-y divide-[#F1EFEA] text-sm">
                      {quizzes.map((q) => {
                        const isSelected = q.id === activeQuiz?.id;
                        return (
                          <TableRow
                            key={q.id}
                            className={isSelected ? 'bg-[#FFEFE8]/50' : 'hover:bg-[#FAF8F5]/60'}
                          >
                            <TableCell className="py-3.5 px-5 font-bold text-[#141413]">
                              <div>{q.title}</div>
                              <div className="text-[11px] font-medium text-[#6E6B65]">
                                {q.isFinalTest
                                  ? 'Test final du cours'
                                  : q.chapterTitle
                                    ? `Section : ${q.chapterTitle}`
                                    : 'Quiz du cours'}
                              </div>
                            </TableCell>
                            <TableCell className="py-3.5 px-4 text-xs text-[#6E6B65]">
                              {q.courseLabel}
                            </TableCell>
                            <TableCell className="py-3.5 px-4 font-mono text-xs tabular-nums">
                              {q.questions.length}
                            </TableCell>
                            <TableCell className="py-3.5 px-4 font-mono text-xs tabular-nums">
                              {q.passScorePercent} %
                            </TableCell>
                            <TableCell className="py-3.5 px-4 font-mono text-xs tabular-nums">
                              {q.xpReward}
                            </TableCell>
                            <TableCell className="py-3.5 px-5 text-right">
                              <Button
                                type="button"
                                variant="link"
                                onClick={() => setSelectedQuizId(q.id)}
                                className="h-auto p-0 text-xs font-bold text-[#D94312] cursor-pointer"
                              >
                                {isSelected ? 'Sélectionné' : 'Modifier'}
                              </Button>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </Card>

                {/* Active Quiz Questions List */}
                {activeQuiz && (
                  <Card className="rounded-2xl border border-[#E8E5DE] ring-0 py-0 shadow-none">
                    <CardContent className="p-6 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-[10px] font-bold uppercase tracking-wider text-[#6E6B65]">
                            {activeQuiz.courseLabel} ·{' '}
                            {activeQuiz.isFinalTest
                              ? 'TEST FINAL'
                              : activeQuiz.chapterTitle ?? 'SECTION'}
                          </p>
                          <h2 className="text-base font-extrabold text-[#141413]">
                            {activeQuiz.title} ({activeQuiz.questions.length})
                          </h2>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => {
                              setAiGenDraftId(null);
                              setAiGenDraft([]);
                              setAiGenFocus('');
                              setAiGenOpen(true);
                            }}
                            className="px-3 h-8 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold cursor-pointer gap-1.5"
                          >
                            <Sparkles className="w-3 h-3" />
                            <span>Générer avec l&apos;IA</span>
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
                            className="px-3 h-8 rounded-xl border-[#D8D4CC] text-xs font-bold cursor-pointer gap-1.5"
                          >
                            <Pencil className="w-3 h-3" />
                            <span>Paramètres</span>
                          </Button>
                        </div>
                      </div>

                      {activeQuiz.questions.length === 0 ? (
                        <p className="text-xs text-[#6E6B65] py-3">
                          Ce quiz ne contient aucune question pour le moment. Utilise le générateur IA ou le formulaire à droite.
                        </p>
                      ) : (
                        <div className="space-y-3">
                          {activeQuiz.questions.map((question, idx) => (
                            <div
                              key={question.id}
                              className="p-4 rounded-xl border border-[#E8E5DE] bg-[#FAF8F5] flex items-start justify-between gap-3"
                            >
                              <div className="space-y-1.5 min-w-0">
                                <p className="text-xs font-extrabold text-[#141413]">
                                  Q{idx + 1}. {question.prompt}
                                </p>
                                <div className="flex flex-wrap gap-1.5">
                                  {question.choices.map((ch) => (
                                    <Badge
                                      key={ch.id}
                                      variant="secondary"
                                      className="bg-white border border-[#E8E5DE] text-[11px] text-[#3D3B37] font-mono px-2 py-0.5 h-auto"
                                    >
                                      {ch.label}. {ch.text}
                                    </Badge>
                                  ))}
                                </div>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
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
                                  className="h-7 w-7 rounded-lg text-[#141413] hover:bg-white cursor-pointer"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-xs"
                                  onClick={() => handleDeleteQuestion(activeQuiz.id, question.id)}
                                  aria-label="Supprimer question"
                                  className="h-7 w-7 rounded-lg text-[#D9383A] hover:bg-[#FEECEE] cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </Button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                )}
              </div>

              <Card className="lg:col-span-5 rounded-2xl border border-[#E8E5DE] ring-0 py-0 shadow-none">
                <CardContent className="p-6">
                  <form onSubmit={handleAddQuestion} className="space-y-4">
                    <div>
                      <h2 className="text-base font-extrabold text-[#141413]">Nouvelle question</h2>
                      {activeQuiz && (
                        <p className="text-[11px] text-[#6E6B65] mt-0.5">
                          Ajout dans : <strong className="text-[#141413]">{activeQuiz.title}</strong>
                        </p>
                      )}
                    </div>

                    <div className="space-y-1">
                      <Label htmlFor="nq-prompt" className="text-xs font-semibold text-[#141413]">
                        Énoncé
                      </Label>
                      <Textarea
                        id="nq-prompt"
                        rows={2}
                        value={prompt}
                        onChange={(e) => setPrompt(e.target.value)}
                        className="p-3 rounded-xl border-[#D8D4CC] bg-white text-xs"
                      />
                    </div>

                    <div className="space-y-1">
                      <Label htmlFor="nq-type" className="text-xs font-semibold text-[#141413]">
                        Type
                      </Label>
                      <Select
                        value={qType}
                        onValueChange={(value) => {
                          if (value !== null) setQType(value);
                        }}
                      >
                        <SelectTrigger
                          id="nq-type"
                          className="w-full !h-10 px-3 rounded-xl border-[#D8D4CC] bg-white text-xs"
                        >
                          <SelectValue>{qType}</SelectValue>
                        </SelectTrigger>
                        <SelectContent className="rounded-xl border-[#E8E5DE] bg-white">
                          {QUESTION_TYPES.map((qt) => (
                            <SelectItem key={qt} value={qt} className="text-xs">
                              {qt}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-2">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-[#6E6B65]">
                        RÉPONSES · COCHER LA BONNE
                      </p>
                      {[
                        { val: opt1, set: setOpt1, idx: 0 },
                        { val: opt2, set: setOpt2, idx: 1 },
                        { val: opt3, set: setOpt3, idx: 2 },
                      ].map((opt) => (
                        <div key={opt.idx} className="flex items-center gap-2.5">
                          <input
                            type="radio"
                            name="correctOpt"
                            checked={correctIdx === opt.idx}
                            onChange={() => setCorrectIdx(opt.idx)}
                            aria-label={`Bonne réponse ${opt.idx + 1}`}
                            className="w-4 h-4 accent-[#1D9A56] cursor-pointer"
                          />
                          <Input
                            type="text"
                            value={opt.val}
                            onChange={(e) => opt.set(e.target.value)}
                            className="flex-1 h-9 px-3 rounded-xl border-[#D8D4CC] text-xs font-mono"
                          />
                        </div>
                      ))}
                    </div>

                    <div className="space-y-1">
                      <Label htmlFor="nq-hint" className="text-xs font-semibold text-[#141413]">
                        Indice pédagogique (optionnel)
                      </Label>
                      <Input
                        id="nq-hint"
                        type="text"
                        value={newHint}
                        onChange={(e) => setNewHint(e.target.value)}
                        placeholder="Piste sans révéler la réponse..."
                        className="h-9 px-3 rounded-xl border-[#D8D4CC] bg-white text-xs"
                      />
                    </div>

                    <div className="space-y-1">
                      <Label htmlFor="nq-exp" className="text-xs font-semibold text-[#141413]">
                        Explication affichée après la réponse
                      </Label>
                      <Textarea
                        id="nq-exp"
                        rows={3}
                        value={explanation}
                        onChange={(e) => setExplanation(e.target.value)}
                        className="p-3 rounded-xl border-[#D8D4CC] bg-white text-xs"
                      />
                    </div>

                    <Button
                      type="submit"
                      className="w-full h-10 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
                    >
                      Ajouter la question
                    </Button>
                  </form>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* TAB: Catégories */}
          <TabsContent value="categories" className="mt-0">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <Card className="lg:col-span-7 rounded-2xl border border-[#E8E5DE] ring-0 py-0 shadow-none">
                <CardContent className="p-6 space-y-4">
                  <h2 className="text-base font-extrabold text-[#141413]">
                    Arbre Domaines &amp; Technologies
                  </h2>
                  <div className="space-y-4">
                    {(state?.categories ?? []).map((cat) => (
                      <div
                        key={cat.id}
                        className="p-4 rounded-xl bg-[#FAF8F5] border border-[#E8E5DE]"
                      >
                        <p className="text-sm font-extrabold text-[#141413]">{cat.domain}</p>
                        <p className="text-xs text-[#6E6B65] mt-1">
                          {cat.technologies.join(' · ')}
                        </p>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>

              <Card className="lg:col-span-5 rounded-2xl border border-[#E8E5DE] ring-0 py-0 shadow-none">
                <CardContent className="p-6">
                  <form onSubmit={handleAddCategory} className="space-y-4">
                    <h2 className="text-base font-extrabold text-[#141413]">
                      Ajouter une technologie
                    </h2>
                    <Input
                      type="text"
                      value={catDomain}
                      onChange={(e) => setCatDomain(e.target.value)}
                      placeholder="Domaine"
                      className="h-10 px-3 rounded-xl border-[#D8D4CC] text-xs"
                    />
                    <Input
                      type="text"
                      value={catTech}
                      onChange={(e) => setCatTech(e.target.value)}
                      placeholder="Ex. TypeScript, Tailwind CSS"
                      className="h-10 px-3 rounded-xl border-[#D8D4CC] text-xs"
                    />
                    <Button
                      type="submit"
                      className="px-5 h-10 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
                    >
                      Ajouter
                    </Button>
                  </form>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* TAB: Apprenants */}
          <TabsContent value="apprenants" className="mt-0 space-y-4">
            <div className="relative max-w-sm">
              <Search className="w-4 h-4 text-[#6E6B65] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                type="search"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Rechercher un apprenant, e-mail, filière..."
                aria-label="Rechercher un apprenant"
                className="h-10 pl-9 pr-3 rounded-xl border-[#D8D4CC] bg-white text-xs"
              />
            </div>

            <Card className="rounded-2xl border border-[#E8E5DE] ring-0 py-0 overflow-hidden shadow-none">
              <Table className="min-w-[600px]">
                <TableHeader>
                  <TableRow className="border-b border-[#E8E5DE] hover:bg-transparent text-[10px] font-bold uppercase tracking-wider text-[#6E6B65]">
                    <TableHead className="py-3.5 px-5 h-auto text-[#6E6B65]">APPRENANT</TableHead>
                    <TableHead className="py-3.5 px-4 h-auto text-[#6E6B65]">E-MAIL</TableHead>
                    <TableHead className="py-3.5 px-4 h-auto text-[#6E6B65]">RÔLE RBAC</TableHead>
                    <TableHead className="py-3.5 px-4 h-auto text-[#6E6B65]">
                      FILIÈRE UNCHK
                    </TableHead>
                    <TableHead className="py-3.5 px-5 h-auto text-right text-[#6E6B65]">
                      GESTE ADMIN &amp; SUIVI
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody className="divide-y divide-[#F1EFEA] text-sm">
                  {filteredUsers.map((u) => {
                    const currentRole = normalizeRole(u.role);
                    return (
                    <TableRow key={u.id} className="hover:bg-[#FAF8F5]/60">
                      <TableCell className="py-3.5 px-5 font-bold text-[#141413]">
                        {u.name}
                      </TableCell>
                      <TableCell className="py-3.5 px-4 text-xs text-[#6E6B65]">
                        {u.email}
                      </TableCell>
                      <TableCell className="py-3.5 px-4">
                        <Select
                          value={currentRole}
                          onValueChange={(v) => {
                            if (v === 'Student' || v === 'Instructor' || v === 'Admin' || v === 'SuperAdmin') {
                              void handleAssignRole(u.id, v);
                            }
                          }}
                        >
                          <SelectTrigger className="w-32 !h-8 px-2.5 rounded-lg border-[#D8D4CC] bg-white text-xs font-semibold">
                            <SelectValue>{currentRole}</SelectValue>
                          </SelectTrigger>
                          <SelectContent className="rounded-xl border-[#E8E5DE] bg-white">
                            <SelectItem value="Student" className="text-xs">Student</SelectItem>
                            <SelectItem value="Instructor" className="text-xs">Instructor</SelectItem>
                            <SelectItem value="Admin" className="text-xs">Admin</SelectItem>
                            <SelectItem value="SuperAdmin" className="text-xs">SuperAdmin</SelectItem>
                          </SelectContent>
                        </Select>
                      </TableCell>
                      <TableCell className="py-3.5 px-4 text-xs text-[#3D3B37]">
                        {u.academic.isStudent
                          ? `${u.academic.university} · ${u.academic.level} ${u.academic.semester}`
                          : '—'}
                      </TableCell>
                      <TableCell className="py-3.5 px-5 text-right">
                        <div className="inline-flex items-center gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="xs"
                            onClick={() => handleGrant(u.id, 'all_courses')}
                            className="px-2.5 h-8 rounded-lg border-[#D8D4CC] text-xs font-bold hover:border-[#141413] cursor-pointer"
                          >
                            +30j Premium
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="xs"
                            onClick={() => handleGrant(u.id, 'reinforcement')}
                            className="px-2.5 h-8 rounded-lg border-[#D8D4CC] text-xs font-bold hover:border-[#141413] cursor-pointer"
                          >
                            +30j Renfo
                          </Button>
                          <Button
                            type="button"
                            size="xs"
                            onClick={() => setDetailUser(u)}
                            className="px-3 h-8 rounded-lg bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
                          >
                            Détails
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </Card>
          </TabsContent>

          {/* TAB: Offres */}
          <TabsContent value="offres" className="mt-0">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {(state?.plans ?? []).map((p) => (
                <Card
                  key={p.id}
                  className="rounded-2xl border border-[#E8E5DE] ring-0 py-0 shadow-none"
                >
                  <CardContent className="p-5 flex flex-col justify-between h-full space-y-4">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-extrabold text-[#141413]">{p.name}</span>
                        <Badge
                          variant="secondary"
                          className="text-[10px] font-bold uppercase text-[#6E6B65] bg-[#F1EFEA] h-auto"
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
                      <p className="text-xs text-[#6E6B65]">{p.description}</p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setEditPlan({ ...p })}
                      className="w-full h-9 rounded-xl border-[#D8D4CC] text-xs font-bold cursor-pointer"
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
                  <Search className="w-4 h-4 text-[#6E6B65] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <Input
                    type="search"
                    value={paySearch}
                    onChange={(e) => setPaySearch(e.target.value)}
                    placeholder="Référence, apprenant, offre..."
                    aria-label="Rechercher un paiement"
                    className="h-10 pl-9 pr-3 rounded-xl border-[#D8D4CC] bg-white text-xs"
                  />
                </div>
                <Select
                  value={payStatusFilter}
                  onValueChange={(v) => {
                    if (v === 'all' || v === 'paid' || v === 'pending' || v === 'refunded') {
                      setPayStatusFilter(v);
                    }
                  }}
                >
                  <SelectTrigger className="w-40 !h-10 px-3 rounded-xl border-[#D8D4CC] bg-white text-xs">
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
                  <SelectContent className="rounded-xl border-[#E8E5DE] bg-white">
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
                    className="inline-flex items-center gap-2 px-4 h-10 rounded-xl border-[#D8D4CC] bg-white hover:border-[#141413] text-xs font-bold text-[#141413]"
                  />
                }
              >
                <Download className="w-3.5 h-3.5" />
                <span>Exporter CSV</span>
              </Button>
            </div>

            <Card className="rounded-2xl border border-[#E8E5DE] ring-0 py-0 overflow-hidden shadow-none">
              <Table className="min-w-[640px]">
                <TableHeader>
                  <TableRow className="border-b border-[#E8E5DE] hover:bg-transparent text-[10px] font-bold uppercase tracking-wider text-[#6E6B65]">
                    <TableHead className="py-3.5 px-5 h-auto text-[#6E6B65]">RÉFÉRENCE</TableHead>
                    <TableHead className="py-3.5 px-4 h-auto text-[#6E6B65]">APPRENANT</TableHead>
                    <TableHead className="py-3.5 px-4 h-auto text-[#6E6B65]">OFFRE</TableHead>
                    <TableHead className="py-3.5 px-4 h-auto text-[#6E6B65]">MONTANT</TableHead>
                    <TableHead className="py-3.5 px-4 h-auto text-[#6E6B65]">STATUT</TableHead>
                    <TableHead className="py-3.5 px-5 h-auto text-right text-[#6E6B65]">
                      ACTIONS
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody className="divide-y divide-[#F1EFEA] text-sm">
                  {filteredPayments.map((p) => (
                    <TableRow key={p.id} className="hover:bg-[#FAF8F5]/60">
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
                          <Button
                            type="button"
                            size="xs"
                            onClick={() => handlePaymentAction('verify_payment', p.id)}
                            className="px-3 h-8 rounded-lg bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
                          >
                            Revérifier
                          </Button>
                        )}
                        {p.status === 'paid' && (
                          <Button
                            type="button"
                            variant="outline"
                            size="xs"
                            onClick={() => handlePaymentAction('refund_payment', p.id)}
                            className="px-3 h-8 rounded-lg border-[#D8D4CC] text-xs font-bold cursor-pointer"
                          >
                            Rembourser
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
          </TabsContent>

          {/* TAB: Modération & Audit */}
          <TabsContent value="moderation" className="space-y-6 mt-0">
            {/* Avis des apprenants */}
            <Card className="rounded-2xl border border-[#E8E5DE] ring-0 py-0 shadow-none">
              <CardContent className="p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-extrabold text-[#141413]">
                    Modération des avis ({(state?.allReviews ?? []).length})
                  </h2>
                </div>
                <div className="space-y-3">
                  {(state?.allReviews ?? []).map((rev) => {
                    const courseTitle =
                      allCourses.find((c) => c.id === rev.courseId)?.title ?? rev.courseId;
                    return (
                      <div
                        key={rev.id}
                        className="p-4 rounded-xl border border-[#E8E5DE] flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                      >
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-bold text-[#141413]">{rev.author}</span>
                            <span className="text-[#6E6B65]">· {courseTitle}</span>
                            <span className="text-[#6E6B65]">· {rev.date}</span>
                            <Badge
                              variant="secondary"
                              className={`px-2 py-0.5 rounded font-bold text-[10px] h-auto ${
                                rev.status === 'Publié'
                                  ? 'bg-[#EAF7EF] text-[#1D9A56]'
                                  : rev.status === 'En attente'
                                    ? 'bg-[#FEF3C7] text-[#B45309]'
                                    : 'bg-[#F1EFEA] text-[#6E6B65]'
                              }`}
                            >
                              {rev.status}
                            </Badge>
                          </div>
                          <div className="flex items-center gap-0.5 text-[#FF5218]">
                            {Array.from({ length: rev.rating }).map((_, idx) => (
                              <Star key={idx} className="w-3.5 h-3.5 fill-current" />
                            ))}
                          </div>
                          <p className="text-sm text-[#3D3B37]">{rev.comment}</p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {rev.status !== 'Publié' && (
                            <Button
                              type="button"
                              size="xs"
                              onClick={() => handleModerateReview(rev.id, 'Publié')}
                              className="px-3 h-8 rounded-lg bg-[#1D9A56] hover:bg-[#177e46] text-white text-xs font-bold cursor-pointer"
                            >
                              Publier
                            </Button>
                          )}
                          {rev.status !== 'Masqué' && (
                            <Button
                              type="button"
                              variant="outline"
                              size="xs"
                              onClick={() => handleModerateReview(rev.id, 'Masqué')}
                              className="px-3 h-8 rounded-lg border-[#D8D4CC] text-xs font-bold cursor-pointer"
                            >
                              Masquer
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </CardContent>
            </Card>

            <Card className="rounded-2xl border border-[#E8E5DE] ring-0 py-0 shadow-none">
              <CardContent className="p-6 space-y-4">
                <h2 className="text-base font-extrabold text-[#141413]">
                  Questions des apprenants
                </h2>
                <div className="space-y-4">
                  {(state?.lessonQuestions ?? []).map((q) => (
                    <div
                      key={q.id}
                      className="p-4 rounded-xl border border-[#E8E5DE] space-y-3"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-[#141413]">
                          {q.author} · {q.date}
                        </span>
                        <Badge
                          variant="secondary"
                          className={`px-2 py-0.5 rounded font-bold h-auto ${
                            q.status === 'Répondu'
                              ? 'bg-[#EAF7EF] text-[#1D9A56]'
                              : 'bg-[#FEF3C7] text-[#B45309]'
                          }`}
                        >
                          {q.status}
                        </Badge>
                      </div>
                      <p className="text-sm text-[#141413]">{q.content}</p>
                      <div className="flex gap-2">
                        <Input
                          type="text"
                          value={replyByQ[q.id] ?? ''}
                          onChange={(e) =>
                            setReplyByQ((prev) => ({ ...prev, [q.id]: e.target.value }))
                          }
                          placeholder="Répondre en tant qu'équipe Learnity..."
                          className="flex-1 h-9 px-3 rounded-xl border-[#D8D4CC] text-xs"
                        />
                        <Button
                          type="button"
                          onClick={() => handleAnswerQuestion(q.id)}
                          className="px-4 h-9 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
                        >
                          Répondre
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Card className="rounded-2xl border border-[#E8E5DE] ring-0 py-0 shadow-none">
              <CardContent className="p-6 space-y-4">
                <h2 className="text-base font-extrabold text-[#141413]">
                  Messages de contact ({(state?.contactMessages ?? []).length})
                </h2>
                {(state?.contactMessages ?? []).length === 0 ? (
                  <p className="text-xs text-[#6E6B65]">Aucun message reçu pour le moment.</p>
                ) : (
                  <div className="space-y-3">
                    {(state?.contactMessages ?? []).map((msg) => (
                      <div
                        key={msg.id}
                        className="p-4 rounded-xl border border-[#E8E5DE] flex flex-col sm:flex-row sm:items-start justify-between gap-4"
                      >
                        <div className="space-y-1.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-bold text-[#141413]">{msg.name}</span>
                            <span className="text-[#6E6B65]">· {msg.email}</span>
                            <span className="text-[#6E6B65]">· {msg.date}</span>
                            <Badge
                              variant="secondary"
                              className={`px-2 py-0.5 rounded font-bold text-[10px] h-auto ${
                                msg.status === 'Traité'
                                  ? 'bg-[#EAF7EF] text-[#1D9A56]'
                                  : 'bg-[#FEF3C7] text-[#B45309]'
                              }`}
                            >
                              {msg.status}
                            </Badge>
                          </div>
                          <p className="text-xs font-bold text-[#FF5218]">{msg.subject}</p>
                          <p className="text-sm text-[#3D3B37] whitespace-pre-wrap">{msg.message}</p>
                        </div>

                        <Button
                          type="button"
                          variant={msg.status === 'Traité' ? 'outline' : 'default'}
                          size="xs"
                          onClick={() =>
                            handleContactStatus(
                              msg.id,
                              msg.status === 'Traité' ? 'Nouveau' : 'Traité'
                            )
                          }
                          className={`px-3 h-8 rounded-lg text-xs font-bold shrink-0 cursor-pointer ${
                            msg.status === 'Traité'
                              ? 'border-[#D8D4CC]'
                              : 'bg-[#141413] hover:bg-[#2A2926] text-white'
                          }`}
                        >
                          {msg.status === 'Traité' ? 'Rouvrir' : 'Marquer traité'}
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            <Card className="rounded-2xl border border-[#E8E5DE] ring-0 py-0 shadow-none">
              <CardContent className="p-6 space-y-3">
                <h2 className="text-base font-extrabold text-[#141413]">
                  Journal d&apos;audit (ADM-12)
                </h2>
                <div className="divide-y divide-[#F1EFEA] text-xs">
                  {(state?.auditLogs ?? []).map((log) => (
                    <div key={log.id} className="py-2.5 flex items-center justify-between gap-4">
                      <span>
                        <strong className="text-[#141413]">{log.action}</strong> — {log.target}
                      </span>
                      <span className="text-[#6E6B65]">
                        {log.actor} · {log.date}
                      </span>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>

      {/* Create Quiz Dialog */}
      <Dialog open={createQuizOpen} onOpenChange={setCreateQuizOpen}>
        <DialogContent className="sm:max-w-md rounded-2xl border border-[#E8E5DE] bg-white p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-extrabold text-[#141413]">
              Créer un nouveau quiz
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateQuiz} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="cq-title" className="text-xs font-semibold text-[#141413]">
                Titre du quiz
              </Label>
              <Input
                id="cq-title"
                type="text"
                required
                value={newQuizTitle}
                onChange={(e) => setNewQuizTitle(e.target.value)}
                placeholder="Ex. Quiz · Paiement Mobile Money"
                className="h-10 px-3 rounded-xl border-[#D8D4CC] text-sm"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cq-course" className="text-xs font-semibold text-[#141413]">
                Formation associée
              </Label>
              <Select
                value={newQuizCourseId}
                onValueChange={(v) => {
                  if (v !== null) {
                    setNewQuizCourseId(v);
                    const chs = allCourses.find((c) => c.id === v)?.chapters ?? [];
                    setNewQuizChapterId(chs[0]?.id ?? '__all__');
                  }
                }}
              >
                <SelectTrigger id="cq-course" className="w-full !h-10 px-3 rounded-xl border-[#D8D4CC] bg-white text-xs">
                  <SelectValue>
                    {allCourses.find((c) => c.id === newQuizCourseId)?.title ?? 'Formation'}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent className="rounded-xl border-[#E8E5DE] bg-white">
                  {allCourses.map((c) => (
                    <SelectItem key={c.id} value={c.id} className="text-xs">
                      {c.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cq-ch" className="text-xs font-semibold text-[#141413]">
                Section / Chapitre ciblé
              </Label>
              <Select
                value={newQuizChapterId}
                onValueChange={(v) => {
                  if (v !== null) setNewQuizChapterId(v);
                }}
              >
                <SelectTrigger id="cq-ch" className="w-full !h-10 px-3 rounded-xl border-[#D8D4CC] bg-white text-xs">
                  <SelectValue>
                    {newQuizChapterId === '__all__'
                      ? 'Tous les chapitres (Test final)'
                      : (allCourses
                          .find((c) => c.id === newQuizCourseId)
                          ?.chapters.find((ch) => ch.id === newQuizChapterId)?.title ?? 'Chapitre')}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent className="rounded-xl border-[#E8E5DE] bg-white">
                  {(allCourses.find((c) => c.id === newQuizCourseId)?.chapters ?? []).map((ch) => (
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
                <Label htmlFor="cq-pass" className="text-xs font-semibold text-[#141413]">
                  Seuil réussite (%)
                </Label>
                <Input
                  id="cq-pass"
                  type="number"
                  min={10}
                  max={100}
                  value={newQuizPass}
                  onChange={(e) => setNewQuizPass(e.target.value)}
                  className="h-10 px-3 rounded-xl border-[#D8D4CC] text-xs font-mono"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cq-xp" className="text-xs font-semibold text-[#141413]">
                  Récompense XP
                </Label>
                <Input
                  id="cq-xp"
                  type="number"
                  min={10}
                  value={newQuizXp}
                  onChange={(e) => setNewQuizXp(e.target.value)}
                  className="h-10 px-3 rounded-xl border-[#D8D4CC] text-xs font-mono"
                />
              </div>
            </div>
            <DialogFooter className="bg-transparent border-t-0 p-0 m-0 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateQuizOpen(false)}
                className="rounded-xl border-[#D8D4CC] text-xs font-bold cursor-pointer"
              >
                Annuler
              </Button>
              <Button
                type="submit"
                className="rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
              >
                Créer le quiz
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Quiz Meta Dialog */}
      <Dialog open={Boolean(editQuizMeta)} onOpenChange={(o) => !o && setEditQuizMeta(null)}>
        <DialogContent className="sm:max-w-md rounded-2xl border border-[#E8E5DE] bg-white p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-extrabold text-[#141413]">
              Paramètres du quiz
            </DialogTitle>
          </DialogHeader>
          {editQuizMeta && (
            <form onSubmit={handleUpdateQuiz} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="eq-title" className="text-xs font-semibold text-[#141413]">Titre</Label>
                <Input
                  id="eq-title"
                  type="text"
                  required
                  value={editQuizMeta.title}
                  onChange={(e) => setEditQuizMeta({ ...editQuizMeta, title: e.target.value })}
                  className="h-10 px-3 rounded-xl border-[#D8D4CC] text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="eq-course" className="text-xs font-semibold text-[#141413]">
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
                  <SelectTrigger id="eq-course" className="w-full !h-10 px-3 rounded-xl border-[#D8D4CC] bg-white text-xs">
                    <SelectValue>
                      {allCourses.find((c) => c.id === editQuizMeta.courseId)?.title ?? 'Formation'}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent className="rounded-xl border-[#E8E5DE] bg-white">
                    {allCourses.map((c) => (
                      <SelectItem key={c.id} value={c.id} className="text-xs">
                        {c.title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="eq-ch" className="text-xs font-semibold text-[#141413]">
                  Chapitre / Scope
                </Label>
                <Select
                  value={editQuizMeta.chapterId}
                  onValueChange={(v) => {
                    if (v !== null) setEditQuizMeta({ ...editQuizMeta, chapterId: v });
                  }}
                >
                  <SelectTrigger id="eq-ch" className="w-full !h-10 px-3 rounded-xl border-[#D8D4CC] bg-white text-xs">
                    <SelectValue>
                      {editQuizMeta.chapterId === '__all__'
                        ? 'Tous les chapitres (Test final)'
                        : (allCourses
                            .find((c) => c.id === editQuizMeta.courseId)
                            ?.chapters.find((ch) => ch.id === editQuizMeta.chapterId)?.title ??
                          'Chapitre')}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent className="rounded-xl border-[#E8E5DE] bg-white">
                    {(allCourses.find((c) => c.id === editQuizMeta.courseId)?.chapters ?? []).map(
                      (ch) => (
                        <SelectItem key={ch.id} value={ch.id} className="text-xs">
                          {String(ch.order).padStart(2, '0')} · {ch.title}
                        </SelectItem>
                      )
                    )}
                    <SelectItem value="__all__" className="text-xs font-bold">
                      Tous les chapitres (Test final)
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="eq-pass" className="text-xs font-semibold text-[#141413]">Seuil %</Label>
                  <Input
                    id="eq-pass"
                    type="number"
                    value={editQuizMeta.passScorePercent}
                    onChange={(e) =>
                      setEditQuizMeta({
                        ...editQuizMeta,
                        passScorePercent: Number(e.target.value) || 60,
                      })
                    }
                    className="h-10 px-3 rounded-xl border-[#D8D4CC] text-xs font-mono"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="eq-xp" className="text-xs font-semibold text-[#141413]">XP</Label>
                  <Input
                    id="eq-xp"
                    type="number"
                    value={editQuizMeta.xpReward}
                    onChange={(e) =>
                      setEditQuizMeta({
                        ...editQuizMeta,
                        xpReward: Number(e.target.value) || 50,
                      })
                    }
                    className="h-10 px-3 rounded-xl border-[#D8D4CC] text-xs font-mono"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="eq-dur" className="text-xs font-semibold text-[#141413]">Durée (s)</Label>
                  <Input
                    id="eq-dur"
                    type="number"
                    value={editQuizMeta.durationSeconds}
                    onChange={(e) =>
                      setEditQuizMeta({
                        ...editQuizMeta,
                        durationSeconds: Number(e.target.value) || 600,
                      })
                    }
                    className="h-10 px-3 rounded-xl border-[#D8D4CC] text-xs font-mono"
                  />
                </div>
              </div>
              <DialogFooter className="bg-transparent border-t-0 p-0 m-0 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditQuizMeta(null)}
                  className="rounded-xl border-[#D8D4CC] text-xs font-bold cursor-pointer"
                >
                  Annuler
                </Button>
                <Button
                  type="submit"
                  className="rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
                >
                  Enregistrer
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Edit Question Dialog */}
      <Dialog
        open={Boolean(editQuestionTarget)}
        onOpenChange={(o) => !o && setEditQuestionTarget(null)}
      >
        <DialogContent className="sm:max-w-lg rounded-2xl border border-[#E8E5DE] bg-white p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-extrabold text-[#141413]">
              Modifier la question
            </DialogTitle>
          </DialogHeader>
          {editQuestionTarget && (
            <form onSubmit={handleUpdateQuestion} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="edq-prompt" className="text-xs font-semibold text-[#141413]">Énoncé</Label>
                <Textarea
                  id="edq-prompt"
                  rows={2}
                  required
                  value={editQuestionTarget.prompt}
                  onChange={(e) =>
                    setEditQuestionTarget({ ...editQuestionTarget, prompt: e.target.value })
                  }
                  className="p-3 rounded-xl border-[#D8D4CC] text-xs"
                />
              </div>
              <div className="space-y-2">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#6E6B65]">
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
                      className="flex-1 h-9 px-3 rounded-xl border-[#D8D4CC] text-xs font-mono"
                    />
                  </div>
                ))}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edq-hint" className="text-xs font-semibold text-[#141413]">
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
                  className="h-9 px-3 rounded-xl border-[#D8D4CC] text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edq-exp" className="text-xs font-semibold text-[#141413]">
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
                  className="p-3 rounded-xl border-[#D8D4CC] text-xs"
                />
              </div>
              <DialogFooter className="bg-transparent border-t-0 p-0 m-0 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditQuestionTarget(null)}
                  className="rounded-xl border-[#D8D4CC] text-xs font-bold cursor-pointer"
                >
                  Annuler
                </Button>
                <Button
                  type="submit"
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
        <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-[#E8E5DE] bg-white p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-extrabold text-[#141413] flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#FF5218]" />
              <span>Générer des questions pour « {activeQuiz?.title} »</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-[#6E6B65]">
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
                <Label htmlFor="aig-cnt" className="text-xs font-semibold text-[#141413]">
                  Nombre
                </Label>
                <Select
                  value={aiGenCount}
                  onValueChange={(v) => {
                    if (v !== null) setAiGenCount(v);
                  }}
                >
                  <SelectTrigger id="aig-cnt" className="w-full !h-10 px-3 rounded-xl border-[#D8D4CC] bg-white text-xs">
                    <SelectValue>{aiGenCount} questions</SelectValue>
                  </SelectTrigger>
                  <SelectContent className="rounded-xl border-[#E8E5DE] bg-white">
                    {['2', '3', '4', '5'].map((n) => (
                      <SelectItem key={n} value={n} className="text-xs">
                        {n} questions
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="aig-focus" className="text-xs font-semibold text-[#141413]">
                  Focus souhaité (optionnel)
                </Label>
                <div className="flex gap-2">
                  <Input
                    id="aig-focus"
                    type="text"
                    value={aiGenFocus}
                    onChange={(e) => setAiGenFocus(e.target.value)}
                    placeholder="Ex. Cas limites, syntaxe, erreurs classiques..."
                    className="h-10 px-3 rounded-xl border-[#D8D4CC] text-xs flex-1"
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
                    className="p-3.5 rounded-xl border border-[#E8E5DE] bg-[#FAF8F5] space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-bold text-[#141413]">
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
                              : 'bg-white border-[#E8E5DE] text-[#5C5953]'
                          }`}
                        >
                          {ch.label}. {ch.text}
                        </div>
                      ))}
                    </div>
                    <p className="text-[11px] text-[#3D3B37]">
                      <strong className="text-[#141413]">Explication :</strong> {q.explanation}
                    </p>
                    <label className="flex items-center gap-2 pt-1 text-xs font-bold text-[#141413] cursor-pointer">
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
                className="rounded-xl border-[#D8D4CC] text-xs font-bold cursor-pointer"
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

      {/* Learner Details Dialog */}
      <Dialog open={Boolean(detailUser)} onOpenChange={(o) => !o && setDetailUser(null)}>
        <DialogContent className="sm:max-w-lg rounded-2xl border border-[#E8E5DE] bg-white p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-extrabold text-[#141413]">
              Fiche apprenant · {detailUser?.name}
            </DialogTitle>
            <DialogDescription className="text-xs text-[#6E6B65]">
              {detailUser?.email} · Série {detailUser?.streakDays ?? 0} j.
            </DialogDescription>
          </DialogHeader>
          {detailUser && (
            <div className="space-y-4">
              <div className="rounded-xl bg-[#FAF8F5] border border-[#E8E5DE] p-4 grid grid-cols-2 gap-3 text-xs">
                <div>
                  <p className="text-[#6E6B65]">Objectif</p>
                  <p className="font-bold text-[#141413]">{detailUser.goal}</p>
                </div>
                <div>
                  <p className="text-[#6E6B65]">Niveau déclaré</p>
                  <p className="font-bold text-[#141413]">{detailUser.level}</p>
                </div>
                <div className="col-span-2">
                  <p className="text-[#6E6B65]">Parcours UNCHK</p>
                  <p className="font-bold text-[#141413]">
                    {detailUser.academic.isStudent
                      ? `${detailUser.academic.filiere} · ${detailUser.academic.level} ${detailUser.academic.semester}`
                      : 'Apprenant indépendant'}
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#6E6B65]">
                  ACCÈS &amp; ABONNEMENTS
                </p>
                {(state?.allEntitlements ?? []).filter((e) => e.userId === detailUser.id).length ===
                0 ? (
                  <p className="text-xs text-[#6E6B65]">Aucun abonnement actif (compte gratuit).</p>
                ) : (
                  <div className="space-y-2">
                    {(state?.allEntitlements ?? [])
                      .filter((e) => e.userId === detailUser.id)
                      .map((ent) => (
                        <div
                          key={ent.id}
                          className="p-3 rounded-xl border border-[#E8E5DE] flex items-center justify-between gap-2 text-xs"
                        >
                          <div>
                            <p className="font-bold text-[#141413]">
                              {ent.scope === 'all_courses'
                                ? 'Premium Formations'
                                : ent.scope === 'reinforcement'
                                  ? 'Renforcement UNCHK'
                                  : `Cours (${ent.courseId})`}
                            </p>
                            <p className="text-[11px] text-[#6E6B65]">
                              {ent.active ? 'Actif' : 'Révoqué / Expiré'} · fin{' '}
                              {ent.endsAt
                                ? new Date(ent.endsAt).toLocaleDateString('fr-FR')
                                : 'Illimité'}
                            </p>
                          </div>
                          {ent.active && (
                            <Button
                              type="button"
                              variant="outline"
                              size="xs"
                              onClick={() => handleRevokeEntitlement(ent.id)}
                              className="px-2.5 h-7 rounded-lg border-[#D8D4CC] text-[#D9383A] text-xs font-bold cursor-pointer"
                            >
                              Révoquer
                            </Button>
                          )}
                        </div>
                      ))}
                  </div>
                )}
              </div>

              <DialogFooter className="bg-transparent border-t-0 p-0 m-0 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => handleGrant(detailUser.id, 'all_courses')}
                  className="rounded-xl border-[#D8D4CC] text-xs font-bold cursor-pointer"
                >
                  +30j Premium
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => handleGrant(detailUser.id, 'reinforcement')}
                  className="rounded-xl border-[#D8D4CC] text-xs font-bold cursor-pointer"
                >
                  +30j Renfo
                </Button>
                <Button
                  type="button"
                  onClick={() => setDetailUser(null)}
                  className="rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
                >
                  Fermer
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Edit Plan / Offre Dialog */}
      <Dialog open={Boolean(editPlan)} onOpenChange={(o) => !o && setEditPlan(null)}>
        <DialogContent className="sm:max-w-md rounded-2xl border border-[#E8E5DE] bg-white p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-extrabold text-[#141413]">
              Modifier l&apos;offre tarifaire
            </DialogTitle>
          </DialogHeader>
          {editPlan && (
            <form onSubmit={handleUpdatePlan} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="ep-name" className="text-xs font-semibold text-[#141413]">Nom</Label>
                <Input
                  id="ep-name"
                  type="text"
                  required
                  value={editPlan.name}
                  onChange={(e) => setEditPlan({ ...editPlan, name: e.target.value })}
                  className="h-10 px-3 rounded-xl border-[#D8D4CC] text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="ep-price" className="text-xs font-semibold text-[#141413]">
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
                    className="h-10 px-3 rounded-xl border-[#D8D4CC] text-xs font-mono"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ep-period" className="text-xs font-semibold text-[#141413]">
                    Périodicité
                  </Label>
                  <Input
                    id="ep-period"
                    type="text"
                    value={editPlan.periodLabel}
                    onChange={(e) => setEditPlan({ ...editPlan, periodLabel: e.target.value })}
                    className="h-10 px-3 rounded-xl border-[#D8D4CC] text-xs"
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ep-badge" className="text-xs font-semibold text-[#141413]">
                  Badge promo (optionnel)
                </Label>
                <Input
                  id="ep-badge"
                  type="text"
                  value={editPlan.discountBadge ?? ''}
                  onChange={(e) => setEditPlan({ ...editPlan, discountBadge: e.target.value })}
                  placeholder="Ex. 2 mois offerts"
                  className="h-10 px-3 rounded-xl border-[#D8D4CC] text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ep-desc" className="text-xs font-semibold text-[#141413]">
                  Description
                </Label>
                <Textarea
                  id="ep-desc"
                  rows={2}
                  value={editPlan.description}
                  onChange={(e) => setEditPlan({ ...editPlan, description: e.target.value })}
                  className="p-3 rounded-xl border-[#D8D4CC] text-xs"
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
                <Label htmlFor="ep-hi" className="text-xs font-medium text-[#141413] cursor-pointer">
                  Mettre en avant sur les pages tarifs
                </Label>
              </div>
              <DialogFooter className="bg-transparent border-t-0 p-0 m-0 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditPlan(null)}
                  className="rounded-xl border-[#D8D4CC] text-xs font-bold cursor-pointer"
                >
                  Annuler
                </Button>
                <Button
                  type="submit"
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
