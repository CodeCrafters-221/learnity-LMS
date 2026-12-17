'use client';

import { useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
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
  const [period, setPeriod] = useState<'7j' | '30j' | '12m'>('30j');
  const [creatingCourse, setCreatingCourse] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newTech, setNewTech] = useState('JavaScript');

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
  const courses = state?.courses ?? [];
  const pendingPayments = (state?.payments ?? []).filter((p) => p.status === 'pending');
  const newContactCount = (state?.contactMessages ?? []).filter((m) => m.status === 'Nouveau').length;
  const pendingAiDraftsCount = (state?.aiQuizDrafts ?? []).filter(
    (d) => d.status !== 'published'
  ).length;

  const handleVerifyPayment = async (paymentId: string) => {
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'verify_payment', paymentId }),
    });
    if (res.ok) {
      const data = await res.json();
      setStateDirect(data.state);
      toast.success('Paiement vérifié et synchronisé.');
    } else {
      toast.error('Impossible de revérifier ce paiement.');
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

  return (
    <AdminShell>
      <div className="space-y-6">
        {/* Top Row */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="text-3xl font-extrabold tracking-tight text-[#141413]">Indicateurs</h1>
          <Tabs
            value={period}
            onValueChange={(value) => {
              if (value === '7j' || value === '30j' || value === '12m') {
                setPeriod(value);
              }
            }}
          >
            <TabsList className="inline-flex !h-9 items-center gap-1 p-1 rounded-xl bg-[#EFECE6]">
              <TabsTrigger
                value="7j"
                className="px-3.5 py-1 rounded-lg text-xs font-semibold text-[#6E6B65] data-active:bg-white data-active:text-[#141413] data-active:shadow-xs cursor-pointer"
              >
                7 jours
              </TabsTrigger>
              <TabsTrigger
                value="30j"
                className="px-3.5 py-1 rounded-lg text-xs font-semibold text-[#6E6B65] data-active:bg-white data-active:text-[#141413] data-active:shadow-xs cursor-pointer"
              >
                30 jours
              </TabsTrigger>
              <TabsTrigger
                value="12m"
                className="px-3.5 py-1 rounded-lg text-xs font-semibold text-[#6E6B65] data-active:bg-white data-active:text-[#141413] data-active:shadow-xs cursor-pointer"
              >
                12 mois
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </div>

        {newContactCount > 0 && (
          <Card className="rounded-2xl bg-[#FFF4EE] border border-[#F6BBA4] ring-0 py-0 shadow-none">
            <CardContent className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs font-bold text-[#141413]">
                {newContactCount} nouveau{newContactCount > 1 ? 'x' : ''} message
                {newContactCount > 1 ? 's' : ''} reçu{newContactCount > 1 ? 's' : ''} depuis le formulaire de contact.
              </p>
              <Link
                href="/admin/gestion?tab=moderation"
                className="text-xs font-bold text-[#D94312] underline underline-offset-4"
              >
                Traiter les messages →
              </Link>
            </CardContent>
          </Card>
        )}

        {pendingAiDraftsCount > 0 && (
          <Card className="rounded-2xl bg-[#FFF9F0] border border-[#F3D7B6] ring-0 py-0 shadow-none">
            <CardContent className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs font-bold text-[#141413]">
                {pendingAiDraftsCount} brouillon{pendingAiDraftsCount > 1 ? 's' : ''} de quiz IA en attente de validation humaine avant publication.
              </p>
              <Link
                href="/admin/gestion?tab=quiz"
                className="text-xs font-bold text-[#D94312] underline underline-offset-4"
              >
                Vérifier et publier →
              </Link>
            </CardContent>
          </Card>
        )}

        {pendingAiDraftsCount > 0 && (
          <Card className="rounded-2xl bg-[#FFF9F0] border border-[#F3D7B6] ring-0 py-0 shadow-none">
            <CardContent className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs font-bold text-[#141413]">
                {pendingAiDraftsCount} brouillon{pendingAiDraftsCount > 1 ? 's' : ''} de quiz IA en attente de validation humaine avant publication.
              </p>
              <Link
                href="/admin/gestion?tab=quiz"
                className="text-xs font-bold text-[#D94312] underline underline-offset-4"
              >
                Vérifier et publier →
              </Link>
            </CardContent>
          </Card>
        )}

        {/* 4 KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Card className="rounded-2xl border border-[#E8E5DE] ring-0 py-0 shadow-none">
            <CardContent className="p-5 space-y-1.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#6E6B65]">
                NOUVEAUX INSCRITS
              </p>
              <p className="text-2xl font-extrabold text-[#141413] tabular-nums">
                {metrics.newUsers}
              </p>
            </CardContent>
          </Card>

          <Card className="rounded-2xl border border-[#E8E5DE] ring-0 py-0 shadow-none">
            <CardContent className="p-5 space-y-1.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#6E6B65]">
                ABONNÉS ACTIFS
              </p>
              <p className="text-2xl font-extrabold text-[#141413] tabular-nums">
                {metrics.activeSubs}
              </p>
              <p className="text-xs text-[#6E6B65]">
                dont {metrics.graceSubs} en période de grâce
              </p>
            </CardContent>
          </Card>

          <Card className="rounded-2xl border border-[#E8E5DE] ring-0 py-0 shadow-none">
            <CardContent className="p-5 space-y-1.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#6E6B65]">
                REVENUS
              </p>
              <p className="text-2xl font-extrabold text-[#141413] tabular-nums">
                {metrics.revenue.toLocaleString('fr-FR')} FCFA
              </p>
              <p className="text-xs text-[#6E6B65]">Wave · Orange Money · carte</p>
            </CardContent>
          </Card>

          <Card className="rounded-2xl bg-[#FFF4EE] border border-[#F6BBA4] ring-0 py-0 shadow-none">
            <CardContent className="p-5 space-y-1.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#D94312]">
                EXPIRENT DANS 3 JOURS
              </p>
              <p className="text-2xl font-extrabold text-[#141413] tabular-nums">
                {metrics.expiring}
              </p>
              <p className="text-xs text-[#D94312]">Rappel envoyé automatiquement</p>
            </CardContent>
          </Card>
        </div>

        {/* Cours Table + Create Course Dialog */}
        <Card className="rounded-2xl border border-[#E8E5DE] ring-0 py-0 shadow-none overflow-hidden">
          <CardHeader className="px-6 py-4 border-b border-[#E8E5DE] flex flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <CardTitle className="text-base font-extrabold text-[#141413]">
                Cours ({courses.length})
              </CardTitle>
              <Link
                href="/admin/formations"
                className="text-xs font-semibold text-[#D94312] hover:underline"
              >
                Tout gérer →
              </Link>
            </div>
            <Dialog open={creatingCourse} onOpenChange={setCreatingCourse}>
              <DialogTrigger
                render={
                  <Button
                    type="button"
                    className="px-4 h-9 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
                  />
                }
              >
                + Nouveau cours
              </DialogTrigger>
              <DialogContent className="sm:max-w-md rounded-2xl border border-[#E8E5DE] bg-white p-6">
                <DialogHeader>
                  <DialogTitle className="text-lg font-extrabold text-[#141413]">
                    Nouveau cours
                  </DialogTitle>
                  <DialogDescription className="text-xs text-[#6E6B65]">
                    Crée un brouillon de formation dans le catalogue Learnity.
                  </DialogDescription>
                </DialogHeader>
                <form onSubmit={handleCreateCourse} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label
                      htmlFor="admin-course-title"
                      className="text-xs font-semibold text-[#141413]"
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
                      className="h-10 px-3 rounded-xl border-[#D8D4CC] bg-white text-sm"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label
                      htmlFor="admin-course-tech"
                      className="text-xs font-semibold text-[#141413]"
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
                        className="w-full !h-10 px-3 rounded-xl border-[#D8D4CC] bg-white text-sm"
                      >
                        <SelectValue>{newTech}</SelectValue>
                      </SelectTrigger>
                      <SelectContent className="rounded-xl border-[#E8E5DE] bg-white">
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
                      className="rounded-xl border-[#D8D4CC] text-xs font-bold text-[#141413] cursor-pointer"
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
          </CardHeader>

          <Table className="min-w-[660px]">
            <TableHeader>
              <TableRow className="border-b border-[#E8E5DE] hover:bg-transparent text-[10px] font-bold uppercase tracking-wider text-[#6E6B65]">
                <TableHead className="py-3.5 px-6 h-auto text-[#6E6B65]">COURS</TableHead>
                <TableHead className="py-3.5 px-4 h-auto text-[#6E6B65]">DOMAINE</TableHead>
                <TableHead className="py-3.5 px-4 h-auto text-[#6E6B65]">FORMAT</TableHead>
                <TableHead className="py-3.5 px-4 h-auto text-[#6E6B65]">LEÇONS</TableHead>
                <TableHead className="py-3.5 px-4 h-auto text-[#6E6B65]">PRIX À VIE</TableHead>
                <TableHead className="py-3.5 px-4 h-auto text-[#6E6B65]">STATUT</TableHead>
                <TableHead className="py-3.5 px-6 h-auto text-right text-[#6E6B65]" />
              </TableRow>
            </TableHeader>
            <TableBody className="divide-y divide-[#F1EFEA] text-sm">
              {courses.map((c) => (
                <TableRow key={c.id} className="hover:bg-[#FAF8F5]/60">
                  <TableCell className="py-3.5 px-6 font-bold text-[#141413]">{c.title}</TableCell>
                  <TableCell className="py-3.5 px-4 text-xs text-[#6E6B65]">
                    {c.domain.replace('Développement ', '')} · {c.technology}
                  </TableCell>
                  <TableCell className="py-3.5 px-4 text-xs text-[#3D3B37]">{c.format}</TableCell>
                  <TableCell className="py-3.5 px-4 font-mono text-xs tabular-nums">
                    {c.lessonCount}
                  </TableCell>
                  <TableCell className="py-3.5 px-4 font-mono text-xs tabular-nums">
                    {c.lifetimePriceFcfa.toLocaleString('fr-FR')} FCFA
                  </TableCell>
                  <TableCell className="py-3.5 px-4">
                    <Badge
                      variant="secondary"
                      className={`rounded px-2 py-0.5 text-[11px] font-bold h-auto ${
                        c.status === 'Publié'
                          ? 'bg-[#EAF7EF] text-[#1D9A56]'
                          : 'bg-[#F1EFEA] text-[#6E6B65]'
                      }`}
                    >
                      {c.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="py-3.5 px-6 text-right">
                    <Link
                      href={`/admin/cours/${c.id}`}
                      className="text-xs font-bold text-[#D94312] underline underline-offset-4"
                    >
                      Modifier
                    </Link>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>

        {/* Paiements à surveiller */}
        <Card className="rounded-2xl border border-[#E8E5DE] ring-0 py-0 shadow-none">
          <CardHeader className="px-6 pt-6 pb-2">
            <CardTitle className="text-base font-extrabold text-[#141413]">
              Paiements à surveiller
            </CardTitle>
            <CardDescription className="text-xs text-[#6E6B65] mt-1">
              Paiements restés « en attente » plus d&apos;une heure : le rapprochement automatique
              les revérifie toutes les 15 minutes.
            </CardDescription>
          </CardHeader>

          <CardContent className="px-6 pb-6 pt-2">
            {pendingPayments.length === 0 ? (
              <p className="text-xs font-semibold text-[#1D9A56]">
                Aucun paiement bloqué en attente.
              </p>
            ) : (
              <div className="space-y-3">
                {pendingPayments.map((p) => (
                  <div
                    key={p.id}
                    className="rounded-xl border border-[#E8E5DE] px-4 py-3.5 flex flex-wrap items-center justify-between gap-4"
                  >
                    <div className="flex flex-wrap items-center gap-3 text-xs">
                      <Badge
                        variant="secondary"
                        className="px-2.5 py-1 rounded bg-[#FEF3C7] text-[#B45309] font-bold h-auto"
                      >
                        En attente
                      </Badge>
                      <span className="font-mono font-bold text-[#141413]">{p.reference}</span>
                      <span className="text-[#6E6B65]">
                        {p.label} · {p.method === 'orange_money' ? 'Orange Money' : 'Wave'}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => handleVerifyPayment(p.id)}
                        className="px-3.5 h-8 rounded-xl border-[#D8D4CC] hover:border-[#141413] hover:bg-white text-xs font-bold text-[#141413] cursor-pointer"
                      >
                        Revérifier
                      </Button>
                      <Button
                        nativeButton={false}
                        variant="outline"
                        size="sm"
                        render={
                          <Link
                            href="/admin/gestion?tab=paiements"
                            className="px-3.5 h-8 rounded-xl border-[#D8D4CC] hover:border-[#141413] hover:bg-white text-xs font-bold text-[#141413]"
                          />
                        }
                      >
                        Voir le détail
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </AdminShell>
  );
}
