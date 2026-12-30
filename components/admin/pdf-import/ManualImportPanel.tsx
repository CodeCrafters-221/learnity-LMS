'use client';

import { ImagePlus, Loader2, Plus, Scissors, Trash2, Upload, X } from 'lucide-react';
import type { Course, CourseLevel } from '@/lib/core/types';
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
import { createEmptyChapter, type ManualChapterDraft } from '../pdf-import-helpers';

interface ManualImportPanelProps {
  existingCourses: Course[];
  selectedTargetCourse: Course | undefined;
  categories: { domain: string }[];
  destinationMode: 'new' | 'existing';
  setDestinationMode: (mode: 'new' | 'existing') => void;
  targetCourseId: string;
  setTargetCourseId: (id: string) => void;
  manualTitle: string;
  setManualTitle: (value: string) => void;
  manualSubtitle: string;
  setManualSubtitle: (value: string) => void;
  manualDomain: string;
  setManualDomain: (value: string) => void;
  manualTechnology: string;
  setManualTechnology: (value: string) => void;
  manualLevel: CourseLevel;
  setManualLevel: (value: CourseLevel) => void;
  splitMode: 'two_lessons' | 'one_lesson';
  setSplitMode: (mode: 'two_lessons' | 'one_lesson') => void;
  priceFcfa: number;
  setPriceFcfa: (value: number) => void;
  manualChapters: ManualChapterDraft[];
  setManualChapters: React.Dispatch<React.SetStateAction<ManualChapterDraft[]>>;
  onUpdateManualChapter: (idx: number, patch: Partial<ManualChapterDraft>) => void;
  onManualImageUpload: (idx: number, file: File | null) => void;
  manualSaving: boolean;
  onCancel: () => void;
  onSubmit: () => void;
}

export function ManualImportPanel({
  existingCourses,
  selectedTargetCourse,
  categories,
  destinationMode,
  setDestinationMode,
  targetCourseId,
  setTargetCourseId,
  manualTitle,
  setManualTitle,
  manualSubtitle,
  setManualSubtitle,
  manualDomain,
  setManualDomain,
  manualTechnology,
  setManualTechnology,
  manualLevel,
  setManualLevel,
  splitMode,
  setSplitMode,
  priceFcfa,
  setPriceFcfa,
  manualChapters,
  setManualChapters,
  onUpdateManualChapter,
  onManualImageUpload,
  manualSaving,
  onCancel,
  onSubmit,
}: ManualImportPanelProps) {
  return (
    <Card className="rounded-2xl border border-border bg-white shadow-none ring-0 py-0">
      <CardContent className="p-6 space-y-5">
        {existingCourses.length > 0 && (
          <div className="rounded-xl border border-border bg-background p-4 space-y-3">
            <Label className="text-xs font-extrabold text-foreground">Destination</Label>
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
              <Label className="text-xs font-semibold text-foreground">Titre du cours *</Label>
              <Input
                value={manualTitle}
                onChange={(e) => setManualTitle(e.target.value)}
                placeholder="Ex: Maîtriser HTML5 & CSS3 (Standards 2026)"
                className="h-10 rounded-xl border-input text-sm font-semibold"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-foreground">Sous-titre</Label>
              <Textarea
                value={manualSubtitle}
                onChange={(e) => setManualSubtitle(e.target.value)}
                rows={2}
                placeholder="Résumé court de ce que l'apprenant va maîtriser…"
                className="rounded-xl border-input text-xs"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-foreground">Domaine</Label>
                <Select
                  value={manualDomain}
                  onValueChange={(v) => {
                    if (v) setManualDomain(v);
                  }}
                >
                  <SelectTrigger className="w-full !h-9 rounded-xl border-input bg-white text-xs">
                    <SelectValue>{manualDomain}</SelectValue>
                  </SelectTrigger>
                  <SelectContent className="rounded-xl border-border bg-white">
                    {Array.from(
                      new Set([manualDomain, ...categories.map((c) => c.domain)])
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
                  value={manualTechnology}
                  onChange={(e) => setManualTechnology(e.target.value)}
                  className="h-9 rounded-xl border-input text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-foreground">Niveau</Label>
                <Select
                  value={manualLevel}
                  onValueChange={(v) => {
                    if (v) setManualLevel(v as CourseLevel);
                  }}
                >
                  <SelectTrigger className="w-full !h-9 rounded-xl border-input bg-white text-xs">
                    <SelectValue>{manualLevel}</SelectValue>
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
            <Label className="text-xs font-semibold text-foreground">Découpage</Label>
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
          {destinationMode === 'new' && (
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
          )}
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <Label className="text-sm font-extrabold text-foreground">
              Chapitres découpés ({manualChapters.length})
            </Label>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                setManualChapters((prev) => [...prev, createEmptyChapter(prev.length + 1)])
              }
              className="h-8 rounded-xl border-[#141413] text-xs font-bold gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Ajouter un chapitre
            </Button>
          </div>

          <div className="space-y-3">
            {manualChapters.map((ch, idx) => (
              <div
                key={ch.id}
                className="rounded-2xl border border-border bg-background p-4 space-y-3"
              >
                <div className="flex items-center gap-2">
                  <Input
                    value={ch.code}
                    onChange={(e) => onUpdateManualChapter(idx, { code: e.target.value })}
                    className="w-20 h-9 bg-[#141413] text-white border-[#141413] rounded-lg text-[11px] font-bold text-center"
                  />
                  <Input
                    value={ch.title}
                    onChange={(e) => onUpdateManualChapter(idx, { title: e.target.value })}
                    placeholder="Titre du chapitre (ex: Structure HTML5)"
                    className="h-9 bg-white border-input rounded-lg text-xs font-semibold flex-1"
                  />
                  <Input
                    value={ch.duration}
                    onChange={(e) => onUpdateManualChapter(idx, { duration: e.target.value })}
                    placeholder="12 min"
                    className="w-20 h-9 bg-white border-input rounded-lg text-xs text-center"
                  />
                  {manualChapters.length > 1 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() =>
                        setManualChapters((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="h-9 w-9 text-muted-foreground hover:text-red-600 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  )}
                </div>

                <Textarea
                  value={ch.contentMarkdown}
                  onChange={(e) => onUpdateManualChapter(idx, { contentMarkdown: e.target.value })}
                  rows={4}
                  placeholder="Contenu de la leçon (texte, titres ##, listes, blocs ```html ... ```)…"
                  className="bg-white border-input rounded-xl text-xs"
                />

                <div className="rounded-xl border border-dashed border-input bg-white p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-foreground flex items-center gap-1.5">
                      <ImagePlus className="w-4 h-4 text-[#FF5218]" />
                      Illustration / capture du PDF (optionnel)
                    </span>
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-background hover:bg-[#141413] hover:text-white border border-border text-[11px] font-bold cursor-pointer transition-colors">
                      <Upload className="w-3.5 h-3.5" />
                      Importer une image
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(e) => onManualImageUpload(idx, e.target.files?.[0] ?? null)}
                      />
                    </label>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <Input
                      value={ch.illustrationUrl.startsWith('data:') ? '' : ch.illustrationUrl}
                      onChange={(e) =>
                        onUpdateManualChapter(idx, { illustrationUrl: e.target.value })
                      }
                      placeholder={
                        ch.illustrationUrl.startsWith('data:')
                          ? 'Image locale importée ✓'
                          : 'Ou colle une URL d’image (https://...)'
                      }
                      className="h-9 text-xs rounded-lg border-border"
                    />
                    <Input
                      value={ch.illustrationCaption}
                      onChange={(e) =>
                        onUpdateManualChapter(idx, { illustrationCaption: e.target.value })
                      }
                      placeholder="Légende (ex: Figure 1 — Arborescence DOM)"
                      className="h-9 text-xs rounded-lg border-border"
                    />
                  </div>
                  {ch.illustrationUrl && (
                    <div className="relative inline-block">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={ch.illustrationUrl}
                        alt="Aperçu"
                        className="h-24 w-auto rounded-lg border border-border object-contain bg-background"
                      />
                      <button
                        type="button"
                        onClick={() => onUpdateManualChapter(idx, { illustrationUrl: '' })}
                        className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-[#141413] text-white flex items-center justify-center cursor-pointer"
                        aria-label="Retirer l'image"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-4 text-xs">
                  <label className="inline-flex items-center gap-1.5 font-semibold text-foreground cursor-pointer">
                    <input
                      type="checkbox"
                      checked={ch.hasAtelier}
                      onChange={(e) =>
                        onUpdateManualChapter(idx, { hasAtelier: e.target.checked })
                      }
                      className="accent-[#FF5218]"
                    />
                    Inclure un Atelier Live-Coding
                  </label>
                  <label className="inline-flex items-center gap-1.5 font-semibold text-foreground cursor-pointer">
                    <input
                      type="checkbox"
                      checked={ch.hasAuditIa}
                      onChange={(e) =>
                        onUpdateManualChapter(idx, { hasAuditIa: e.target.checked })
                      }
                      className="accent-[#FF5218]"
                    />
                    Inclure un Audit IA / Exercice
                  </label>
                </div>

                {ch.hasAtelier && (
                  <div className="space-y-2 pl-3 border-l-2 border-[#FF5218]">
                    <Input
                      value={ch.atelierTitle}
                      onChange={(e) => onUpdateManualChapter(idx, { atelierTitle: e.target.value })}
                      placeholder="Titre de l'atelier (ex: Créer la barre de navigation)"
                      className="h-9 bg-white text-xs rounded-lg border-input"
                    />
                    <Textarea
                      value={ch.atelierContent}
                      onChange={(e) =>
                        onUpdateManualChapter(idx, { atelierContent: e.target.value })
                      }
                      rows={2}
                      placeholder="Consigne détaillée de l'atelier pratique…"
                      className="bg-white text-xs rounded-lg border-input"
                    />
                  </div>
                )}

                {ch.hasAuditIa && (
                  <div className="space-y-2 pl-3 border-l-2 border-amber-500">
                    <Textarea
                      value={ch.auditPrompt}
                      onChange={(e) => onUpdateManualChapter(idx, { auditPrompt: e.target.value })}
                      rows={2}
                      placeholder="Énoncé de l'exercice ou de l'Audit IA…"
                      className="bg-white text-xs rounded-lg border-input"
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <Input
                        value={ch.auditHint}
                        onChange={(e) => onUpdateManualChapter(idx, { auditHint: e.target.value })}
                        placeholder="Indice (optionnel)"
                        className="h-9 bg-white text-xs rounded-lg border-input"
                      />
                      <Input
                        value={ch.auditSolution}
                        onChange={(e) =>
                          onUpdateManualChapter(idx, { auditSolution: e.target.value })
                        }
                        placeholder="Corrigé (optionnel)"
                        className="h-9 bg-white text-xs rounded-lg border-input"
                      />
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2">
          <Button
            type="button"
            variant="outline"
            onClick={onCancel}
            disabled={manualSaving}
            className="rounded-xl border-input text-xs font-bold cursor-pointer"
          >
            Annuler
          </Button>
          <Button
            type="button"
            disabled={manualSaving}
            onClick={onSubmit}
            className="rounded-xl bg-[#141413] hover:bg-[#FF5218] text-white text-xs font-bold gap-2 px-5 h-10 cursor-pointer"
          >
            {manualSaving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Enregistrement en BDD…
              </>
            ) : (
              <>
                <Scissors className="w-4 h-4" />
                {destinationMode === 'existing'
                  ? 'Ajouter les chapitres (sans IA)'
                  : 'Créer le cours (sans IA)'}
              </>
            )}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
