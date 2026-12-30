'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, usePreloadedQuery, type Preloaded } from 'convex/react';
import { toast } from 'sonner';
import { api } from '@/convex/_generated/api';
import { LearnerShell } from '@/components/layout/LearnerShell';
import { type AppState, useAppState } from '@/components/providers/AppProvider';
import { authClient } from '@/lib/auth-client';
import { clearAllWorkspaceDraftsForUser } from '@/lib/client/workspace-idb';
import { isConvexAuthConfigured } from '@/lib/convex/config';
import type { CourseLevel, User } from '@/lib/core/types';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { getContrastTextColor } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

const ALL_TECHS = ['JavaScript', 'React', 'Next.js', 'Node.js', 'Flutter', 'IA', 'Figma'];
const AVATAR_COLORS = [
  { hex: '#141413', label: 'Noir' },
  { hex: '#FF5218', label: 'Orange' },
  { hex: '#1D9A56', label: 'Vert' },
  { hex: '#2563EB', label: 'Bleu' },
  { hex: '#7C3AED', label: 'Violet' },
  { hex: '#D97706', label: 'Ambre' },
];
const UNIVERSITIES = ['UNCHK', 'UCAD', 'UGB', 'Autre'];
const SEMESTERS_BY_LEVEL: Record<'L1' | 'L2' | 'L3', ('S1' | 'S2' | 'S3' | 'S4' | 'S5')[]> = {
  L1: ['S1', 'S2'],
  L2: ['S3', 'S4'],
  L3: ['S5'],
};

function mapConvexUserToLegacy(me: NonNullable<ReturnType<typeof usePreloadedQuery<typeof api.users.me>>>): User {
  const roleMap: Record<string, User['role']> = {
    Student: 'learner',
    Instructor: 'Instructor',
    Admin: 'admin',
    SuperAdmin: 'SuperAdmin',
  };
  return {
    id: String(me._id),
    name: me.name,
    initials: me.initials,
    avatarColor: me.avatarColor,
    email: me.email,
    emailVerified: me.emailVerified,
    role: roleMap[me.roleName] ?? 'learner',
    goal: me.goal,
    level: me.level,
    technologies: me.technologies,
    academic: me.academic,
    streakDays: me.streakDays,
    notifications: me.notifications,
  };
}

function ProfilWithPreloaded({
  preloadedMe,
  initialUser,
}: {
  preloadedMe: Preloaded<typeof api.users.me>;
  initialUser: User | null;
}) {
  const me = usePreloadedQuery(preloadedMe);
  const { state, setStateDirect } = useAppState();
  const user = me ? mapConvexUserToLegacy(me) : (state?.user ?? initialUser);

  if (!user) {
    return (
      <LearnerShell>
        <div
          className="space-y-6 animate-pulse"
          role="status"
          aria-label="Chargement du profil"
        >
          <div className="h-20 rounded-2xl bg-white border border-border" />
          <div className="h-10 w-72 rounded-xl bg-secondary" />
          <div className="h-64 rounded-2xl bg-white border border-border" />
        </div>
      </LearnerShell>
    );
  }

  return (
    <ProfilInner
      key={user.id}
      user={user}
      filieres={(state?.filieres ?? []).map((f) => f.name)}
      setStateDirect={setStateDirect}
    />
  );
}

export function ProfilClient({
  preloadedMe,
  initialUser,
}: {
  preloadedMe?: Preloaded<typeof api.users.me> | null;
  initialUser: User | null;
}) {
  const { state, setStateDirect } = useAppState();

  if (preloadedMe) {
    return <ProfilWithPreloaded preloadedMe={preloadedMe} initialUser={initialUser} />;
  }

  const user = state?.user ?? initialUser;

  if (!user) {
    return (
      <LearnerShell>
        <div
          className="space-y-6 animate-pulse"
          role="status"
          aria-label="Chargement du profil"
        >
          <div className="h-20 rounded-2xl bg-white border border-border" />
          <div className="h-10 w-72 rounded-xl bg-secondary" />
          <div className="h-64 rounded-2xl bg-white border border-border" />
        </div>
      </LearnerShell>
    );
  }

  return (
    <ProfilInner
      key={user.id}
      user={user}
      filieres={(state?.filieres ?? []).map((f) => f.name)}
      setStateDirect={setStateDirect}
    />
  );
}

function ProfilInner({
  user,
  filieres,
  setStateDirect,
}: {
  user: User;
  filieres: string[];
  setStateDirect: (next: AppState) => void;
}) {
  const router = useRouter();
  const { state: appState } = useAppState();
  const updateConvexProfile = useMutation(api.users.updateMyProfile);
  const deleteMyConvexAccount = useMutation(api.users.deleteMyAccount);
  const convexAuth = isConvexAuthConfigured();

  const [tab, setTab] = useState<'profil' | 'notifications' | 'securite'>('profil');
  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [avatarColor, setAvatarColor] = useState(user.avatarColor ?? '#141413');
  const [showColorPicker, setShowColorPicker] = useState(false);
  const [goal, setGoal] = useState(user.goal);
  const [level, setLevel] = useState<CourseLevel>(user.level);
  const [techs, setTechs] = useState<string[]>(user.technologies);

  const [acadUniv, setAcadUniv] = useState(user.academic.university);
  const [acadFiliere, setAcadFiliere] = useState(user.academic.filiere);
  const [acadLevel, setAcadLevel] = useState<'L1' | 'L2' | 'L3'>(user.academic.level);
  const [acadSemester, setAcadSemester] = useState<'S1' | 'S2' | 'S3' | 'S4' | 'S5'>(
    user.academic.semester
  );

  const [notifReminders, setNotifReminders] = useState(user.notifications.emailReminders);
  const [notifLives, setNotifLives] = useState(user.notifications.liveSessionAlerts);
  const [notifWeekly, setNotifWeekly] = useState(user.notifications.weeklyTip);
  const [notifReplies, setNotifReplies] = useState(user.notifications.questionReplies);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [savingAction, setSavingAction] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState('');

  const availableFilieres = Array.from(
    new Set(
      [
        ...filieres,
        user.academic.filiere,
        "Informatique, Développement d'Applications (IDA)",
      ].filter(Boolean)
    )
  );

  const toggleTech = (t: string) => {
    setTechs((prev) => (prev.includes(t) ? prev.filter((i) => i !== t) : [...prev, t]));
  };

  const handleSelectAvatarColor = async (hex: string) => {
    setAvatarColor(hex);
    try {
      await updateConvexProfile({ avatarColor: hex });
      const msg = 'Couleur d’avatar enregistrée.';
      setSaveMessage(msg);
      toast.success(msg);
    } catch {
      toast.error('Impossible de modifier l’avatar.');
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingAction('profile');
    try {
      await updateConvexProfile({
        name,
        avatarColor,
        goal,
        level,
        technologies: techs,
      });
      const msg = 'Profil enregistré.';
      setSaveMessage(msg);
      toast.success(msg);
    } catch {
      toast.error('Impossible d’enregistrer le profil.');
    } finally {
      setSavingAction(null);
    }
  };

  const handleSaveAcademic = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingAction('academic');
    try {
      await updateConvexProfile({
        academic: {
          isStudent: user.academic.isStudent,
          university: acadUniv,
          filiere: acadFiliere,
          level: acadLevel,
          semester: acadSemester,
        },
      });
      const msg = 'Semestre académique mis à jour.';
      setSaveMessage(msg);
      toast.success(msg);
    } catch {
      toast.error('Impossible de mettre à jour le semestre.');
    } finally {
      setSavingAction(null);
    }
  };

  const handleSaveNotifications = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingAction('notifications');
    try {
      await updateConvexProfile({
        notifications: {
          emailReminders: notifReminders,
          liveSessionAlerts: notifLives,
          weeklyTip: notifWeekly,
          questionReplies: notifReplies,
        },
      });
      const msg = 'Préférences de notifications enregistrées.';
      setSaveMessage(msg);
      toast.success(msg);
    } catch {
      toast.error('Impossible d’enregistrer les préférences.');
    } finally {
      setSavingAction(null);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPassword) {
      toast.error('Indique ton mot de passe actuel.');
      return;
    }
    if (newPassword.length < 8) {
      toast.error('Le nouveau mot de passe doit contenir au moins 8 caractères.');
      return;
    }
    if (newPassword === currentPassword) {
      toast.error('Le nouveau mot de passe doit être différent de l’actuel.');
      return;
    }

    setSavingAction('password');
    try {
      if (convexAuth) {
        const result = await authClient.changePassword({
          currentPassword,
          newPassword,
          revokeOtherSessions: true,
        });
        if (result?.error) {
          toast.error(
            result.error.message ??
              'Mot de passe actuel incorrect ou changement impossible (compte Google ?).'
          );
          return;
        }
      } else {
        const res = await fetch('/api/auth', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'change_password',
            currentPassword,
            newPassword,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          toast.error(data.error || 'Impossible de modifier le mot de passe.');
          return;
        }
      }
      setCurrentPassword('');
      setNewPassword('');
      const msg = 'Mot de passe modifié avec succès.';
      setSaveMessage(msg);
      toast.success(msg);
    } catch {
      toast.error('Impossible de modifier le mot de passe pour le moment.');
    } finally {
      setSavingAction(null);
    }
  };

  const handleExportData = async () => {
    const json = {
      exportedAt: new Date().toISOString(),
      user,
      completedLessons: appState?.completedLessonIds ?? [],
      completedExercises: appState?.completedExerciseIds ?? [],
      prepaChecklist: appState?.prepaChecklistIds ?? [],
      quizAttempts: appState?.quizAttempts ?? [],
      payments: appState?.payments ?? [],
    };
    const blob = new Blob([JSON.stringify(json, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'mes-donnees-learnity.json';
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Export JSON téléchargé.');
  };

  const handleLogout = async () => {
    setSavingAction('logout');
    try {
      if (convexAuth) {
        await authClient.signOut().catch(() => null);
      }
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'logout' }),
      });
      if (res.ok) {
        const data = await res.json();
        setStateDirect(data);
        toast.success('Déconnexion effectuée.');
        router.push('/');
        router.refresh();
      }
    } finally {
      setSavingAction(null);
    }
  };

  const handleDeleteAccount = async () => {
    if (deleteConfirmText.trim().toUpperCase() !== 'SUPPRIMER') {
      toast.error('Tape exactement « SUPPRIMER » pour confirmer.');
      return;
    }

    setDeletingAccount(true);
    try {
      await deleteMyConvexAccount({ confirmation: deleteConfirmText.trim() });
      await clearAllWorkspaceDraftsForUser(user.id).catch(() => null);
      if (convexAuth) {
        await authClient.signOut().catch(() => null);
      }
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'logout' }),
      }).catch(() => null);
      if (res?.ok) {
        const data = (await res.json().catch(() => null)) as AppState | null;
        if (data) setStateDirect(data);
      }

      toast.success('Ton compte et tes données personnelles ont été supprimés.');
      router.push('/');
      router.refresh();
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Impossible de supprimer le compte pour le moment.';
      toast.error(msg);
    } finally {
      setDeletingAccount(false);
    }
  };

  return (
    <LearnerShell>
      <div className="space-y-6 max-w-3xl">
        <h1 className="text-3xl font-extrabold tracking-tight text-foreground">
          Profil et paramètres
        </h1>

        {saveMessage && (
          <p className="text-xs font-bold text-[#1D9A56] bg-[#EAF7EF] px-4 py-2.5 rounded-xl">
            {saveMessage}
          </p>
        )}

        <Tabs
          value={tab}
          onValueChange={(value) => {
            if (value === 'profil' || value === 'notifications' || value === 'securite') {
              setTab(value);
              setSaveMessage('');
            }
          }}
          className="flex flex-col w-full gap-6"
        >
          <TabsList className="inline-flex w-fit !h-10 items-center gap-1 p-1 rounded-xl bg-muted">
            <TabsTrigger
              value="profil"
              className="px-4 py-1.5 rounded-lg text-xs font-semibold text-muted-foreground data-active:bg-white data-active:text-[#141413] data-active:shadow-xs cursor-pointer"
            >
              Profil
            </TabsTrigger>
            <TabsTrigger
              value="notifications"
              className="px-4 py-1.5 rounded-lg text-xs font-semibold text-muted-foreground data-active:bg-white data-active:text-[#141413] data-active:shadow-xs cursor-pointer"
            >
              Notifications
            </TabsTrigger>
            <TabsTrigger
              value="securite"
              className="px-4 py-1.5 rounded-lg text-xs font-semibold text-muted-foreground data-active:bg-white data-active:text-[#141413] data-active:shadow-xs cursor-pointer"
            >
              Compte et sécurité
            </TabsTrigger>
          </TabsList>

          <TabsContent value="profil" className="w-full space-y-6 mt-0">
            <Card className="rounded-2xl border border-border ring-0 py-0 shadow-none">
              <CardContent className="p-6">
                <form onSubmit={handleSaveProfile} className="space-y-5">
                  <div className="flex flex-wrap items-center gap-4">
                    <Avatar className="w-14 h-14">
                      {user.avatarUrl && (
                        <AvatarImage
                          src={user.avatarUrl}
                          alt={user.name}
                          referrerPolicy="no-referrer"
                        />
                      )}
                      <AvatarFallback
                        style={{
                          backgroundColor: avatarColor,
                          color: getContrastTextColor(avatarColor),
                        }}
                        className="font-extrabold text-lg"
                      >
                        {user.initials ?? 'LN'}
                      </AvatarFallback>
                    </Avatar>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setShowColorPicker((v) => !v)}
                      className="rounded-xl border-input text-xs font-bold text-foreground hover:border-[#141413] hover:bg-white cursor-pointer"
                    >
                      Personnaliser l&apos;avatar
                    </Button>
                    {showColorPicker && (
                      <div className="flex items-center gap-2">
                        {AVATAR_COLORS.map((c) => (
                          <button
                            key={c.hex}
                            type="button"
                            onClick={() => handleSelectAvatarColor(c.hex)}
                            aria-label={`Couleur ${c.label}`}
                            style={{ backgroundColor: c.hex }}
                            className={`w-7 h-7 rounded-full border-2 transition-transform cursor-pointer ${
                              avatarColor === c.hex ? 'border-[#FF5218] scale-110' : 'border-white shadow-xs'
                            }`}
                          />
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="prof-name" className="text-xs font-semibold text-muted-foreground">
                        Prénom et nom
                      </Label>
                      <Input
                        id="prof-name"
                        type="text"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        className="h-10 px-3 rounded-xl border-input text-sm"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="prof-email" className="text-xs font-semibold text-muted-foreground">
                        E-mail
                      </Label>
                      <Input
                        id="prof-email"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="h-10 px-3 rounded-xl border-input text-sm"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="prof-goal" className="text-xs font-semibold text-muted-foreground">
                        Objectif
                      </Label>
                      <Select
                        value={goal}
                        onValueChange={(value) => {
                          if (value !== null) setGoal(value);
                        }}
                      >
                        <SelectTrigger
                          id="prof-goal"
                          className="w-full !h-10 px-3 rounded-xl border-input bg-white text-sm"
                        >
                          <SelectValue>{goal}</SelectValue>
                        </SelectTrigger>
                        <SelectContent className="rounded-xl border-border bg-white">
                          <SelectItem value="Devenir développeur front-end" className="text-sm">
                            Devenir développeur front-end
                          </SelectItem>
                          <SelectItem value="Découvrir la tech" className="text-sm">
                            Découvrir la tech
                          </SelectItem>
                          <SelectItem value="Réussir mes examens UNCHK" className="text-sm">
                            Réussir mes examens UNCHK
                          </SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="max-w-xs space-y-1.5">
                    <Label htmlFor="prof-level" className="text-xs font-semibold text-muted-foreground">
                      Niveau
                    </Label>
                    <Select
                      value={level}
                      onValueChange={(value) => {
                        if (value === 'Débutant' || value === 'Intermédiaire' || value === 'Avancé') {
                          setLevel(value);
                        }
                      }}
                    >
                      <SelectTrigger
                        id="prof-level"
                        className="w-full !h-10 px-3 rounded-xl border-input bg-white text-sm"
                      >
                        <SelectValue>{level}</SelectValue>
                      </SelectTrigger>
                      <SelectContent className="rounded-xl border-border bg-white">
                        <SelectItem value="Débutant" className="text-sm">
                          Débutant
                        </SelectItem>
                        <SelectItem value="Intermédiaire" className="text-sm">
                          Intermédiaire
                        </SelectItem>
                        <SelectItem value="Avancé" className="text-sm">
                          Avancé
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-muted-foreground">
                      Technologies qui t&apos;intéressent
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {ALL_TECHS.map((t) => {
                        const active = techs.includes(t);
                        return (
                          <Button
                            key={t}
                            type="button"
                            size="sm"
                            variant={active ? 'default' : 'outline'}
                            onClick={() => toggleTech(t)}
                            className={`px-3.5 h-8 rounded-full text-xs font-semibold cursor-pointer ${
                              active
                                ? 'bg-[#141413] border-[#141413] text-white hover:bg-[#2A2926]'
                                : 'bg-white border-input text-[#3D3B37] hover:border-[#141413]'
                            }`}
                          >
                            {active ? '✓ ' : ''}
                            {t}
                          </Button>
                        );
                      })}
                    </div>
                  </div>

                  <Button
                    type="submit"
                    loading={savingAction === 'profile'}
                    className="px-6 h-10 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
                  >
                    Enregistrer
                  </Button>
                </form>
              </CardContent>
            </Card>

            {/* Profil académique UNCHK */}
            <Card className="rounded-2xl border border-border ring-0 py-0 shadow-none">
              <CardHeader className="px-6 pt-6 pb-2 flex flex-row items-center justify-between">
                <div>
                  <CardTitle className="text-base font-extrabold text-foreground">
                    Profil académique
                  </CardTitle>
                  <CardDescription className="text-xs text-muted-foreground mt-0.5">
                    Sert à t&apos;afficher les UE de ton semestre dans Renforcement.
                  </CardDescription>
                </div>
                <Badge className="rounded bg-[#141413] text-white text-[10px] font-bold uppercase px-2 py-0.5 h-auto">
                  UNCHK
                </Badge>
              </CardHeader>
              <CardContent className="px-6 pb-6 pt-2">
                <form onSubmit={handleSaveAcademic} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="acad-univ" className="text-xs font-semibold text-muted-foreground">
                        Université
                      </Label>
                      <Select
                        value={acadUniv}
                        onValueChange={(value) => {
                          if (value !== null) setAcadUniv(value);
                        }}
                      >
                        <SelectTrigger
                          id="acad-univ"
                          className="w-full !h-10 px-3 rounded-xl border-input bg-white text-sm"
                        >
                          <SelectValue>{acadUniv}</SelectValue>
                        </SelectTrigger>
                        <SelectContent className="rounded-xl border-border bg-white">
                          {UNIVERSITIES.map((u) => (
                            <SelectItem key={u} value={u} className="text-sm">
                              {u}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="acad-fil" className="text-xs font-semibold text-muted-foreground">
                        Filière
                      </Label>
                      <Select
                        value={acadFiliere}
                        onValueChange={(value) => {
                          if (value !== null) setAcadFiliere(value);
                        }}
                      >
                        <SelectTrigger
                          id="acad-fil"
                          className="w-full !h-10 px-3 rounded-xl border-input bg-white text-sm"
                        >
                          <SelectValue>{acadFiliere}</SelectValue>
                        </SelectTrigger>
                        <SelectContent className="rounded-xl border-border bg-white">
                          {availableFilieres.map((fil) => (
                            <SelectItem key={fil} value={fil} className="text-sm">
                              {fil}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="acad-lvl" className="text-xs font-semibold text-muted-foreground">
                        Niveau
                      </Label>
                      <Select
                        value={acadLevel}
                        onValueChange={(value) => {
                          if (value === 'L1' || value === 'L2' || value === 'L3') {
                            setAcadLevel(value);
                            setAcadSemester(SEMESTERS_BY_LEVEL[value][0]);
                          }
                        }}
                      >
                        <SelectTrigger
                          id="acad-lvl"
                          className="w-full !h-10 px-3 rounded-xl border-input bg-white text-sm"
                        >
                          <SelectValue>{acadLevel}</SelectValue>
                        </SelectTrigger>
                        <SelectContent className="rounded-xl border-border bg-white">
                          <SelectItem value="L1" className="text-sm">
                            L1
                          </SelectItem>
                          <SelectItem value="L2" className="text-sm">
                            L2
                          </SelectItem>
                          <SelectItem value="L3" className="text-sm">
                            L3
                          </SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="max-w-[180px] space-y-1.5">
                    <Label htmlFor="acad-sem" className="text-xs font-semibold text-muted-foreground">
                      Semestre
                    </Label>
                    <Select
                      value={acadSemester}
                      onValueChange={(value) => {
                        if (
                          value === 'S1' ||
                          value === 'S2' ||
                          value === 'S3' ||
                          value === 'S4' ||
                          value === 'S5'
                        ) {
                          setAcadSemester(value);
                        }
                      }}
                    >
                      <SelectTrigger
                        id="acad-sem"
                        className="w-full !h-10 px-3 rounded-xl border-input bg-white text-sm"
                      >
                        <SelectValue>{acadSemester}</SelectValue>
                      </SelectTrigger>
                      <SelectContent className="rounded-xl border-border bg-white">
                        {SEMESTERS_BY_LEVEL[acadLevel].map((s) => (
                          <SelectItem key={s} value={s} className="text-sm">
                            {s}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <Button
                    type="submit"
                    variant="outline"
                    loading={savingAction === 'academic'}
                    className="px-5 h-10 rounded-xl border-input hover:border-[#141413] hover:bg-white text-xs font-bold text-foreground cursor-pointer"
                  >
                    Changer de semestre
                  </Button>
                </form>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="notifications" className="mt-0">
            <Card className="rounded-2xl border border-border ring-0 py-0 shadow-none">
              <CardHeader className="px-6 pt-6 pb-2">
                <CardTitle className="text-base font-extrabold text-foreground">
                  Préférences de notifications
                </CardTitle>
              </CardHeader>
              <CardContent className="px-6 pb-6 pt-2">
                <form onSubmit={handleSaveNotifications} className="space-y-4">
                  <div className="flex items-center justify-between gap-4 py-2">
                    <Label
                      htmlFor="notif-reminders"
                      className="text-sm font-normal text-foreground cursor-pointer"
                    >
                      Rappels d&apos;échéance d&apos;abonnement (J‑3 et grâce)
                    </Label>
                    <Switch
                      id="notif-reminders"
                      checked={notifReminders}
                      onCheckedChange={setNotifReminders}
                      className="data-checked:bg-[#141413] cursor-pointer"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-4 py-2">
                    <Label
                      htmlFor="notif-lives"
                      className="text-sm font-normal text-foreground cursor-pointer"
                    >
                      Rappels des séances live Google Meet (la veille)
                    </Label>
                    <Switch
                      id="notif-lives"
                      checked={notifLives}
                      onCheckedChange={setNotifLives}
                      className="data-checked:bg-[#141413] cursor-pointer"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-4 py-2">
                    <Label
                      htmlFor="notif-replies"
                      className="text-sm font-normal text-foreground cursor-pointer"
                    >
                      Réponses à mes questions sur les leçons
                    </Label>
                    <Switch
                      id="notif-replies"
                      checked={notifReplies}
                      onCheckedChange={setNotifReplies}
                      className="data-checked:bg-[#141413] cursor-pointer"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-4 py-2">
                    <Label
                      htmlFor="notif-weekly"
                      className="text-sm font-normal text-foreground cursor-pointer"
                    >
                      Conseil tech de la semaine (dimanche soir)
                    </Label>
                    <Switch
                      id="notif-weekly"
                      checked={notifWeekly}
                      onCheckedChange={setNotifWeekly}
                      className="data-checked:bg-[#141413] cursor-pointer"
                    />
                  </div>
                  <Button
                    type="submit"
                    loading={savingAction === 'notifications'}
                    className="px-6 h-10 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
                  >
                    Enregistrer les préférences
                  </Button>
                </form>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="securite" className="mt-0 space-y-6">
            <Card className="rounded-2xl border border-border ring-0 py-0 shadow-none">
              <CardHeader className="px-6 pt-6 pb-2">
                <CardTitle className="text-base font-extrabold text-foreground">
                  Mot de passe
                </CardTitle>
              </CardHeader>
              <CardContent className="px-6 pb-6 pt-2">
                <form
                  onSubmit={handleChangePassword}
                  className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end"
                >
                  <div className="space-y-1.5">
                    <Label htmlFor="cur-pw" className="text-xs font-semibold text-muted-foreground">
                      Mot de passe actuel
                    </Label>
                    <Input
                      id="cur-pw"
                      type="password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      required
                      placeholder="••••••••"
                      className="h-10 px-3 rounded-xl border-input text-sm"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="nxt-pw" className="text-xs font-semibold text-muted-foreground">
                      Nouveau mot de passe (min. 8 caractères)
                    </Label>
                    <Input
                      id="nxt-pw"
                      type="password"
                      minLength={8}
                      required
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="••••••••"
                      className="h-10 px-3 rounded-xl border-input text-sm"
                    />
                  </div>
                  <div>
                    <Button
                      type="submit"
                      loading={savingAction === 'password'}
                      className="px-5 h-10 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
                    >
                      Mettre à jour le mot de passe
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>

            <Card className="rounded-2xl border border-border ring-0 py-0 shadow-none">
              <CardHeader className="px-6 pt-6 pb-2">
                <CardTitle className="text-base font-extrabold text-foreground">
                  Compte et sécurité
                </CardTitle>
              </CardHeader>
              <CardContent className="px-6 pb-6 pt-3">
                <div className="flex flex-wrap gap-3">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleExportData}
                    className="px-4 h-10 rounded-xl border-input hover:border-[#141413] hover:bg-white text-xs font-bold text-foreground cursor-pointer"
                  >
                    Exporter mes données (JSON · Loi CDP 2008-12)
                  </Button>
                  <Button
                    type="button"
                    loading={savingAction === 'logout'}
                    onClick={handleLogout}
                    className="px-4 h-10 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
                  >
                    Se déconnecter
                  </Button>
                </div>
              </CardContent>
            </Card>

            <Card className="rounded-2xl border border-rose-200 bg-rose-50/40 ring-0 py-0 shadow-none">
              <CardHeader className="px-6 pt-6 pb-2">
                <CardTitle className="text-base font-extrabold text-rose-900">
                  Zone dangereuse — Suppression de compte
                </CardTitle>
                <CardDescription className="text-xs text-rose-800/80">
                  Supprime définitivement ton compte, ta progression, tes quiz, tes projets IDE,
                  ton historique IA et tes brouillons locaux. Les paiements et discussions publiques
                  sont anonymisés.
                </CardDescription>
              </CardHeader>
              <CardContent className="px-6 pb-6 pt-3">
                {!deleteDialogOpen ? (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setDeleteDialogOpen(true)}
                    className="px-4 h-10 rounded-xl border-rose-300 text-rose-700 hover:bg-rose-100 hover:text-rose-800 text-xs font-bold cursor-pointer"
                  >
                    Supprimer définitivement mon compte
                  </Button>
                ) : (
                  <div className="space-y-3 rounded-xl border border-rose-200 bg-white p-4">
                    <Label
                      htmlFor="delete-account-confirm"
                      className="text-xs font-bold text-rose-900"
                    >
                      Tape <span className="font-mono">SUPPRIMER</span> pour confirmer la
                      suppression irréversible :
                    </Label>
                    <Input
                      id="delete-account-confirm"
                      value={deleteConfirmText}
                      onChange={(e) => setDeleteConfirmText(e.target.value)}
                      placeholder="SUPPRIMER"
                      disabled={deletingAccount}
                      className="h-10 rounded-xl border-rose-200 text-sm"
                    />
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        disabled={
                          deletingAccount ||
                          deleteConfirmText.trim().toUpperCase() !== 'SUPPRIMER'
                        }
                        onClick={() => void handleDeleteAccount()}
                        className="px-4 h-9 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                      >
                        {deletingAccount ? 'Suppression en cours…' : 'Confirmer la suppression'}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        disabled={deletingAccount}
                        onClick={() => {
                          setDeleteDialogOpen(false);
                          setDeleteConfirmText('');
                        }}
                        className="px-4 h-9 rounded-xl border-input text-xs font-bold cursor-pointer"
                      >
                        Annuler
                      </Button>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </LearnerShell>
  );
}
