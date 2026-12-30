'use client';

import { useState } from 'react';
import { useMutation } from 'convex/react';
import { toast } from 'sonner';
import { api } from '@/convex/_generated/api';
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
import {
  ALL_TECHS,
  AVATAR_COLORS,
  SEMESTERS_BY_LEVEL,
  UNIVERSITIES,
} from './profil-helpers';

interface ProfileGeneralTabProps {
  user: User;
  filieres: string[];
  onSaveMessage: (msg: string) => void;
}

export function ProfileGeneralTab({
  user,
  filieres,
  onSaveMessage,
}: ProfileGeneralTabProps) {
  const updateConvexProfile = useMutation(api.users.updateMyProfile);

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

  const [savingAction, setSavingAction] = useState<'profile' | 'academic' | null>(null);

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
      onSaveMessage(msg);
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
      onSaveMessage(msg);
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
    </div>
  );
}
