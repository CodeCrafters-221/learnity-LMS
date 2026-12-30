'use client';

import { useMemo, useState } from 'react';
import {
  Calendar,
  Crown,
  Flame,
  GraduationCap,
  RotateCcw,
  Search,
  Shield,
  Sparkles,
  Trash2,
  UserCheck,
  Users,
  XCircle,
} from 'lucide-react';
import { AdminPagination } from '@/components/admin/AdminPagination';
import { normalizeRole, type PlatformRole } from '@/lib/core/rbac';
import { getSubscriptionStatus } from '@/lib/core/subscription';
import type { Entitlement, User } from '@/lib/core/types';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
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

interface LearnersPanelProps {
  users: User[];
  entitlements: Entitlement[];
  currentUserId?: string;
  onAssignRole: (userId: string, role: PlatformRole) => void;
  onGrant: (userId: string, scope: 'all_courses' | 'reinforcement') => void;
  onRevokeEntitlement: (entitlementId: string) => void;
  onDeleteUser?: (userId: string) => Promise<void> | void;
}

type AccessFilter = 'all' | 'active' | 'grace' | 'free';

const AVATAR_TONES = [
  'bg-[#FFEFE8] text-[#C2410C]',
  'bg-[#EAF7EF] text-[#15803D]',
  'bg-[#EEF2FF] text-[#4338CA]',
  'bg-[#FEF3C7] text-[#B45309]',
  'bg-[#F3E8FF] text-[#7E22CE] dark:text-[#D8B4FE]',
  'bg-[#E0F2FE] text-[#0369A1]',
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function getAvatarTone(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) % 997;
  }
  return AVATAR_TONES[Math.abs(hash) % AVATAR_TONES.length];
}

function getRoleBadgeClass(role: PlatformRole): string {
  switch (role) {
    case 'SuperAdmin':
      return 'bg-[#141413] text-white';
    case 'Admin':
      return 'bg-[#FFEFE8] text-[#D94312]';
    case 'Instructor':
      return 'bg-[#EEF2FF] text-[#4338CA]';
    default:
      return 'bg-muted text-[#5C5953]';
  }
}

export function LearnersPanel({
  users,
  entitlements,
  currentUserId,
  onAssignRole,
  onGrant,
  onRevokeEntitlement,
  onDeleteUser,
}: LearnersPanelProps) {
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | PlatformRole>('all');
  const [accessFilter, setAccessFilter] = useState<AccessFilter>('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [detailUserId, setDetailUserId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<User | null>(null);
  const [deleting, setDeleting] = useState(false);

  const now = useMemo(() => new Date(), []);

  // Index entitlements per user for fast lookup
  const userAccessMap = useMemo(() => {
    const map = new Map<
      string,
      {
        entitlements: Entitlement[];
        hasPremium: boolean;
        hasRenfo: boolean;
        hasGrace: boolean;
        isActive: boolean;
      }
    >();

    for (const ent of entitlements) {
      const entry = map.get(ent.userId) ?? {
        entitlements: [],
        hasPremium: false,
        hasRenfo: false,
        hasGrace: false,
        isActive: false,
      };
      entry.entitlements.push(ent);

      if (ent.active) {
        const sub = getSubscriptionStatus(ent, now);
        if (sub.status === 'active' || sub.status === 'grace') {
          entry.isActive = true;
          if (sub.status === 'grace') entry.hasGrace = true;
          if (ent.scope === 'all_courses') entry.hasPremium = true;
          if (ent.scope === 'reinforcement') entry.hasRenfo = true;
        }
      }
      map.set(ent.userId, entry);
    }

    return map;
  }, [entitlements, now]);

  const stats = useMemo(() => {
    let activeSubscribers = 0;
    let unchkStudents = 0;
    let staffCount = 0;

    for (const u of users) {
      const role = normalizeRole(u.role);
      if (role !== 'Student') staffCount++;
      if (u.academic.isStudent) unchkStudents++;
      if (userAccessMap.get(u.id)?.isActive) activeSubscribers++;
    }

    return {
      total: users.length,
      activeSubscribers,
      unchkStudents,
      staffCount,
    };
  }, [users, userAccessMap]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      const role = normalizeRole(u.role);
      if (roleFilter !== 'all' && role !== roleFilter) return false;

      const access = userAccessMap.get(u.id);
      if (accessFilter === 'active' && !access?.isActive) return false;
      if (accessFilter === 'grace' && !access?.hasGrace) return false;
      if (accessFilter === 'free' && access?.isActive) return false;

      if (q) {
        const hay =
          `${u.name} ${u.email} ${u.academic.university} ${u.academic.filiere} ${u.academic.level} ${u.academic.semester}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [users, search, roleFilter, accessFilter, userAccessMap]);

  const paginatedUsers = filteredUsers.slice((page - 1) * pageSize, page * pageSize);

  const detailUser = useMemo(
    () => (detailUserId ? users.find((u) => u.id === detailUserId) ?? null : null),
    [detailUserId, users]
  );

  const hasActiveFilters = search.trim() !== '' || roleFilter !== 'all' || accessFilter !== 'all';

  const resetFilters = () => {
    setSearch('');
    setRoleFilter('all');
    setAccessFilter('all');
    setPage(1);
  };

  return (
    <div className="space-y-5">
      {/* Soft Summary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="rounded-2xl border border-border bg-white ring-0 py-0 shadow-[0_1px_2px_rgba(20,20,19,0.03)]">
          <CardContent className="p-4 sm:p-5 flex items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Utilisateurs
              </p>
              <p className="text-2xl font-extrabold text-foreground tabular-nums mt-0.5">
                {stats.total}
              </p>
              <p className="text-[11px] text-[#8E8A82]">
                dont {stats.staffCount} membre{stats.staffCount > 1 ? 's' : ''} équipe
              </p>
            </div>
            <span className="w-10 h-10 rounded-2xl bg-muted text-foreground flex items-center justify-center shrink-0">
              <Users className="w-4.5 h-4.5" />
            </span>
          </CardContent>
        </Card>

        <Card className="rounded-2xl border border-border bg-white ring-0 py-0 shadow-[0_1px_2px_rgba(20,20,19,0.03)]">
          <CardContent className="p-4 sm:p-5 flex items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Abonnés actifs
              </p>
              <p className="text-2xl font-extrabold text-foreground tabular-nums mt-0.5">
                {stats.activeSubscribers}
              </p>
              <p className="text-[11px] text-[#8E8A82]">Premium ou Renforcement</p>
            </div>
            <span className="w-10 h-10 rounded-2xl bg-[#EAF7EF] text-[#1D9A56] flex items-center justify-center shrink-0">
              <Crown className="w-4.5 h-4.5" />
            </span>
          </CardContent>
        </Card>

        <Card className="rounded-2xl border border-border bg-white ring-0 py-0 shadow-[0_1px_2px_rgba(20,20,19,0.03)]">
          <CardContent className="p-4 sm:p-5 flex items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Étudiants UNCHK
              </p>
              <p className="text-2xl font-extrabold text-foreground tabular-nums mt-0.5">
                {stats.unchkStudents}
              </p>
              <p className="text-[11px] text-[#8E8A82]">Parcours académique lié</p>
            </div>
            <span className="w-10 h-10 rounded-2xl bg-[#FFEFE8] text-[#D94312] flex items-center justify-center shrink-0">
              <GraduationCap className="w-4.5 h-4.5" />
            </span>
          </CardContent>
        </Card>
      </div>

      {/* Main Table Card */}
      <Card className="rounded-2xl border border-border bg-white ring-0 py-0 shadow-[0_1px_2px_rgba(20,20,19,0.03)] overflow-hidden">
        {/* Soft Toolbar */}
        <div className="p-4 sm:p-5 border-b border-border space-y-3 bg-[#FCFBFA]">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-3.5 h-3.5 text-[#8E8A82] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Rechercher nom, e-mail, filière…"
                aria-label="Rechercher un apprenant"
                className="h-9 pl-8 pr-3 rounded-xl border-border bg-white text-xs"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={accessFilter}
                onValueChange={(v) => {
                  if (v === 'all' || v === 'active' || v === 'grace' || v === 'free') {
                    setAccessFilter(v);
                    setPage(1);
                  }
                }}
              >
                <SelectTrigger className="!h-9 w-[156px] px-3 rounded-xl border-border bg-white text-xs font-medium">
                  <SelectValue>
                    {accessFilter === 'all'
                      ? 'Tous les accès'
                      : accessFilter === 'active'
                        ? 'Abonnés actifs'
                        : accessFilter === 'grace'
                          ? 'En période de grâce'
                          : 'Comptes gratuits'}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent className="rounded-xl border-border bg-white">
                  <SelectItem value="all" className="text-xs">Tous les accès</SelectItem>
                  <SelectItem value="active" className="text-xs">Abonnés actifs</SelectItem>
                  <SelectItem value="grace" className="text-xs">En période de grâce</SelectItem>
                  <SelectItem value="free" className="text-xs">Comptes gratuits</SelectItem>
                </SelectContent>
              </Select>

              {hasActiveFilters && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={resetFilters}
                  className="h-9 px-3 rounded-xl text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-muted gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Réinitialiser</span>
                </Button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(['all', 'Student', 'Instructor', 'Admin', 'SuperAdmin'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => {
                  setRoleFilter(r);
                  setPage(1);
                }}
                className={`px-3 py-1 rounded-full text-[11px] font-semibold transition-colors cursor-pointer ${
                  roleFilter === r
                    ? 'bg-[#141413] text-white'
                    : 'bg-muted text-muted-foreground hover:text-foreground'
                }`}
              >
                {r === 'all' ? 'Tous les rôles' : r}
              </button>
            ))}
          </div>
        </div>

        {/* Clean Learners Table */}
        <div className="overflow-x-auto">
          <Table className="min-w-[680px]">
            <TableHeader>
              <TableRow className="border-b border-border hover:bg-transparent text-[10px] font-semibold uppercase tracking-wider text-[#8E8A82]">
                <TableHead className="py-3 px-5 h-auto text-[#8E8A82]">APPRENANT</TableHead>
                <TableHead className="py-3 px-4 h-auto text-[#8E8A82]">RÔLE</TableHead>
                <TableHead className="py-3 px-4 h-auto text-[#8E8A82]">ACCÈS</TableHead>
                <TableHead className="py-3 px-4 h-auto text-[#8E8A82]">PARCOURS</TableHead>
                <TableHead className="py-3 px-5 h-auto text-right text-[#8E8A82]">ACTIONS</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className="divide-y divide-border text-sm">
              {paginatedUsers.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="py-12 text-center">
                    <div className="space-y-2">
                      <Users className="w-7 h-7 text-[#B5B0A8] mx-auto" />
                      <p className="text-xs font-medium text-muted-foreground">
                        Aucun apprenant ne correspond à vos filtres.
                      </p>
                      {hasActiveFilters && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={resetFilters}
                          className="rounded-xl border-border text-xs font-semibold cursor-pointer mt-1"
                        >
                          Afficher tout le monde
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                paginatedUsers.map((u) => {
                  const currentRole = normalizeRole(u.role);
                  const access = userAccessMap.get(u.id);
                  const initials = getInitials(u.name);
                  const avatarTone = getAvatarTone(u.id);

                  return (
                    <TableRow key={u.id} className="hover:bg-background/80 transition-colors">
                      <TableCell className="py-3.5 px-5">
                        <div className="flex items-center gap-3 min-w-0">
                          <Avatar className="w-9 h-9 shrink-0 after:border-0">
                            {u.avatarUrl && (
                              <AvatarImage
                                src={u.avatarUrl}
                                alt={u.name}
                                referrerPolicy="no-referrer"
                              />
                            )}
                            <AvatarFallback className={`text-xs font-bold ${avatarTone}`}>
                              {initials}
                            </AvatarFallback>
                          </Avatar>
                          <div className="min-w-0">
                            <p className="font-semibold text-foreground text-sm truncate">
                              {u.name}
                            </p>
                            <p className="text-xs text-[#8E8A82] truncate">{u.email}</p>
                          </div>
                        </div>
                      </TableCell>

                      <TableCell className="py-3.5 px-4">
                        <Select
                          value={currentRole}
                          onValueChange={(v) => {
                            if (
                              v === 'Student' ||
                              v === 'Instructor' ||
                              v === 'Admin' ||
                              v === 'SuperAdmin'
                            ) {
                              onAssignRole(u.id, v);
                            }
                          }}
                        >
                          <SelectTrigger className="w-[126px] !h-8 px-2.5 rounded-xl border-border bg-white text-xs font-semibold">
                            <SelectValue>{currentRole}</SelectValue>
                          </SelectTrigger>
                          <SelectContent className="rounded-xl border-border bg-white">
                            <SelectItem value="Student" className="text-xs">Student</SelectItem>
                            <SelectItem value="Instructor" className="text-xs">Instructor</SelectItem>
                            <SelectItem value="Admin" className="text-xs">Admin</SelectItem>
                            <SelectItem value="SuperAdmin" className="text-xs">SuperAdmin</SelectItem>
                          </SelectContent>
                        </Select>
                      </TableCell>

                      <TableCell className="py-3.5 px-4">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {access?.hasPremium && (
                            <Badge className="rounded-full px-2.5 py-0.5 text-[10px] font-semibold bg-[#EAF7EF] text-[#1D9A56] h-auto">
                              Premium
                            </Badge>
                          )}
                          {access?.hasRenfo && (
                            <Badge className="rounded-full px-2.5 py-0.5 text-[10px] font-semibold bg-[#FFEFE8] text-[#D94312] h-auto">
                              Renfo
                            </Badge>
                          )}
                          {access?.hasGrace && (
                            <Badge className="rounded-full px-2.5 py-0.5 text-[10px] font-semibold bg-[#FEF3C7] text-[#B45309] h-auto">
                              Grâce
                            </Badge>
                          )}
                          {!access?.isActive && (
                            <Badge
                              variant="secondary"
                              className="rounded-full px-2.5 py-0.5 text-[10px] font-semibold bg-muted text-muted-foreground h-auto"
                            >
                              Gratuit
                            </Badge>
                          )}
                        </div>
                      </TableCell>

                      <TableCell className="py-3.5 px-4 text-xs text-[#4A4741]">
                        {u.academic.isStudent ? (
                          <span className="inline-flex items-center gap-1.5">
                            <GraduationCap className="w-3.5 h-3.5 text-[#8E8A82] shrink-0" />
                            <span>
                              {u.academic.university} · {u.academic.level} {u.academic.semester}
                            </span>
                          </span>
                        ) : (
                          <span className="text-[#8E8A82]">Indépendant</span>
                        )}
                      </TableCell>

                      <TableCell className="py-3.5 px-5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            type="button"
                            variant="outline"
                            size="xs"
                            onClick={() => onGrant(u.id, 'all_courses')}
                            title="Accorder 30 jours Premium"
                            className="px-2.5 h-8 rounded-xl border-border bg-card hover:bg-success-subtle hover:border-success-border hover:text-success-foreground text-[11px] font-semibold cursor-pointer"
                          >
                            +30j
                          </Button>
                          <Button
                            type="button"
                            size="xs"
                            onClick={() => setDetailUserId(u.id)}
                            className="px-3.5 h-8 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-semibold cursor-pointer"
                          >
                            Fiche
                          </Button>
                          {onDeleteUser && u.id !== currentUserId && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              onClick={() => setDeleteTarget(u)}
                              title="Supprimer ce compte"
                              aria-label={`Supprimer ${u.name}`}
                              className="h-8 w-8 rounded-xl text-danger-foreground hover:bg-danger-subtle cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>

        <div className="px-5 pb-4">
          <AdminPagination
            currentPage={page}
            totalItems={filteredUsers.length}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
            pageSizeOptions={[10, 20, 50]}
            itemLabel="apprenant"
          />
        </div>
      </Card>

      {/* Redesigned Learner Details Dialog */}
      <Dialog open={Boolean(detailUser)} onOpenChange={(o) => !o && setDetailUserId(null)}>
        <DialogContent className="sm:max-w-lg rounded-2xl border border-border bg-white p-0 overflow-hidden">
          {detailUser && (() => {
            const role = normalizeRole(detailUser.role);
            const userEntitlements = userAccessMap.get(detailUser.id)?.entitlements ?? [];
            const avatarTone = getAvatarTone(detailUser.id);

            return (
              <>
                <div className="px-6 pt-6 pb-5 bg-background border-b border-border">
                  <DialogHeader className="space-y-0 text-left">
                    <div className="flex items-start gap-4">
                      <Avatar className="w-12 h-12 rounded-2xl shrink-0 after:rounded-2xl after:border-0">
                        {detailUser.avatarUrl && (
                          <AvatarImage
                            src={detailUser.avatarUrl}
                            alt={detailUser.name}
                            referrerPolicy="no-referrer"
                            className="rounded-2xl"
                          />
                        )}
                        <AvatarFallback className={`rounded-2xl text-base font-bold ${avatarTone}`}>
                          {getInitials(detailUser.name)}
                        </AvatarFallback>
                      </Avatar>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <DialogTitle className="text-lg font-extrabold text-foreground truncate">
                            {detailUser.name}
                          </DialogTitle>
                          <Badge
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold h-auto ${getRoleBadgeClass(role)}`}
                          >
                            {role}
                          </Badge>
                        </div>
                        <DialogDescription className="text-xs text-muted-foreground truncate">
                          {detailUser.email}
                        </DialogDescription>
                      </div>
                    </div>
                  </DialogHeader>

                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border border-border text-[11px] font-semibold text-foreground">
                      <Flame className="w-3.5 h-3.5 text-[#FF5218]" />
                      Série {detailUser.streakDays ?? 0} j
                    </span>
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border border-border text-[11px] font-semibold text-[#4A4741]">
                      <Sparkles className="w-3.5 h-3.5 text-[#B45309]" />
                      Niveau : {detailUser.level}
                    </span>
                  </div>
                </div>

                <div className="p-6 space-y-5">
                  <div className="rounded-2xl bg-[#FCFBFA] border border-border p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div>
                      <p className="text-[#8E8A82]">Objectif déclaré</p>
                      <p className="font-semibold text-foreground mt-0.5">{detailUser.goal}</p>
                    </div>
                    <div>
                      <p className="text-[#8E8A82]">Parcours académique</p>
                      <p className="font-semibold text-foreground mt-0.5">
                        {detailUser.academic.isStudent
                          ? `${detailUser.academic.filiere} · ${detailUser.academic.level} ${detailUser.academic.semester}`
                          : 'Apprenant indépendant'}
                      </p>
                    </div>
                  </div>

                  {/* Role selector inside profile */}
                  <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-2xl border border-border bg-white">
                    <div className="flex items-center gap-2.5 text-xs">
                      <Shield className="w-4 h-4 text-muted-foreground" />
                      <div>
                        <p className="font-semibold text-foreground">Rôle RBAC</p>
                        <p className="text-[11px] text-[#8E8A82]">Définit les permissions plateforme</p>
                      </div>
                    </div>
                    <Select
                      value={role}
                      onValueChange={(v) => {
                        if (
                          v === 'Student' ||
                          v === 'Instructor' ||
                          v === 'Admin' ||
                          v === 'SuperAdmin'
                        ) {
                          onAssignRole(detailUser.id, v);
                        }
                      }}
                    >
                      <SelectTrigger className="w-[132px] !h-8 px-2.5 rounded-xl border-border bg-background text-xs font-semibold">
                        <SelectValue>{role}</SelectValue>
                      </SelectTrigger>
                      <SelectContent className="rounded-xl border-border bg-white">
                        <SelectItem value="Student" className="text-xs">Student</SelectItem>
                        <SelectItem value="Instructor" className="text-xs">Instructor</SelectItem>
                        <SelectItem value="Admin" className="text-xs">Admin</SelectItem>
                        <SelectItem value="SuperAdmin" className="text-xs">SuperAdmin</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  {/* Subscriptions & Entitlements */}
                  <div className="space-y-2.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Accès &amp; abonnements ({userEntitlements.length})
                    </p>
                    {userEntitlements.length === 0 ? (
                      <div className="rounded-2xl bg-background border border-dashed border-border px-4 py-4 text-center text-xs text-muted-foreground">
                        Aucun abonnement actif pour le moment (compte gratuit).
                      </div>
                    ) : (
                      <div className="space-y-2 max-h-[200px] overflow-y-auto pr-1">
                        {userEntitlements.map((ent) => {
                          const sub = ent.active ? getSubscriptionStatus(ent, now) : null;
                          const isGrace = sub?.status === 'grace';
                          const isActive = ent.active && (sub?.status === 'active' || isGrace);

                          return (
                            <div
                              key={ent.id}
                              className="p-3.5 rounded-2xl border border-border bg-[#FCFBFA] flex items-center justify-between gap-3 text-xs"
                            >
                              <div className="space-y-0.5 min-w-0">
                                <div className="flex items-center gap-2">
                                  <p className="font-bold text-foreground truncate">
                                    {ent.scope === 'all_courses'
                                      ? 'Premium Formations'
                                      : ent.scope === 'reinforcement'
                                        ? 'Renforcement UNCHK'
                                        : `Cours (${ent.courseId})`}
                                  </p>
                                  <Badge
                                    variant="secondary"
                                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold h-auto ${
                                      isGrace
                                        ? 'bg-[#FEF3C7] text-[#B45309]'
                                        : isActive
                                          ? 'bg-[#EAF7EF] text-[#1D9A56]'
                                          : 'bg-muted text-muted-foreground'
                                    }`}
                                  >
                                    {isGrace ? 'Grâce' : isActive ? 'Actif' : 'Expiré / Révoqué'}
                                  </Badge>
                                </div>
                                <p className="text-[11px] text-[#8E8A82] inline-flex items-center gap-1">
                                  <Calendar className="w-3 h-3" />
                                  <span>
                                    Fin :{' '}
                                    {ent.endsAt
                                      ? new Date(ent.endsAt).toLocaleDateString('fr-FR')
                                      : 'Illimité'}
                                  </span>
                                </p>
                              </div>
                              {ent.active && (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="xs"
                                  onClick={() => onRevokeEntitlement(ent.id)}
                                  className="px-2.5 h-8 rounded-xl text-[#D9383A] hover:bg-[#FEECEE] text-xs font-semibold gap-1 cursor-pointer shrink-0"
                                >
                                  <XCircle className="w-3.5 h-3.5" />
                                  <span>Révoquer</span>
                                </Button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <DialogFooter className="bg-transparent border-t border-border p-0 m-0 pt-4 flex flex-wrap sm:justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => onGrant(detailUser.id, 'all_courses')}
                        className="rounded-xl border-border hover:border-[#1D9A56] hover:text-[#15803D] text-xs font-semibold gap-1.5 cursor-pointer"
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                        <span>+30j Premium</span>
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => onGrant(detailUser.id, 'reinforcement')}
                        className="rounded-xl border-border hover:border-[#D94312] hover:text-[#D94312] text-xs font-semibold gap-1.5 cursor-pointer"
                      >
                        <GraduationCap className="w-3.5 h-3.5" />
                        <span>+30j Renfo</span>
                      </Button>
                    </div>
                    <div className="flex items-center gap-2">
                      {onDeleteUser && detailUser.id !== currentUserId && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            const target = detailUser;
                            setDetailUserId(null);
                            setDeleteTarget(target);
                          }}
                          className="rounded-xl border-danger-border text-danger-foreground hover:bg-danger-subtle text-xs font-semibold gap-1.5 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Supprimer</span>
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => setDetailUserId(null)}
                        className="rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-semibold cursor-pointer"
                      >
                        Fermer
                      </Button>
                    </div>
                  </DialogFooter>
                </div>
              </>
            );
          })()}
        </DialogContent>
      </Dialog>

      {/* Permanent Account Deletion Confirmation Dialog */}
      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(o) => !o && !deleting && setDeleteTarget(null)}
      >
        <DialogContent className="sm:max-w-md rounded-2xl border border-border bg-white">
          <DialogHeader>
            <DialogTitle className="text-base font-extrabold text-danger-foreground">
              Supprimer ce compte ?
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Tu vas supprimer définitivement{' '}
              <strong className="text-foreground">{deleteTarget?.name}</strong> (
              {deleteTarget?.email}). Toutes ses données personnelles (progression,
              quiz, IDE, IA, certificats, sessions) seront effacées ; ses paiements
              et discussions publiques seront anonymisés.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={deleting}
              onClick={() => setDeleteTarget(null)}
              className="rounded-xl border-border text-xs font-semibold cursor-pointer"
            >
              Annuler
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={deleting || !deleteTarget}
              onClick={async () => {
                if (!deleteTarget || !onDeleteUser) return;
                setDeleting(true);
                try {
                  await onDeleteUser(deleteTarget.id);
                  setDeleteTarget(null);
                } finally {
                  setDeleting(false);
                }
              }}
              className="rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
            >
              {deleting ? 'Suppression…' : 'Supprimer définitivement'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
