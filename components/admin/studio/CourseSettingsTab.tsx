'use client';

import { useState } from 'react';
import { Check, X } from 'lucide-react';
import type { CategoryNode, Course, CourseFormat, CourseLevel } from '@/lib/core/types';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';

export interface CourseSettingsPayload {
  title: string;
  subtitle: string;
  domain: string;
  technology: string;
  level: CourseLevel;
  format: CourseFormat;
  tags: string;
  prerequisites: string;
  lifetimePriceFcfa: number;
}

interface CourseSettingsTabProps {
  course: Course;
  categories: CategoryNode[];
  onSaveSettings: (payload: CourseSettingsPayload) => Promise<boolean>;
  onToggleStatus: () => Promise<void>;
}

export function CourseSettingsTab({
  course,
  categories,
  onSaveSettings,
  onToggleStatus,
}: CourseSettingsTabProps) {
  const [title, setTitle] = useState(course.title);
  const [subtitle, setSubtitle] = useState(course.subtitle);
  const [domain, setDomain] = useState(course.domain);
  const [technology, setTechnology] = useState(course.technology);
  const [level, setLevel] = useState<CourseLevel>(course.level);
  const [format, setFormat] = useState<CourseFormat>(course.format);
  const [tags, setTags] = useState(course.tags.join(', '));
  const [prerequisites, setPrerequisites] = useState(course.prerequisites);
  const [lifetimePrice, setLifetimePrice] = useState(String(course.lifetimePriceFcfa || ''));
  const [saving, setSaving] = useState(false);

  const allLessons = course.chapters.flatMap((ch) => ch.lessons);
  const hasPublicPreview = allLessons.some((l) => l.previewRank === 1);
  const hasQuiz = allLessons.some((l) => l.type === 'Quiz');
  const hasPrice = Number(lifetimePrice) > 0;

  const domainOptions = Array.from(new Set([course.domain, ...categories.map((c) => c.domain)]));
  const techOptions = Array.from(
    new Set([
      technology,
      ...(categories.find((c) => c.domain === domain)?.technologies ??
        categories.flatMap((c) => c.technologies)),
    ])
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveSettings({
        title,
        subtitle,
        domain,
        technology,
        level,
        format,
        tags,
        prerequisites,
        lifetimePriceFcfa: Number(lifetimePrice) || 0,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <form onSubmit={handleSubmit} className="lg:col-span-8">
        <Card className="rounded-2xl border border-[#E8E5DE] ring-0 py-0 shadow-none">
          <CardContent className="p-6 space-y-5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-extrabold text-[#141413]">
                  Paramètres généraux du cours
                </h2>
                <p className="text-xs text-[#6E6B65]">
                  Informations affichées sur le catalogue et la fiche publique.
                </p>
              </div>
              <Button
                type="submit"
                disabled={saving}
                className="px-4 h-9 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
              >
                {saving ? 'Enregistrement…' : 'Enregistrer les réglages'}
              </Button>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="set-title" className="text-xs font-semibold text-[#141413]">
                Titre du cours
              </Label>
              <Input
                id="set-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="h-10 px-3 rounded-xl border-[#D8D4CC] text-sm font-semibold"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="set-sub" className="text-xs font-semibold text-[#141413]">
                Sous-titre / Accroche
              </Label>
              <Textarea
                id="set-sub"
                rows={2}
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                className="p-3 rounded-xl border-[#D8D4CC] text-xs"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="set-dom" className="text-xs font-semibold text-[#141413]">
                  Domaine
                </Label>
                <Select
                  value={domain}
                  onValueChange={(value) => {
                    if (value !== null) {
                      setDomain(value);
                      const matchedTechs =
                        categories.find((c) => c.domain === value)?.technologies ?? [];
                      if (matchedTechs.length > 0 && !matchedTechs.includes(technology)) {
                        setTechnology(matchedTechs[0]);
                      }
                    }
                  }}
                >
                  <SelectTrigger
                    id="set-dom"
                    className="w-full !h-10 px-3 rounded-xl border-[#D8D4CC] bg-white text-xs"
                  >
                    <SelectValue>{domain}</SelectValue>
                  </SelectTrigger>
                  <SelectContent className="rounded-xl border-[#E8E5DE] bg-white">
                    {domainOptions.map((dom) => (
                      <SelectItem key={dom} value={dom} className="text-xs">
                        {dom}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="set-tech" className="text-xs font-semibold text-[#141413]">
                  Technologie
                </Label>
                <Select
                  value={technology}
                  onValueChange={(value) => {
                    if (value !== null) setTechnology(value);
                  }}
                >
                  <SelectTrigger
                    id="set-tech"
                    className="w-full !h-10 px-3 rounded-xl border-[#D8D4CC] bg-white text-xs"
                  >
                    <SelectValue>{technology}</SelectValue>
                  </SelectTrigger>
                  <SelectContent className="rounded-xl border-[#E8E5DE] bg-white">
                    {techOptions.map((t) => (
                      <SelectItem key={t} value={t} className="text-xs">
                        {t}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="set-lvl" className="text-xs font-semibold text-[#141413]">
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
                    id="set-lvl"
                    className="w-full !h-10 px-3 rounded-xl border-[#D8D4CC] bg-white text-xs"
                  >
                    <SelectValue>{level}</SelectValue>
                  </SelectTrigger>
                  <SelectContent className="rounded-xl border-[#E8E5DE] bg-white">
                    <SelectItem value="Débutant" className="text-xs">
                      Débutant
                    </SelectItem>
                    <SelectItem value="Intermédiaire" className="text-xs">
                      Intermédiaire
                    </SelectItem>
                    <SelectItem value="Avancé" className="text-xs">
                      Avancé
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="set-fmt" className="text-xs font-semibold text-[#141413]">
                  Format principal
                </Label>
                <Select
                  value={format}
                  onValueChange={(value) => {
                    if (value === 'Vidéo' || value === 'Texte') setFormat(value);
                  }}
                >
                  <SelectTrigger
                    id="set-fmt"
                    className="w-full !h-10 px-3 rounded-xl border-[#D8D4CC] bg-white text-xs"
                  >
                    <SelectValue>{format}</SelectValue>
                  </SelectTrigger>
                  <SelectContent className="rounded-xl border-[#E8E5DE] bg-white">
                    <SelectItem value="Vidéo" className="text-xs">
                      Vidéo
                    </SelectItem>
                    <SelectItem value="Texte" className="text-xs">
                      Texte
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="set-price" className="text-xs font-semibold text-[#141413]">
                  Prix à vie (FCFA)
                </Label>
                <Input
                  id="set-price"
                  type="number"
                  min={0}
                  value={lifetimePrice}
                  onChange={(e) => setLifetimePrice(e.target.value)}
                  className="h-10 px-3 rounded-xl border-[#D8D4CC] text-xs font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="set-tags" className="text-xs font-semibold text-[#141413]">
                  Tags (séparés par virgule)
                </Label>
                <Input
                  id="set-tags"
                  type="text"
                  value={tags}
                  onChange={(e) => setTags(e.target.value)}
                  placeholder="react, hooks, frontend"
                  className="h-10 px-3 rounded-xl border-[#D8D4CC] text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="set-pre" className="text-xs font-semibold text-[#141413]">
                  Prérequis
                </Label>
                <Input
                  id="set-pre"
                  type="text"
                  value={prerequisites}
                  onChange={(e) => setPrerequisites(e.target.value)}
                  placeholder="Aucun prérequis."
                  className="h-10 px-3 rounded-xl border-[#D8D4CC] text-xs"
                />
              </div>
            </div>
          </CardContent>
        </Card>
      </form>

      {/* Right Column: Publication Checklist */}
      <aside className="lg:col-span-4 space-y-4">
        <Card className="rounded-2xl border border-[#E8E5DE] ring-0 py-0 shadow-none">
          <CardContent className="p-5 space-y-4">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#6E6B65]">
              CHECKLIST AVANT PUBLICATION
            </p>
            <ul className="space-y-2.5 text-xs">
              <li
                className={`flex items-center gap-2 ${hasPublicPreview ? 'text-[#1D9A56]' : 'text-[#D9383A]'}`}
              >
                {hasPublicPreview ? <Check className="w-4 h-4 shrink-0" /> : <X className="w-4 h-4 shrink-0" />}
                <span>Au moins 1 leçon en aperçu public</span>
              </li>
              <li
                className={`flex items-center gap-2 ${hasQuiz ? 'text-[#1D9A56]' : 'text-[#B45309]'}`}
              >
                {hasQuiz ? <Check className="w-4 h-4 shrink-0" /> : <X className="w-4 h-4 shrink-0" />}
                <span>Quiz de validation configuré</span>
              </li>
              <li
                className={`flex items-center gap-2 ${hasPrice ? 'text-[#1D9A56]' : 'text-[#D9383A]'}`}
              >
                {hasPrice ? <Check className="w-4 h-4 shrink-0" /> : <X className="w-4 h-4 shrink-0" />}
                <span>Prix d&apos;achat à vie saisi</span>
              </li>
            </ul>

            <p className="text-[11px] text-[#6E6B65] leading-relaxed pt-1 border-t border-[#F1EFEA]">
              Durée estimée : <strong className="text-[#141413]">{course.totalDuration}</strong> · Inclus dans l&apos;abonnement Premium.
            </p>

            {course.kind === 'training' && (
              <Button
                type="button"
                onClick={() => void onToggleStatus()}
                className="w-full h-10 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold cursor-pointer"
              >
                {course.status === 'Publié' ? 'Repasser en brouillon' : 'Publier le cours'}
              </Button>
            )}
          </CardContent>
        </Card>
      </aside>
    </div>
  );
}
