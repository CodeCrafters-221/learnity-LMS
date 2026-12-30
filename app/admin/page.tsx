'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import {
  ArrowRight,
  Bell,
  BookOpen,
  CheckCircle2,
  Clock,
  CreditCard,
  Mail,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import { useConvexAuth, useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { isConvexAuthConfigured } from '@/lib/convex/config';
import { AdminPagination } from '@/components/admin/AdminPagination';
import { AdminShell } from '@/components/layout/AdminShell';
import { useAppState } from '@/components/providers/AppProvider';
import { isStaffRole } from '@/lib/core/rbac';
import { getSubscriptionStatus } from '@/lib/core/subscription';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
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
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';

const ADMIN_TECH_OPTIONS = ['JavaScript', 'React', 'Next.js', 'Node.js', 'Flutter'];

const FRENCH_MONTHS: Record<string, number> = {
  janv: 0,
  févr: 1,
  fevr: 1,
  mars: 2,
  avr: 3,
  mai: 4,
  juin: 5,
  juil: 6,
  août: 7,
  aout: 7,
  sept: 8,
  oct: 9,
  nov: 10,
  déc: 11,
  dec: 11,
};

function parseRecordDate(dateStr: string): Date | null {
  if (!dateStr) return null;
  if (dateStr.toLowerCase().includes('aujourd')) return new Date();
  const iso = Date.parse(dateStr);
  if (!Number.isNaN(iso)) return new Date(iso);
  const m = dateStr
    .toLowerCase()
    .replace(/\./g, '')
    .match(/^(\d{1,2})\s+([a-zéû]+)\s+(\d{4})$/);
  if (!m) return null;
  const monthIdx = FRENCH_MONTHS[m[2]];
  if (monthIdx === undefined) return null;
  return new Date(Number(m[3]), monthIdx, Number(m[1]));
}

export default function AdminDashboardPage() {
  const { state, setStateDirect } = useAppState();
  const convexAuth = isConvexAuthConfigured();
  const { isAuthenticated: isConvexAuthenticated } = useConvexAuth();
  const convexMe = useQuery(
    api.users.me,
    convexAuth && isConvexAuthenticated ? {} : 'skip'
  );
  const isConvexAdmin =
    convexMe?.roleName === 'Admin' || convexMe?.roleName === 'SuperAdmin';
  const convexContactMessages = useQuery(
    api.contactMessages.listAll,
    convexAuth && isConvexAuthenticated && isConvexAdmin ? {} : 'skip'
  );
  const [period, setPeriod] = useState<'7j' | '30j' | '12m'>('30j');
  const [creatingCourse, setCreatingCourse] = useState(false);
  const [syncingConvex, setSyncingConvex] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newTech, setNewTech] = useState('JavaScript');

  // Courses filter & pagination
  const [courseSearch, setCourseSearch] = useState('');
  const [courseStatusFilter, setCourseStatusFilter] = useState<'all' | 'Publié' | 'Brouillon'>('all');
  const [coursePage, setCoursePage] = useState(1);
  const [coursePageSize, setCoursePageSize] = useState(6);

  const now = new Date();
  const periodDays = period === '7j' ? 7 : period === '30j' ? 30 : 365;
  const cutoffMs = now.getTime() - periodDays * 24 * 60 * 60 * 1000;

  const learners = (state?.allUsers ?? []).filter((u) => !isStaffRole(u.role));
  const newUsers = learners.filter((u) => {
    const match = u.id.match(/^user_(\d{10,})$/);
    if (match) {
      return Number(match[1]) >= cutoffMs;
    }
    return period !== '7j';
  }).length;

  const allEntitlements = state?.allEntitlements ?? [];
  const entitlementStatuses = allEntitlements
    .filter((e) => e.active)
    .map((e) => getSubscriptionStatus(e, now));
  const activeSubs = entitlementStatuses.filter(
    (s) => s.status === 'active' || s.status === 'grace'
  ).length;
  const graceSubs = entitlementStatuses.filter((s) => s.status === 'grace').length;
  const expiring = entitlementStatuses.filter((s) => s.needsReminderJ3).length;

  const paidPayments = (state?.payments ?? []).filter((p) => p.status === 'paid');
  const revenue = paidPayments
    .filter((p) => {
      if (period === '12m') return true;
      const d = parseRecordDate(p.date);
      if (!d) return true;
      return d.getTime() >= cutoffMs;
    })
    .reduce((sum, p) => sum + p.amountFcfa, 0);

  const metrics = { newUsers, activeSubs, graceSubs, revenue, expiring };
  const courses = useMemo(() => state?.courses ?? [], [state?.courses]);
  const pendingPayments = (state?.payments ?? []).filter((p) => p.status === 'pending');
  const newContactCount = convexAuth
    ? isConvexAdmin
      ? (convexContactMessages ?? []).filter((m) => m.status === 'Nouveau').length
      : 0
    : (state?.contactMessages ?? []).filter((m) => m.status === 'Nouveau').length;
  const pendingAiDraftsCount = (state?.aiQuizDrafts ?? []).filter(
    (d) => d.status !== 'published'
  ).length;
  const pendingReviewsCount = (state?.allReviews ?? []).filter((r) => r.status === 'En attente').length;
  const pendingQuestionsCount = (state?.lessonQuestions ?? []).filter((q) => q.status === 'En attente').length;

  const filteredCourses = useMemo(() => {
    const q = courseSearch.trim().toLowerCase();
    return courses.filter((c) => {
      if (courseStatusFilter !== 'all' && c.status !== courseStatusFilter) return false;
      if (q) {
        return `${c.title} ${c.domain} ${c.technology}`.toLowerCase().includes(q);
      }
      return true;
    });
  }, [courses, courseSearch, courseStatusFilter]);

  const paginatedCourses = filteredCourses.slice(
    (coursePage - 1) * coursePageSize,
    coursePage * coursePageSize
  );

  const attentionItems = [
    pendingPayments.length > 0 && {
      key: 'payments',
      icon: CreditCard,
      tone: 'peach' as const,
      title: `${pendingPayments.length} paiement${pendingPayments.length > 1 ? 's' : ''} en attente`,
      subtitle: `${pendingPayments[0].userName} · ${pendingPayments[0].label}`,
      href: '/admin/gestion?tab=paiements',
    },
    newContactCount > 0 && {
      key: 'contact',
      icon: Mail,
      tone: 'peach' as const,
      title: `${newContactCount} message${newContactCount > 1 ? 's' : ''} de contact`,
      subtitle: 'En attente de réponse',
      href: '/admin/gestion?tab=moderation',
    },
    pendingReviewsCount + pendingQuestionsCount > 0 && {
      key: 'moderation',
      icon: BookOpen,
      tone: 'amber' as const,
      title: `${pendingReviewsCount + pendingQuestionsCount} élément${pendingReviewsCount + pendingQuestionsCount > 1 ? 's' : ''} à modérer`,
      subtitle: `${pendingReviewsCount} avis · ${pendingQuestionsCount} question${pendingQuestionsCount > 1 ? 's' : ''}`,
      href: '/admin/gestion?tab=moderation',
    },
    pendingAiDraftsCount > 0 && {
      key: 'ai',
      icon: Sparkles,
      tone: 'amber' as const,
      title: `${pendingAiDraftsCount} brouillon${pendingAiDraftsCount > 1 ? 's' : ''} de quiz IA`,
      subtitle: 'Validation humaine requise',
      href: '/admin/gestion?tab=quiz',
    },
  ].filter(Boolean) as {
    key: string;
    icon: React.ComponentType<{ className?: string }>;
    tone: 'peach' | 'amber';
    title: string;
    subtitle: string;
    href: string;
  }[];

  const recentActivity = (state?.auditLogs ?? []).slice(0, 6);

  const handleVerifyPayment = async (paymentId: string, reference?: string) => {
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'verify_payment', paymentId, reference }),
    });
    if (res.ok) {
      const data = await res.json();
      setStateDirect(data.state);
      toast.success('Paiement vérifié et synchronisé.');
    } else {
      const err = await res.json().catch(() => null);
      toast.error(err?.error ?? 'Impossible de revérifier ce paiement.');
    }
  };

  const handleCreateCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'create_course',
        title: newTitle,
        technology: newTech,
        domain: 'Développement web',
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setStateDirect(data.state);
      toast.success(`Brouillon « ${newTitle.trim()} » créé.`);
      setNewTitle('');
      setCreatingCourse(false);
    } else {
      toast.error('Impossible de créer le brouillon de cours.');
    }
  };

  const handleSyncConvex = async () => {
    setSyncingConvex(true);
    try {
      const res = await fetch('/api/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'sync_courses_to_convex' }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        if (data.state) setStateDirect(data.state);
        toast.success(
          `${data.syncedCount ?? 0} cours synchronisé${(data.syncedCount ?? 0) > 1 ? 's' : ''} vers Convex.`
        );
      } else {
        toast.error(data.error ?? 'Échec de synchronisation vers Convex.');
      }
    } catch {
      toast.error('Impossible de contacter le serveur pour synchroniser Convex.');
    } finally {
      setSyncingConvex(false);
    }
  };

  return (
    <AdminShell>
      <div className="space-y-6">
        {/* Top Row */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
              Tableau de bord
            </h1>
            <p className="text-sm text-muted-foreground">
              Vue d&apos;ensemble de l&apos;activité, des cours et des actions en attente.
            </p>
          </div>
          <Tabs
            value={period}
            onValueChange={(value) => {
              if (value === '7j' || value === '30j' || value === '12m') {
                setPeriod(value);
              }
            }}
          >
            <TabsList className="inline-flex !h-10 items-center gap-1 p-1 rounded-2xl bg-muted">
              <TabsTrigger
                value="7j"
                className="px-3.5 py-1.5 rounded-xl text-xs font-semibold text-muted-foreground data-active:bg-white data-active:text-[#141413] data-active:shadow-xs cursor-pointer"
              >
                7 jours
              </TabsTrigger>
              <TabsTrigger
                value="30j"
                className="px-3.5 py-1.5 rounded-xl text-xs font-semibold text-muted-foreground data-active:bg-white data-active:text-[#141413] data-active:shadow-xs cursor-pointer"
              >
                30 jours
              </TabsTrigger>
              <TabsTrigger
                value="12m"
                className="px-3.5 py-1.5 rounded-xl text-xs font-semibold text-muted-foreground data-active:bg-white data-active:text-[#141413] data-active:shadow-xs cursor-pointer"
              >
                12 mois
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </div>

        {/* Soft Action Alerts Strip */}
        {attentionItems.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
            {attentionItems.map((item) => {
              const Icon = item.icon;
              const isPeach = item.tone === 'peach';
              return (
                <Link
                  key={item.key}
                  href={item.href}
                  className={`group rounded-2xl px-4 py-3.5 border flex items-center justify-between gap-3 transition-all duration-150 ${
                    isPeach
                      ? 'bg-[#FFF5F0] border-[#F4C8B4] hover:border-[#E59D7E]'
                      : 'bg-[#FFFBF2] border-[#F0DEC0] hover:border-[#DFBE88]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        isPeach
                          ? 'bg-[#FFE6DA] text-[#D94312]'
                          : 'bg-[#FBF0D9] text-[#B45309]'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-foreground truncate">{item.title}</p>
                      <p className="text-[11px] text-muted-foreground truncate">{item.subtitle}</p>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-[#8E8A82] group-hover:text-[#141413] group-hover:translate-x-0.5 transition-all shrink-0" />
                </Link>
              );
            })}
          </div>
        )}

        {/* 4 Soft KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <Card className="rounded-2xl border border-border bg-white ring-0 py-0 shadow-[0_1px_2px_rgba(20,20,19,0.03)] hover:shadow-[0_4px_14px_rgba(20,20,19,0.05)] transition-shadow">
            <CardContent className="p-5 space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Nouveaux inscrits
                </p>
                <span className="w-8 h-8 rounded-xl bg-muted text-foreground flex items-center justify-center">
                  <UserPlus className="w-4 h-4" />
                </span>
              </div>
              <p className="text-3xl font-extrabold text-foreground tabular-nums tracking-tight">
                {metrics.newUsers}
              </p>
              <p className="text-xs text-[#8E8A82]">Sur la période sélectionnée</p>
            </CardContent>
          </Card>

          <Card className="rounded-2xl border border-border bg-white ring-0 py-0 shadow-[0_1px_2px_rgba(20,20,19,0.03)] hover:shadow-[0_4px_14px_rgba(20,20,19,0.05)] transition-shadow">
            <CardContent className="p-5 space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Abonnés actifs
                </p>
                <span className="w-8 h-8 rounded-xl bg-[#EAF7EF] text-[#1D9A56] flex items-center justify-center">
                  <Users className="w-4 h-4" />
                </span>
              </div>
              <p className="text-3xl font-extrabold text-foreground tabular-nums tracking-tight">
                {metrics.activeSubs}
              </p>
              <p className="text-xs text-muted-foreground">
                dont {metrics.graceSubs} en période de grâce
              </p>
            </CardContent>
          </Card>

          <Card className="rounded-2xl border border-border bg-white ring-0 py-0 shadow-[0_1px_2px_rgba(20,20,19,0.03)] hover:shadow-[0_4px_14px_rgba(20,20,19,0.05)] transition-shadow">
            <CardContent className="p-5 space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Revenus
                </p>
                <span className="w-8 h-8 rounded-xl bg-muted text-foreground flex items-center justify-center">
                  <Wallet className="w-4 h-4" />
                </span>
              </div>
              <p className="text-2xl sm:text-[28px] font-extrabold text-foreground tabular-nums tracking-tight">
                {metrics.revenue.toLocaleString('fr-FR')} <span className="text-sm font-semibold text-muted-foreground">FCFA</span>
              </p>
              <p className="text-xs text-muted-foreground">Wave · Orange Money · carte</p>
            </CardContent>
          </Card>

          <Card className="rounded-2xl bg-[#FFF6F1] border border-[#F3D1C0] ring-0 py-0 shadow-[0_1px_2px_rgba(217,67,18,0.04)]">
            <CardContent className="p-5 space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#D94312]">
                  Expirent sous 3 j
                </p>
                <span className="w-8 h-8 rounded-xl bg-[#FFE7DC] text-[#D94312] flex items-center justify-center">
                  <Clock className="w-4 h-4" />
                </span>
              </div>
              <p className="text-3xl font-extrabold text-foreground tabular-nums tracking-tight">
                {metrics.expiring}
              </p>
              <p className="text-xs text-[#C4502A]">Rappel envoyé automatiquement</p>
            </CardContent>
          </Card>
        </div>

        {/* Paiements en attente mis en avant dès qu'il y en a */}
        {pendingPayments.length > 0 && (
          <Card className="rounded-2xl border border-[#F3D1C0] bg-[#FFFBF8] ring-0 py-0 shadow-[0_1px_2px_rgba(217,67,18,0.05)]">
            <CardHeader className="px-6 pt-5 pb-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base font-bold text-foreground flex items-center gap-2">
                    <Bell className="w-4 h-4 text-[#D94312]" />
                    <span>Paiements WhatsApp à valider ({pendingPayments.length})</span>
                  </CardTitle>
                  <CardDescription className="text-xs text-muted-foreground mt-0.5">
                    Nouvelles demandes reçues — vérifie le reçu Wave / Orange Money avant d&apos;activer l&apos;accès.
                  </CardDescription>
                </div>
                <Link
                  href="/admin/gestion?tab=paiements"
                  className="text-xs font-semibold text-[#D94312] hover:underline inline-flex items-center gap-1"
                >
                  <span>Tout voir</span>
                  <ArrowRight className="w-3 h-3" />
                </Link>
              </div>
            </CardHeader>

            <CardContent className="px-6 pb-5 pt-2">
              <div className="space-y-2.5">
                {pendingPayments.map((p) => (
                  <div
                    key={p.id}
                    className="rounded-2xl border border-[#EFE3DC] bg-white px-4 py-3.5 flex flex-wrap items-center justify-between gap-4"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <Badge
                          variant="secondary"
                          className="px-2 py-0.5 rounded-full bg-[#FEF3C7] text-[#B45309] font-semibold h-auto"
                        >
                          En attente
                        </Badge>
                        <span className="font-bold text-foreground">{p.userName}</span>
                        <span className="text-[#8E8A82]">·</span>
                        <span className="font-mono font-semibold text-[#4A4741]">{p.reference}</span>
                        <span className="text-[#8E8A82]">· {p.date}</span>
                      </div>
                      <p className="text-xs text-[#4A4741]">
                        {p.label} ·{' '}
                        <strong className="font-mono text-foreground">
                          {p.amountFcfa.toLocaleString('fr-FR')} FCFA
                        </strong>{' '}
                        ·{' '}
                        {p.method === 'whatsapp'
                          ? 'WhatsApp'
                          : p.method === 'orange_money'
                            ? 'Orange Money'
                            : p.method === 'paydunya'
                              ? 'PayDunya'
                              : p.method === 'visa'
                                ? 'Carte Visa'
                                : 'Wave'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => handleVerifyPayment(p.id, p.reference)}
                        className="px-3.5 h-8 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-semibold cursor-pointer"
                      >
                        Valider (reçu)
                      </Button>
                      <Button
                        nativeButton={false}
                        variant="outline"
                        size="sm"
                        render={
                          <Link
                            href="/admin/gestion?tab=paiements"
                            className="px-3.5 h-8 rounded-xl border-border bg-white hover:bg-muted text-xs font-semibold text-foreground"
                          />
                        }
                      >
                        Détail
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Courses Table + Filters + Pagination */}
        <Card className="rounded-2xl border border-border bg-white ring-0 py-0 shadow-[0_1px_2px_rgba(20,20,19,0.03)] overflow-hidden">
          <CardHeader className="px-6 py-4 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <CardTitle className="text-base font-bold text-foreground">
                Catalogue des cours
              </CardTitle>
              <Badge
                variant="secondary"
                className="rounded-full bg-muted text-[#5C5953] text-[11px] font-semibold px-2.5 py-0.5 h-auto tabular-nums"
              >
                {courses.length}
              </Badge>
              <Link
                href="/admin/formations"
                className="text-xs font-semibold text-[#D94312] hover:underline inline-flex items-center gap-1"
              >
                <span>Tout gérer</span>
                <ArrowRight className="w-3 h-3" />
              </Link>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {/* IA ne pas enlever sans ma validation  */}
              {/* <Button
                type="button"
                variant="outline"
                disabled={syncingConvex}
                onClick={handleSyncConvex}
                className="px-3.5 h-9 rounded-xl border-border bg-white hover:bg-muted text-xs font-semibold text-foreground gap-1.5 cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${syncingConvex ? 'animate-spin' : ''}`}
                />
                <span>{syncingConvex ? 'Synchronisation…' : 'Synchroniser Convex'}</span>
              </Button> */}
              <Dialog open={creatingCourse} onOpenChange={setCreatingCourse}>
              <DialogTrigger
                render={
                  <Button
                    type="button"
                    className="px-4 h-9 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-semibold gap-1.5 cursor-pointer"
                  />
                }
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Nouveau cours</span>
              </DialogTrigger>
              <DialogContent className="sm:max-w-md rounded-2xl border border-border bg-white p-6">
                <DialogHeader>
                  <DialogTitle className="text-lg font-extrabold text-foreground">
                    Nouveau cours
                  </DialogTitle>
                  <DialogDescription className="text-xs text-muted-foreground">
                    Crée un brouillon de formation dans le catalogue Learnity.
                  </DialogDescription>
                </DialogHeader>
                <form onSubmit={handleCreateCourse} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label
                      htmlFor="admin-course-title"
                      className="text-xs font-semibold text-foreground"
                    >
                      Titre du nouveau cours
                    </Label>
                    <Input
                      id="admin-course-title"
                      type="text"
                      required
                      value={newTitle}
                      onChange={(e) => setNewTitle(e.target.value)}
                      placeholder="Ex. TypeScript pratique"
                      className="h-10 px-3 rounded-xl border-input bg-white text-sm"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label
                      htmlFor="admin-course-tech"
                      className="text-xs font-semibold text-foreground"
                    >
                      Technologie
                    </Label>
                    <Select
                      value={newTech}
                      onValueChange={(value) => {
                        if (value !== null) setNewTech(value);
                      }}
                    >
                      <SelectTrigger
                        id="admin-course-tech"
                        className="w-full !h-10 px-3 rounded-xl border-input bg-white text-sm"
                      >
                        <SelectValue>{newTech}</SelectValue>
                      </SelectTrigger>
                      <SelectContent className="rounded-xl border-border bg-white">
                        {ADMIN_TECH_OPTIONS.map((tech) => (
                          <SelectItem key={tech} value={tech} className="text-sm">
                            {tech}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <DialogFooter className="bg-transparent border-t-0 p-0 m-0 pt-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setCreatingCourse(false)}
                      className="rounded-xl border-input text-xs font-bold text-foreground cursor-pointer"
                    >
                      Annuler
                    </Button>
                    <Button
                      type="submit"
                      className="rounded-xl bg-[#FF5218] hover:bg-[#e1430f] text-white text-xs font-bold cursor-pointer"
                    >
                      Créer le brouillon
                    </Button>
                  </DialogFooter>
                </form>
              </DialogContent>
            </Dialog>
            </div>
          </CardHeader>

          <div className="px-6 py-3 bg-[#FCFBFA] border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative w-full sm:w-72">
              <Search className="w-3.5 h-3.5 text-[#8E8A82] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                type="search"
                value={courseSearch}
                onChange={(e) => {
                  setCourseSearch(e.target.value);
                  setCoursePage(1);
                }}
                placeholder="Rechercher un cours, domaine, techno…"
                className="h-9 pl-8 rounded-xl border-border bg-white text-xs"
              />
            </div>
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {(['all', 'Publié', 'Brouillon'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => {
                    setCourseStatusFilter(st);
                    setCoursePage(1);
                  }}
                  className={`h-9 sm:h-7 px-3 rounded-full text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    courseStatusFilter === st
                      ? 'bg-[#FFEFE8] text-[#D94312]'
                      : 'bg-muted text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {st === 'all' ? 'Tous' : st}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <Table className="min-w-[660px]">
              <TableHeader>
                <TableRow className="border-b border-border hover:bg-transparent text-[10px] font-semibold uppercase tracking-wider text-[#8E8A82]">
                  <TableHead className="py-3 px-6 h-auto text-[#8E8A82]">COURS</TableHead>
                  <TableHead className="py-3 px-4 h-auto text-[#8E8A82]">DOMAINE</TableHead>
                  <TableHead className="py-3 px-4 h-auto text-[#8E8A82]">FORMAT</TableHead>
                  <TableHead className="py-3 px-4 h-auto text-[#8E8A82]">LEÇONS</TableHead>
                  <TableHead className="py-3 px-4 h-auto text-[#8E8A82]">PRIX À VIE</TableHead>
                  <TableHead className="py-3 px-4 h-auto text-[#8E8A82]">STATUT</TableHead>
                  <TableHead className="py-3 px-6 h-auto text-right text-[#8E8A82]" />
                </TableRow>
              </TableHeader>
              <TableBody className="divide-y divide-[#F3F0EA] text-sm">
                {paginatedCourses.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="py-10 text-center text-xs text-muted-foreground">
                      Aucun cours ne correspond à cette recherche.
                    </TableCell>
                  </TableRow>
                ) : (
                  paginatedCourses.map((c) => (
                    <TableRow key={c.id} className="hover:bg-background/80 transition-colors">
                      <TableCell className="py-3.5 px-6 font-semibold text-foreground">
                        {c.title}
                      </TableCell>
                      <TableCell className="py-3.5 px-4 text-xs text-muted-foreground">
                        {c.domain.replace('Développement ', '')} · {c.technology}
                      </TableCell>
                      <TableCell className="py-3.5 px-4 text-xs text-[#4A4741]">{c.format}</TableCell>
                      <TableCell className="py-3.5 px-4 font-mono text-xs tabular-nums text-[#4A4741]">
                        {c.lessonCount}
                      </TableCell>
                      <TableCell className="py-3.5 px-4 font-mono text-xs tabular-nums text-foreground">
                        {c.lifetimePriceFcfa.toLocaleString('fr-FR')} FCFA
                      </TableCell>
                      <TableCell className="py-3.5 px-4">
                        <Badge
                          variant="secondary"
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold h-auto ${
                            c.status === 'Publié'
                              ? 'bg-[#EAF7EF] text-[#1D9A56]'
                              : 'bg-muted text-muted-foreground'
                          }`}
                        >
                          {c.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="py-3.5 px-6 text-right">
                        <Link
                          href={`/admin/cours/${c.id}`}
                          className="inline-flex items-center px-3 py-1.5 rounded-lg bg-muted hover:bg-[#FFEFE8] text-xs font-semibold text-foreground hover:text-[#D94312] transition-colors"
                        >
                          Modifier
                        </Link>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>

          <div className="px-6 pb-4">
            <AdminPagination
              currentPage={coursePage}
              totalItems={filteredCourses.length}
              pageSize={coursePageSize}
              onPageChange={setCoursePage}
              onPageSizeChange={setCoursePageSize}
              pageSizeOptions={[6, 12, 24]}
              itemLabel="cours"
            />
          </div>
        </Card>

        {/* Activité & notifications récentes */}
        <Card className="rounded-2xl border border-border bg-white ring-0 py-0 shadow-[0_1px_2px_rgba(20,20,19,0.03)]">
          <CardHeader className="px-6 pt-5 pb-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base font-bold text-foreground flex items-center gap-2">
                  <Bell className="w-4 h-4 text-[#FF5218]" />
                  <span>Activité &amp; notifications récentes</span>
                </CardTitle>
                <CardDescription className="text-xs text-muted-foreground mt-0.5">
                  Dernières inscriptions, demandes de paiement WhatsApp et actions de l&apos;équipe.
                </CardDescription>
              </div>
              <Link
                href="/admin/gestion?tab=moderation"
                className="text-xs font-semibold text-[#D94312] hover:underline inline-flex items-center gap-1"
              >
                <span>Journal complet</span>
                <ArrowRight className="w-3 h-3" />
              </Link>
            </div>
          </CardHeader>

          <CardContent className="px-6 pb-6 pt-3">
            {recentActivity.length === 0 ? (
              <div className="rounded-2xl bg-[#F4FAF6] border border-[#DCECE2] px-4 py-3.5 flex items-center gap-2.5 text-xs font-semibold text-[#1D7A47]">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Aucune activité récente enregistrée pour le moment.</span>
              </div>
            ) : (
              <div className="rounded-2xl border border-border overflow-hidden divide-y divide-[#F2EFE9]">
                {recentActivity.map((log) => {
                  const isPayment = log.action.toLowerCase().includes('paiement');
                  const isSignup = log.action.toLowerCase().includes('inscription');
                  return (
                    <div
                      key={log.id}
                      className="px-4 py-3 bg-white hover:bg-background/70 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full font-semibold ${
                            isPayment
                              ? 'bg-[#FFF0E8] text-[#D94312]'
                              : isSignup
                                ? 'bg-[#EAF7EF] text-[#1D9A56]'
                                : 'bg-muted text-foreground'
                          }`}
                        >
                          {log.action}
                        </span>
                        <span className="font-semibold text-foreground">{log.actor}</span>
                        <span className="text-muted-foreground truncate">— {log.target}</span>
                      </div>
                      <span className="text-[#8E8A82] shrink-0 tabular-nums">{log.date}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </AdminShell>
  );
}
