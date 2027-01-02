'use client';

import { useMemo, useRef, useState } from 'react';
import { useMutation } from 'convex/react';
import { CheckCircle2, Clock, Mail } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/convex/_generated/api';
import { useAppState } from '@/components/providers/AppProvider';
import { authClient } from '@/lib/auth-client';
import type { AiLearningPath } from '@/lib/core/ai-types';
import { isStaffRole } from '@/lib/core/rbac';
import {
  buildTechnologyCatalog,
  flattenTechnologyCatalog,
} from '@/lib/core/technologies';
import type { CourseLevel, User } from '@/lib/core/types';
import {
  canAccessUnchk,
  isPendingUnchkVerification,
  isUnchkEmail,
} from '@/lib/core/unchk-access';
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
import {
  AVATAR_COLORS,
  SEMESTERS_BY_LEVEL,
  UNIVERSITIES,
} from './profil-helpers';

interface ProfileGeneralTabProps {
  user: User;
  filieres: string[];
  onSaveMessage: (msg: string) => void;
}

const STANDARD_GOALS = [
  'Découvrir la tech',
  'Devenir développeur front-end',
  'Me lancer en freelance',
];

const UNCHK_GOAL = 'Réussir mes examens UNCHK';

function serializeTechSet(list: string[]): string {
  return Array.from(new Set(list.map((t) => t.trim()).filter(Boolean)))
    .sort()
    .join('|');
}

export function ProfileGeneralTab({
  user,
  filieres,
  onSaveMessage,
}: ProfileGeneralTabProps) {
  const { state, refreshState, updateState } = useAppState();
  const updateConvexProfile = useMutation(api.users.updateMyProfile);

  const isUnchkUser = isUnchkEmail(user.email);
  const canSeeAcademic = isUnchkUser || isStaffRole(user.role);
  const isVerifiedUnchk = isUnchkUser && canAccessUnchk(user);
  const isPendingUnchk = isPendingUnchkVerification(user);

  const [name, setName] = useState(user.name);
  const [avatarColor, setAvatarColor] = useState(user.avatarColor ?? '#141413');
  const [showColorPicker, setShowColorPicker] = useState(false);
  const [goal, setGoal] = useState(
    !canSeeAcademic && user.goal === UNCHK_GOAL ? STANDARD_GOALS[0] : user.goal
  );
  const [level, setLevel] = useState<CourseLevel>(user.level);
  const [techs, setTechs] = useState<string[]>(user.technologies);

  const [acadUniv, setAcadUniv] = useState(
    user.academic.university || 'UNCHK — Université numérique Cheikh Hamidou Kane'
  );
  const [acadFiliere, setAcadFiliere] = useState(
    user.academic.filiere || "Informatique, Développement d'Applications (IDA)"
  );
  const [acadLevel, setAcadLevel] = useState<'L1' | 'L2' | 'L3'>(user.academic.level);
  const [acadSemester, setAcadSemester] = useState<'S1' | 'S2' | 'S3' | 'S4' | 'S5'>(
    user.academic.semester
  );

  const [savingAction, setSavingAction] = useState<'profile' | 'academic' | null>(null);
  const [resendingEmail, setResendingEmail] = useState(false);
  const [verificationSent, setVerificationSent] = useState(false);

  const lastSavedPrefsRef = useRef({
    technologies: user.technologies,
    level: user.level,
    goal: user.goal,
  });

  const availableTechs = useMemo(() => {
    const groups = buildTechnologyCatalog({
      categories: state?.categories,
      courses: state?.courses,
    });
    const catalogTechs = flattenTechnologyCatalog(groups);
    return Array.from(new Set([...catalogTechs, ...techs].filter(Boolean)));
  }, [state?.categories, state?.courses, techs]);

  const availableGoals = useMemo(() => {
    const base = canSeeAcademic ? [...STANDARD_GOALS, UNCHK_GOAL] : [...STANDARD_GOALS];
    if (goal && (canSeeAcademic || goal !== UNCHK_GOAL) && !base.includes(goal)) {
      base.push(goal);
    }
    return base;
  }, [canSeeAcademic, goal]);

  const availableUniversities = useMemo(
    () => Array.from(new Set([acadUniv, ...UNIVERSITIES].filter(Boolean))),
    [acadUniv]
  );

  const availableFilieres = useMemo(
    () =>
      Array.from(
        new Set(
          [
            ...filieres,
            user.academic.filiere,
            "Informatique, Développement d'Applications (IDA)",
          ].filter(Boolean)
        )
      ),
    [filieres, user.academic.filiere]
  );

  const toggleTech = (t: string) => {
    setTechs((prev) => (prev.includes(t) ? prev.filter((i) => i !== t) : [...prev, t]));
  };

  const handleSelectAvatarColor = async (hex: string) => {
    setAvatarColor(hex);
    try {
      await updateConvexProfile({ avatarColor: hex });
      const msg = 'Couleur d’avatar enregistrée.';
      onSaveMessage(msg);
      toast.success(msg);
    } catch {
      toast.error('Impossible de modifier l’avatar.');
    }
  };

  const handleResendVerification = async () => {
    setResendingEmail(true);
    try {
      const result = await authClient.sendVerificationEmail({
        email: user.email,
        callbackURL: '/profil?verified=1',
      });
      if (result?.error) {
        toast.error(
          result.error.message ?? "Impossible de renvoyer l'e-mail de confirmation."
        );
        return;
      }
      setVerificationSent(true);
      toast.success(`Lien de confirmation renvoyé à ${user.email}.`);
    } catch {
      toast.error("Impossible de renvoyer l'e-mail de confirmation.");
    } finally {
      setResendingEmail(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingAction('profile');

    const learningPrefsChanged =
      serializeTechSet(techs) !== serializeTechSet(lastSavedPrefsRef.current.technologies) ||
      level !== lastSavedPrefsRef.current.level ||
      goal.trim() !== lastSavedPrefsRef.current.goal.trim();

    try {
      await updateConvexProfile({
        name,
        avatarColor,
        goal,
        level,
        technologies: techs,
      });

      lastSavedPrefsRef.current = {
        technologies: [...techs],
        level,
        goal,
      };

      if (learningPrefsChanged) {
        await refreshState({ force: true });
        try {
          const res = await fetch('/api/ai/learning-path', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              useAi: false,
              goal,
              technologies: techs,
              level,
            }),
          });
          if (res.ok) {
            const data = (await res.json().catch(() => null)) as {
              learningPath?: AiLearningPath | null;
              state?: { aiLearningPath?: AiLearningPath | null };
            } | null;
            const nextLearningPath =
              data?.learningPath ?? data?.state?.aiLearningPath ?? null;
            if (nextLearningPath) {
              updateState((prev) =>
                prev ? { ...prev, aiLearningPath: nextLearningPath } : prev
              );
            }
          }
        } catch {
          // Profile is already saved in Convex; keep graceful UX if path refresh fails
        }
        const msg = 'Profil enregistré et Parcours IA mis à jour selon tes technologies !';
        onSaveMessage(msg);
        toast.success(msg);
      } else {
        const msg = 'Profil enregistré.';
        onSaveMessage(msg);
        toast.success(msg);
      }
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
          isStudent: true,
          university: acadUniv,
          filiere: acadFiliere,
          level: acadLevel,
          semester: acadSemester,
        },
      });
      await refreshState({ force: true });
      const msg = 'Semestre académique mis à jour.';
      onSaveMessage(msg);
      toast.success(msg);
    } catch {
      toast.error('Impossible de mettre à jour le semestre.');
    } finally {
      setSavingAction(null);
    }
  };

  return (
    <div className="w-full space-y-6">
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
                        avatarColor === c.hex
                          ? 'border-[#FF5218] scale-110'
                          : 'border-white shadow-xs'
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
                <div className="flex items-center justify-between gap-2">
                  <Label
                    htmlFor="prof-email"
                    className="text-xs font-semibold text-muted-foreground"
                  >
                    E-mail
                  </Label>
                  {isVerifiedUnchk && (
                    <Badge className="rounded-md bg-[#EAF7EF] text-[#15803D] border border-[#C9EBD5] text-[10px] font-bold px-1.5 py-0 h-4 gap-1">
                      <CheckCircle2 className="w-2.5 h-2.5" />
                      <span>UNCHK vérifié</span>
                    </Badge>
                  )}
                  {isPendingUnchk && (
                    <Badge className="rounded-md bg-[#FEF3C7] text-[#B45309] border border-[#FDE293] text-[10px] font-bold px-1.5 py-0 h-4 gap-1">
                      <Clock className="w-2.5 h-2.5" />
                      <span>À confirmer</span>
                    </Badge>
                  )}
                </div>
                <Input
                  id="prof-email"
                  type="email"
                  value={user.email}
                  disabled
                  readOnly
                  className="h-10 px-3 rounded-xl border-input text-sm bg-muted/60 text-muted-foreground cursor-not-allowed"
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
                    {availableGoals.map((g) => (
                      <SelectItem key={g} value={g} className="text-sm">
                        {g}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {isPendingUnchk && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl bg-[#FEF3C7] border border-[#FDE293] px-4 py-3 text-xs text-[#92400E]">
                <div className="flex items-start gap-2">
                  <Clock className="w-4 h-4 shrink-0 mt-0.5 text-[#B45309]" />
                  <div>
                    <p className="font-bold text-[#78350F]">
                      E-mail UNCHK en attente de confirmation
                    </p>
                    <p className="mt-0.5">
                      Confirme ton adresse <span className="font-mono">{user.email}</span> pour
                      débloquer ton espace privé Renforcement UNCHK.
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={resendingEmail}
                  loading={resendingEmail}
                  onClick={handleResendVerification}
                  className="h-8 rounded-lg bg-white border-[#FDE293] text-[#78350F] hover:bg-[#FFFBEB] text-xs font-bold shrink-0 cursor-pointer"
                >
                  <Mail className="w-3.5 h-3.5 mr-1.5" />
                  {verificationSent ? 'Lien renvoyé ✓' : 'Renvoyer le lien'}
                </Button>
              </div>
            )}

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
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-muted-foreground">
                  Technologies qui t&apos;intéressent
                </p>
                <span className="text-[11px] text-muted-foreground">
                  Met à jour automatiquement ton Parcours IA à l&apos;enregistrement
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {availableTechs.map((t) => {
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

      {canSeeAcademic && (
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
                  <Label
                    htmlFor="acad-univ"
                    className="text-xs font-semibold text-muted-foreground"
                  >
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
                      {availableUniversities.map((u) => (
                        <SelectItem key={u} value={u} className="text-sm">
                          {u}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label
                    htmlFor="acad-fil"
                    className="text-xs font-semibold text-muted-foreground"
                  >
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
                  <Label
                    htmlFor="acad-lvl"
                    className="text-xs font-semibold text-muted-foreground"
                  >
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
      )}
    </div>
  );
}
