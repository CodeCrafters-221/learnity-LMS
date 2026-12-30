'use client';

import { Cloud, Code2, FolderGit2, Sparkles, Trash2 } from 'lucide-react';
import type { CodeLanguage } from '@/lib/core/lab-types';
import type { PdfCoursePlan } from '@/lib/core/lesson-blocks';
import type { Course, CourseKind, CourseLevel } from '@/lib/core/types';
import { Badge } from '@/components/ui/badge';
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
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';

interface AiReviewPanelProps {
  plan: PdfCoursePlan;
  setPlan: (plan: PdfCoursePlan) => void;
  storedPdfSource: {
    url: string;
    fileName: string;
    sizeLabel: string;
    isConvex: boolean;
  } | null;
  kind: CourseKind;
  existingCourses: Course[];
  selectedTargetCourse: Course | undefined;
  categories: { domain: string }[];
  destinationMode: 'new' | 'existing';
  setDestinationMode: (mode: 'new' | 'existing') => void;
  targetCourseId: string;
  setTargetCourseId: (id: string) => void;
  splitMode: 'two_lessons' | 'one_lesson';
  setSplitMode: (mode: 'two_lessons' | 'one_lesson') => void;
  priceFcfa: number;
  setPriceFcfa: (value: number) => void;
  ueCode: string;
  setUeCode: (value: string) => void;
  semester: string;
  setSemester: (value: string) => void;
  autoGenExercises: boolean;
  setAutoGenExercises: (value: boolean) => void;
  autoGenProject: boolean;
  setAutoGenProject: (value: boolean) => void;
  autoGenCount: number;
  setAutoGenCount: (value: number) => void;
  autoGenLang: CodeLanguage;
  setAutoGenLang: (value: CodeLanguage) => void;
  onUpdateChapterTitle: (idx: number, title: string) => void;
  onRemoveChapter: (idx: number) => void;
  onBackToUpload: () => void;
  onConfirmImport: () => void;
}

export function AiReviewPanel({
  plan,
  setPlan,
  storedPdfSource,
  kind,
  existingCourses,
  selectedTargetCourse,
  categories,
  destinationMode,
  setDestinationMode,
  targetCourseId,
  setTargetCourseId,
  splitMode,
  setSplitMode,
  priceFcfa,
  setPriceFcfa,
  ueCode,
  setUeCode,
  semester,
  setSemester,
  autoGenExercises,
  setAutoGenExercises,
  autoGenProject,
  setAutoGenProject,
  autoGenCount,
  setAutoGenCount,
  autoGenLang,
  setAutoGenLang,
  onUpdateChapterTitle,
  onRemoveChapter,
  onBackToUpload,
  onConfirmImport,
}: AiReviewPanelProps) {
  return (
    <Card className="rounded-2xl border border-border bg-white shadow-none ring-0 py-0">
      <CardContent className="p-6 space-y-5">
        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-background border border-border px-4 py-3 text-xs">
          <Badge variant="secondary" className="bg-white border border-border text-foreground font-bold">
            {plan.totalPages} pages
          </Badge>
          <Badge variant="secondary" className="bg-white border border-border text-foreground font-bold">
            {plan.chapters.length} chapitres
          </Badge>
          {storedPdfSource && (
            <Badge className="bg-[#EAF7EF] text-[#15803D] border border-[#BBF7D0] font-bold gap-1">
              <Cloud className="w-3 h-3" />
              Source : {storedPdfSource.fileName}
            </Badge>
          )}
          {plan.detectedAtelierCount > 0 && (
            <Badge variant="secondary" className="bg-[#FFF2EC] text-[#C2410C] font-bold">
              {plan.detectedAtelierCount} ateliers
            </Badge>
          )}
          {plan.detectedAuditCount > 0 && (
            <Badge variant="secondary" className="bg-warning-subtle text-warning-foreground font-bold">
              {plan.detectedAuditCount} audits IA
            </Badge>
          )}
          {plan.detectedQuizCount > 0 && (
            <Badge variant="secondary" className="bg-[#EAF7EF] text-[#1D9A56] font-bold">
              {plan.detectedQuizCount} quiz
            </Badge>
          )}
        </div>

        {existingCourses.length > 0 && (
          <div className="rounded-xl border border-border bg-background p-4 space-y-3">
            <Label className="text-xs font-extrabold text-foreground">
              Destination de l&apos;import
            </Label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setDestinationMode('new')}
                className={`text-left px-3.5 py-2.5 rounded-xl border text-xs font-bold cursor-pointer ${
                  destinationMode === 'new'
                    ? 'bg-white border-[#141413] text-foreground'
                    : 'bg-transparent border-border text-muted-foreground'
                }`}
              >
                Créer un nouveau cours
              </button>
              <button
                type="button"
                onClick={() => {
                  setDestinationMode('existing');
                  if (!targetCourseId && existingCourses[0]) {
                    setTargetCourseId(existingCourses[0].id);
                  }
                }}
                className={`text-left px-3.5 py-2.5 rounded-xl border text-xs font-bold cursor-pointer ${
                  destinationMode === 'existing'
                    ? 'bg-white border-[#FF5218] text-foreground'
                    : 'bg-transparent border-border text-muted-foreground'
                }`}
              >
                Ajouter à un cours existant
              </button>
            </div>

            {destinationMode === 'existing' && (
              <Select
                value={selectedTargetCourse?.id ?? ''}
                onValueChange={(v) => {
                  if (v) setTargetCourseId(v);
                }}
              >
                <SelectTrigger className="w-full !h-9 rounded-xl border-input bg-white text-xs font-semibold">
                  <SelectValue>
                    {selectedTargetCourse
                      ? `${selectedTargetCourse.title} (${selectedTargetCourse.chapters.length} ch.)`
                      : 'Sélectionner un cours'}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent className="rounded-xl border-border bg-white">
                  {existingCourses.map((c) => (
                    <SelectItem key={c.id} value={c.id} className="text-xs">
                      {c.title} ({c.chapters.length} chapitres)
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>
        )}

        {destinationMode === 'new' && (
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-foreground">Titre du cours</Label>
              <Input
                value={plan.title}
                onChange={(e) => setPlan({ ...plan, title: e.target.value })}
                className="h-10 rounded-xl border-input text-sm font-semibold"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-foreground">Sous-titre</Label>
              <Textarea
                value={plan.subtitle}
                onChange={(e) => setPlan({ ...plan, subtitle: e.target.value })}
                rows={2}
                className="rounded-xl border-input text-xs"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-foreground">Domaine</Label>
                <Select
                  value={plan.domain}
                  onValueChange={(v) => {
                    if (v) setPlan({ ...plan, domain: v });
                  }}
                >
                  <SelectTrigger className="w-full !h-9 rounded-xl border-input bg-white text-xs">
                    <SelectValue>{plan.domain}</SelectValue>
                  </SelectTrigger>
                  <SelectContent className="rounded-xl border-border bg-white">
                    {Array.from(
                      new Set([plan.domain, ...categories.map((c) => c.domain)])
                    ).map((dom) => (
                      <SelectItem key={dom} value={dom} className="text-xs">
                        {dom}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-foreground">Technologie</Label>
                <Input
                  value={plan.technology}
                  onChange={(e) => setPlan({ ...plan, technology: e.target.value })}
                  className="h-9 rounded-xl border-input text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-foreground">Niveau</Label>
                <Select
                  value={plan.level}
                  onValueChange={(v) => {
                    if (v) setPlan({ ...plan, level: v as CourseLevel });
                  }}
                >
                  <SelectTrigger className="w-full !h-9 rounded-xl border-input bg-white text-xs">
                    <SelectValue>{plan.level}</SelectValue>
                  </SelectTrigger>
                  <SelectContent className="rounded-xl border-border bg-white">
                    <SelectItem value="Débutant" className="text-xs">Débutant</SelectItem>
                    <SelectItem value="Intermédiaire" className="text-xs">Intermédiaire</SelectItem>
                    <SelectItem value="Avancé" className="text-xs">Avancé</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-foreground">
              Découpage des chapitres
            </Label>
            <Select
              value={splitMode}
              onValueChange={(v) => {
                if (v === 'two_lessons' || v === 'one_lesson') setSplitMode(v);
              }}
            >
              <SelectTrigger className="w-full !h-9 rounded-xl border-input bg-white text-xs">
                <SelectValue>
                  {splitMode === 'two_lessons'
                    ? '2 leçons / chapitre (Cours + Atelier & Audit)'
                    : '1 leçon complète / chapitre'}
                </SelectValue>
              </SelectTrigger>
              <SelectContent className="rounded-xl border-border bg-white">
                <SelectItem value="two_lessons" className="text-xs">
                  2 leçons / chapitre (Cours + Atelier &amp; Audit)
                </SelectItem>
                <SelectItem value="one_lesson" className="text-xs">
                  1 leçon complète / chapitre
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          {destinationMode === 'new' &&
            (kind === 'reinforcement' ? (
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-foreground">Code UE</Label>
                  <Input
                    value={ueCode}
                    onChange={(e) => setUeCode(e.target.value)}
                    className="h-9 rounded-xl border-input text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-foreground">Semestre</Label>
                  <Input
                    value={semester}
                    onChange={(e) => setSemester(e.target.value)}
                    className="h-9 rounded-xl border-input text-xs"
                  />
                </div>
              </div>
            ) : (
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-foreground">
                  Prix accès à vie (FCFA)
                </Label>
                <Input
                  type="number"
                  min={0}
                  step={500}
                  value={priceFcfa}
                  onChange={(e) => setPriceFcfa(Math.max(0, Number(e.target.value) || 0))}
                  className="h-9 rounded-xl border-input text-xs"
                />
              </div>
            ))}
        </div>

        <div className="space-y-2">
          <Label className="text-xs font-semibold text-foreground">
            Chapitres détectés ({plan.chapters.length})
          </Label>
          <div className="space-y-2">
            {plan.chapters.map((ch, idx) => (
              <div
                key={`${ch.code}-${idx}`}
                className="flex items-center gap-2 rounded-xl border border-border bg-background p-2.5"
              >
                <span className="px-2 py-0.5 rounded-md bg-[#141413] text-white text-[10px] font-bold shrink-0">
                  {ch.code}
                </span>
                <Input
                  value={ch.title}
                  onChange={(e) => onUpdateChapterTitle(idx, e.target.value)}
                  className="h-8 bg-white border-border rounded-lg text-xs font-semibold flex-1"
                />
                <span className="text-[10px] font-semibold text-muted-foreground shrink-0">
                  p.{ch.pageStart}
                  {ch.pageEnd > ch.pageStart ? `–${ch.pageEnd}` : ''}
                </span>
                {plan.chapters.length > 1 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => onRemoveChapter(idx)}
                    className="h-7 w-7 text-muted-foreground hover:text-red-600 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-border bg-background p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="space-y-0.5">
              <p className="text-xs font-extrabold text-foreground flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#FF5218]" />
                Automatisation Pratique (optionnel)
              </p>
              <p className="text-[11px] text-muted-foreground">
                Génère automatiquement des exercices et/ou un projet guidé en brouillon, liés à ce cours et pré-certifiés Red/Green.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex items-center justify-between gap-3 rounded-xl border border-border bg-white px-3 py-2.5 cursor-pointer">
              <div className="flex items-center gap-2 min-w-0">
                <Code2 className="w-4 h-4 text-[#FF5218] shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-bold text-foreground">Exercices pratiques</p>
                  <p className="text-[10px] text-muted-foreground">Code + tests auto-certifiés</p>
                </div>
              </div>
              <Switch
                checked={autoGenExercises}
                onCheckedChange={setAutoGenExercises}
              />
            </label>

            <label className="flex items-center justify-between gap-3 rounded-xl border border-border bg-white px-3 py-2.5 cursor-pointer">
              <div className="flex items-center gap-2 min-w-0">
                <FolderGit2 className="w-4 h-4 text-[#FF5218] shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-bold text-foreground">1 Projet guidé final</p>
                  <p className="text-[10px] text-muted-foreground">Projet complet lié au cours</p>
                </div>
              </div>
              <Switch
                checked={autoGenProject}
                onCheckedChange={setAutoGenProject}
              />
            </label>
          </div>

          {(autoGenExercises || autoGenProject) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div className="space-y-1">
                <Label className="text-[11px] font-semibold text-muted-foreground">
                  Langage principal des exercices
                </Label>
                <select
                  value={autoGenLang}
                  onChange={(e) => setAutoGenLang(e.target.value as CodeLanguage)}
                  className="w-full h-8 rounded-lg border border-input bg-white px-2.5 text-xs font-semibold text-foreground"
                >
                  <option value="javascript">JavaScript</option>
                  <option value="typescript">TypeScript</option>
                  <option value="html">HTML / CSS</option>
                  <option value="css">CSS</option>
                </select>
              </div>
              {autoGenExercises && (
                <div className="space-y-1">
                  <Label className="text-[11px] font-semibold text-muted-foreground">
                    Nombre d’exercices à générer
                  </Label>
                  <select
                    value={autoGenCount}
                    onChange={(e) => setAutoGenCount(Number(e.target.value))}
                    className="w-full h-8 rounded-lg border border-input bg-white px-2.5 text-xs font-semibold text-foreground"
                  >
                    {[1, 2, 3, 4, 5].map((n) => (
                      <option key={n} value={n}>
                        {n} exercice{n > 1 ? 's' : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 pt-2">
          <Button
            type="button"
            variant="outline"
            onClick={onBackToUpload}
            className="rounded-xl border-input text-xs font-bold cursor-pointer"
          >
            ← Changer de source
          </Button>
          <Button
            type="button"
            onClick={onConfirmImport}
            disabled={!plan.title.trim() || plan.chapters.length === 0}
            className="rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold gap-2 px-5 h-10 cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            {destinationMode === 'existing'
              ? 'Ajouter ce tome au cours'
              : 'Importer et structurer le cours'}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
