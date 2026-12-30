'use client';

import { useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  FileJson,
  Flame,
  FolderGit2,
  Loader2,
  ShieldCheck,
  Sparkles,
  Upload,
  Wrench,
} from 'lucide-react';
import { toast } from 'sonner';
import type { LabItemKind } from '@/lib/core/lab-health';
import {
  buildSampleLabJsonTemplate,
  parseBulkLabJson,
  type GeneratedLabCandidate,
  type LabCertificationReport,
  type LabUpsertPayload,
} from '@/lib/core/lab-import';
import type { CodeLanguage, LabDifficulty } from '@/lib/core/lab-types';
import type { Course } from '@/lib/core/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

interface LabAutomationModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  activeTab: 'ai' | 'json';
  onActiveTabChange: (tab: 'ai' | 'json') => void;
  defaultKind?: LabItemKind;
  courses: Course[];
  existingSlugs: string[];
  onSaveDrafts: (
    drafts: LabUpsertPayload[]
  ) => Promise<{ savedCount: number; firstSlug?: string; firstKind?: LabItemKind }>;
}

const KIND_OPTIONS: Array<{
  value: LabItemKind;
  label: string;
  hint: string;
  icon: typeof Code2;
}> = [
  { value: 'exercise', label: 'Exercice', hint: 'Notion ciblée · 10–20 min', icon: Code2 },
  { value: 'challenge', label: 'Défi', hint: 'Logique & algo · chrono', icon: Flame },
  { value: 'project', label: 'Projet', hint: 'Mini-app guidée complète', icon: FolderGit2 },
];

const DIFFICULTY_OPTIONS: LabDifficulty[] = ['Débutant', 'Intermédiaire', 'Avancé'];

const PROMPT_PRESETS: Record<LabItemKind, string[]> = {
  exercise: [
    'Filtrer et trier un tableau de produits en FCFA',
    'Valider un formulaire email + mot de passe en JS',
    'Mise en page Flexbox d’une barre de navigation responsive',
  ],
  challenge: [
    'Calculer le total d’un panier avec codes promo et remises',
    'Détecter les doublons et regrouper des commandes par statut',
    'Parser et formater des numéros de téléphone sénégalais',
  ],
  project: [
    'Carte de profil développeur responsive avec badges de compétences',
    'Grille de tarifs 3 offres avec badge populaire en HTML/CSS',
    'Mini tableau de bord de dépenses avec totaux par catégorie',
  ],
};

const SELECT_CLASS =
  'w-full h-10 appearance-none rounded-[10px] border border-border bg-card pl-3 pr-9 text-xs font-semibold text-foreground transition-colors hover:border-input focus:border-foreground focus:outline-none focus:ring-2 focus:ring-foreground/10 cursor-pointer';

export function LabAutomationModal({
  open,
  onOpenChange,
  activeTab,
  onActiveTabChange,
  defaultKind = 'exercise',
  courses,
  existingSlugs,
  onSaveDrafts,
}: LabAutomationModalProps) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [kind, setKind] = useState<LabItemKind>(defaultKind);
  const [language, setLanguage] = useState<CodeLanguage>(
    defaultKind === 'project' ? 'html' : 'javascript'
  );
  const [difficulty, setDifficulty] = useState<LabDifficulty>('Débutant');
  const [count, setCount] = useState<number>(2);
  const [courseId, setCourseId] = useState<string>('');
  const [chapterId, setChapterId] = useState<string>('__all__');
  const [prompt, setPrompt] = useState<string>('');

  // AI generation state
  const [generating, setGenerating] = useState(false);
  const [repairingId, setRepairingId] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<GeneratedLabCandidate[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // JSON import state
  const [jsonText, setJsonText] = useState('');
  const [jsonCertMap, setJsonCertMap] = useState<
    Record<string, LabCertificationReport | null>
  >({});
  const [certifyingJson, setCertifyingJson] = useState(false);

  // Saving state
  const [saving, setSaving] = useState(false);

  const selectedCourse = useMemo(
    () => courses.find((c) => c.id === courseId),
    [courses, courseId]
  );

  const existingSlugSet = useMemo(() => new Set(existingSlugs), [existingSlugs]);

  const parsedJson = useMemo(() => {
    if (!jsonText.trim()) {
      return { drafts: [] as LabUpsertPayload[], errors: [] as string[] };
    }
    return parseBulkLabJson(jsonText, kind, {
      existingSlugs: existingSlugSet,
      forceDraft: true,
      defaultCourseSlug: selectedCourse?.slug,
    });
  }, [jsonText, kind, existingSlugSet, selectedCourse?.slug]);

  const handleKindChange = (nextKind: LabItemKind) => {
    setKind(nextKind);
    if (nextKind === 'challenge' && language !== 'javascript' && language !== 'typescript') {
      setLanguage('javascript');
    } else if (nextKind === 'project' && language === 'javascript') {
      setLanguage('html');
    }
  };

  const handleGenerate = async () => {
    if (!courseId && !prompt.trim()) {
      toast.error('Choisis une formation ou saisis un sujet à générer.');
      return;
    }
    setGenerating(true);
    try {
      const res = await fetch('/api/admin/ai-lab', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'generate',
          kind,
          primaryLanguage: language,
          difficulty,
          count,
          courseId: courseId || undefined,
          chapterId: chapterId !== '__all__' ? chapterId : undefined,
          prompt: prompt.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? 'Génération IA impossible.');
        return;
      }
      const nextCandidates = (data.candidates ?? []) as GeneratedLabCandidate[];
      setCandidates(nextCandidates);
      setSelectedIds(new Set(nextCandidates.map((c) => c.tempId)));
      setExpandedId(nextCandidates[0]?.tempId ?? null);

      const certifiedCount = nextCandidates.filter((c) => c.certification?.certified).length;
      toast.success(
        `${nextCandidates.length} brouillon(s) généré(s) · ${certifiedCount}/${nextCandidates.length} certifié(s) Red/Green.`
      );
    } catch {
      toast.error('Erreur réseau lors de la génération IA.');
    } finally {
      setGenerating(false);
    }
  };

  const handleRepairCandidate = async (candidate: GeneratedLabCandidate) => {
    setRepairingId(candidate.tempId);
    try {
      const res = await fetch('/api/admin/ai-lab', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'repair',
          tempId: candidate.tempId,
          kind: candidate.kind,
          draft: candidate.data,
          certification: candidate.certification,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? 'Réparation IA impossible.');
        return;
      }
      const repaired = data.candidate as GeneratedLabCandidate;
      setCandidates((prev) =>
        prev.map((c) => (c.tempId === candidate.tempId ? repaired : c))
      );
      if (repaired.certification?.certified) {
        toast.success(`« ${repaired.data.title} » réparé et certifié Red/Green !`);
      } else {
        toast.warning('Réparation effectuée, mais la certification reste partielle.');
      }
    } catch {
      toast.error('Erreur réseau lors de la réparation.');
    } finally {
      setRepairingId(null);
    }
  };

  const handleCertifyJsonDrafts = async () => {
    if (parsedJson.drafts.length === 0) return;
    setCertifyingJson(true);
    try {
      const nextMap: Record<string, LabCertificationReport | null> = {};
      await Promise.all(
        parsedJson.drafts.map(async (draft) => {
          if (draft.data.tests.length === 0) {
            nextMap[draft.data.slug] = null;
            return;
          }
          const lang: CodeLanguage =
            draft.kind === 'project' ? 'html' : draft.data.primaryLanguage;
          const res = await fetch('/api/admin/lab-certify', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              language: lang,
              starterFiles: draft.data.starterFiles,
              solutionFiles: draft.data.solutionFiles,
              tests: draft.data.tests,
            }),
          });
          if (res.ok) {
            nextMap[draft.data.slug] = (await res.json()) as LabCertificationReport;
          } else {
            nextMap[draft.data.slug] = null;
          }
        })
      );
      setJsonCertMap(nextMap);
      const okCount = Object.values(nextMap).filter((c) => c?.certified).length;
      toast.success(
        `Vérification sandbox terminée : ${okCount}/${parsedJson.drafts.length} certifié(s).`
      );
    } catch {
      toast.error('Erreur lors de la vérification sandbox.');
    } finally {
      setCertifyingJson(false);
    }
  };

  const handleLoadJsonFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setJsonText(text);
      setJsonCertMap({});
      toast.success(`Fichier « ${file.name} » chargé.`);
    } catch {
      toast.error('Impossible de lire ce fichier.');
    } finally {
      e.target.value = '';
    }
  };

  const handleSaveSelected = async (openFirstInStudio = false) => {
    const draftsToSave: LabUpsertPayload[] =
      activeTab === 'ai'
        ? candidates
            .filter((c) => selectedIds.has(c.tempId))
            .map((c) => ({ kind: c.kind, data: c.data }) as LabUpsertPayload)
        : parsedJson.drafts;

    if (draftsToSave.length === 0) {
      toast.error('Aucun élément sélectionné à enregistrer.');
      return;
    }

    setSaving(true);
    try {
      const result = await onSaveDrafts(draftsToSave);
      if (result.savedCount > 0) {
        toast.success(`${result.savedCount} brouillon(s) enregistré(s) dans le catalogue.`);
        onOpenChange(false);
        if (openFirstInStudio && result.firstSlug && result.firstKind) {
          router.push(`/admin/pratique/${result.firstKind}/${result.firstSlug}`);
        }
      }
    } catch {
      toast.error('Erreur lors de l’enregistrement.');
    } finally {
      setSaving(false);
    }
  };

  const toggleSelect = (tempId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(tempId)) next.delete(tempId);
      else next.add(tempId);
      return next;
    });
  };

  const selectedCount = activeTab === 'ai' ? selectedIds.size : parsedJson.drafts.length;
  const hasChapters = Boolean(selectedCourse && selectedCourse.chapters.length > 0);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[740px] max-h-[90vh] flex flex-col gap-0 p-0 overflow-hidden rounded-2xl bg-card border border-border shadow-2xl">
        {/* Header */}
        <div className="shrink-0 px-6 pt-5 pb-4 pr-12 border-b border-border bg-gradient-to-b from-background/70 to-card">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-[12px] bg-[#FFF1EB] border border-[#FFD8C7] flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5 text-[#FF5218]" />
            </div>
            <div className="space-y-0.5 min-w-0">
              <DialogTitle className="text-[17px] font-extrabold tracking-tight text-foreground">
                Automatiser la création pratique
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground leading-relaxed">
                Génère des exercices, défis ou projets complets pré-certifiés Red/Green ou importe un lot JSON. Tout est créé en brouillon.
              </DialogDescription>
            </div>
          </div>

          {/* Segmented Mode Switcher */}
          <div className="mt-4 grid grid-cols-2 gap-1 p-1 rounded-[12px] bg-muted border border-border">
            <button
              type="button"
              onClick={() => onActiveTabChange('ai')}
              className={`h-9 rounded-[9px] text-xs font-bold inline-flex items-center justify-center gap-2 transition-all cursor-pointer ${
                activeTab === 'ai'
                  ? 'bg-card dark:bg-secondary text-foreground shadow-xs ring-1 ring-black/5 dark:ring-white/10'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Sparkles
                className={`w-3.5 h-3.5 ${
                  activeTab === 'ai' ? 'text-[#FF5218]' : 'text-muted-foreground'
                }`}
              />
              Générer avec l’IA
            </button>
            <button
              type="button"
              onClick={() => onActiveTabChange('json')}
              className={`h-9 rounded-[9px] text-xs font-bold inline-flex items-center justify-center gap-2 transition-all cursor-pointer ${
                activeTab === 'json'
                  ? 'bg-card dark:bg-secondary text-foreground shadow-xs ring-1 ring-black/5 dark:ring-white/10'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <FileJson
                className={`w-3.5 h-3.5 ${
                  activeTab === 'json' ? 'text-[#FF5218]' : 'text-muted-foreground'
                }`}
              />
              Importer en masse (JSON)
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto px-6 py-5 space-y-5">
          {activeTab === 'ai' ? (
            <>
              {/* Kind Cards */}
              <div className="space-y-2">
                <Label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Type de contenu
                </Label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {KIND_OPTIONS.map((opt) => {
                    const Icon = opt.icon;
                    const active = kind === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => handleKindChange(opt.value)}
                        className={`flex items-center gap-3 p-3 rounded-[12px] border text-left transition-all cursor-pointer ${
                          active
                            ? 'bg-primary text-primary-foreground border-primary shadow-sm'
                            : 'bg-card text-foreground border-border hover:border-input hover:bg-muted/60'
                        }`}
                      >
                        <div
                          className={`w-8 h-8 rounded-[9px] flex items-center justify-center shrink-0 ${
                            active ? 'bg-primary-foreground/10 text-[#FF5218]' : 'bg-muted text-muted-foreground'
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-extrabold leading-tight">{opt.label}</p>
                          <p
                            className={`text-[10px] truncate mt-0.5 ${
                              active ? 'text-primary-foreground/70' : 'text-muted-foreground'
                            }`}
                          >
                            {opt.hint}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Parameters */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-[11px] font-bold text-muted-foreground">Langage</Label>
                  <div className="relative">
                    <select
                      value={language}
                      onChange={(e) => setLanguage(e.target.value as CodeLanguage)}
                      className={SELECT_CLASS}
                    >
                      <option value="javascript">JavaScript</option>
                      <option value="typescript">TypeScript</option>
                      {kind !== 'challenge' && <option value="html">HTML / CSS</option>}
                      {kind !== 'challenge' && <option value="css">CSS</option>}
                    </select>
                    <ChevronDown className="w-4 h-4 text-muted-foreground pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-[11px] font-bold text-muted-foreground">Difficulté</Label>
                  <div className="relative">
                    <select
                      value={difficulty}
                      onChange={(e) => setDifficulty(e.target.value as LabDifficulty)}
                      className={SELECT_CLASS}
                    >
                      {DIFFICULTY_OPTIONS.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-4 h-4 text-muted-foreground pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-[11px] font-bold text-muted-foreground">Quantité</Label>
                  <div className="relative">
                    <select
                      value={count}
                      onChange={(e) => setCount(Number(e.target.value))}
                      className={SELECT_CLASS}
                    >
                      {[1, 2, 3, 4, 5].map((n) => (
                        <option key={n} value={n}>
                          {n} élément{n > 1 ? 's' : ''}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-4 h-4 text-muted-foreground pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
                  </div>
                </div>
              </div>

              {/* Course & Chapter */}
              <div
                className={`grid grid-cols-1 gap-3 ${
                  hasChapters ? 'sm:grid-cols-2' : ''
                }`}
              >
                <div className="space-y-1.5">
                  <Label className="text-[11px] font-bold text-muted-foreground">
                    Depuis une formation existante{' '}
                    <span className="font-normal text-muted-foreground/80">(optionnel)</span>
                  </Label>
                  <div className="relative">
                    <select
                      value={courseId}
                      onChange={(e) => {
                        setCourseId(e.target.value);
                        setChapterId('__all__');
                      }}
                      className={SELECT_CLASS}
                    >
                      <option value="">Sujet libre uniquement</option>
                      {courses.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.title}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-4 h-4 text-muted-foreground pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
                  </div>
                </div>

                {hasChapters && selectedCourse && (
                  <div className="space-y-1.5">
                    <Label className="text-[11px] font-bold text-muted-foreground">
                      Chapitre ciblé
                    </Label>
                    <div className="relative">
                      <select
                        value={chapterId}
                        onChange={(e) => setChapterId(e.target.value)}
                        className={SELECT_CLASS}
                      >
                        <option value="__all__">Toute la formation</option>
                        {selectedCourse.chapters.map((ch) => (
                          <option key={ch.id} value={ch.id}>
                            {ch.title}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="w-4 h-4 text-muted-foreground pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
                    </div>
                  </div>
                )}
              </div>

              {/* Prompt + Quick Chips */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label className="text-[11px] font-bold text-muted-foreground">
                    Consigne / Sujet{' '}
                    <span className="font-normal text-muted-foreground/80">
                      {courseId ? '(optionnel pour orienter l’IA)' : '(requis)'}
                    </span>
                  </Label>
                </div>
                <Textarea
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  rows={3}
                  placeholder={
                    kind === 'challenge'
                      ? 'Ex : Défis progressifs sur filter/map/reduce appliqués à un panier e-commerce en FCFA...'
                      : kind === 'project'
                        ? 'Ex : Construire une grille de tarifs responsive avec badge populaire et boutons CTA...'
                        : 'Ex : Manipuler les tableaux d’objets et valider un formulaire d’inscription...'
                  }
                  className="rounded-[10px] border-border bg-card text-xs leading-relaxed resize-none focus-visible:border-foreground focus-visible:ring-foreground/10"
                />
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-semibold text-muted-foreground mr-0.5">
                    Idées :
                  </span>
                  {PROMPT_PRESETS[kind].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setPrompt(preset)}
                      className="text-[10px] font-semibold text-muted-foreground bg-muted hover:bg-secondary hover:text-foreground px-2.5 py-1 rounded-[8px] transition-colors cursor-pointer"
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              {/* Generate Action Bar */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-[12px] border border-border bg-background px-4 py-3">
                <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    Chaque brouillon est testé automatiquement dans le sandbox{' '}
                    <strong className="text-foreground">Red/Green</strong>.
                  </span>
                </div>
                <Button
                  type="button"
                  disabled={generating}
                  onClick={() => void handleGenerate()}
                  className="h-9 px-4 rounded-[10px] bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold shrink-0 cursor-pointer"
                >
                  {generating ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                      Génération en cours…
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5 mr-1.5" />
                      Générer et certifier ({count})
                    </>
                  )}
                </Button>
              </div>

              {/* Generated Candidates List */}
              {candidates.length > 0 && (
                <div className="space-y-2.5 pt-1">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-extrabold text-foreground">
                      Brouillons générés ({candidates.length})
                    </p>
                    <span className="text-[11px] font-semibold text-muted-foreground">
                      {selectedIds.size} sélectionné{selectedIds.size > 1 ? 's' : ''}
                    </span>
                  </div>

                  {candidates.map((cand) => {
                    const cert = cand.certification;
                    const isExpanded = expandedId === cand.tempId;
                    const isRepairing = repairingId === cand.tempId;
                    const checked = selectedIds.has(cand.tempId);

                    return (
                      <div
                        key={cand.tempId}
                        className={`rounded-[12px] border p-3.5 space-y-2 transition-colors ${
                          checked
                            ? 'border-input bg-background'
                            : 'border-border bg-card opacity-75'
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <Checkbox
                            checked={checked}
                            onCheckedChange={() => toggleSelect(cand.tempId)}
                            className="mt-0.5"
                          />
                          <div className="flex-1 min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-xs font-extrabold text-foreground">
                                {cand.data.title}
                              </span>
                              <Badge
                                variant="outline"
                                className="text-[10px] h-5 rounded-[6px] bg-card"
                              >
                                {cand.data.difficulty}
                              </Badge>
                              <Badge
                                variant="outline"
                                className="text-[10px] h-5 rounded-[6px] bg-card"
                              >
                                {cand.data.tests.length} test
                                {cand.data.tests.length > 1 ? 's' : ''}
                              </Badge>
                              {cert?.certified ? (
                                <Badge className="text-[10px] h-5 rounded-[6px] bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-50 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30 dark:hover:bg-emerald-500/15">
                                  <CheckCircle2 className="w-3 h-3 mr-1" />
                                  Certifié Red/Green
                                </Badge>
                              ) : cert ? (
                                <Badge className="text-[10px] h-5 rounded-[6px] bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-50 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30 dark:hover:bg-amber-500/15">
                                  <AlertTriangle className="w-3 h-3 mr-1" />
                                  {!cert.redPassed
                                    ? 'Départ passe déjà'
                                    : `Solution ${cert.solutionResult.passedCount}/${cert.solutionResult.totalTests}`}
                                </Badge>
                              ) : null}
                            </div>
                            <p className="text-[11px] text-muted-foreground line-clamp-2 leading-relaxed">
                              {cand.data.description}
                            </p>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            {cert && !cert.certified && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={isRepairing}
                                onClick={() => void handleRepairCandidate(cand)}
                                className="h-7 px-2.5 rounded-[8px] text-[11px] font-bold bg-card border-amber-300 text-amber-800 hover:bg-amber-50 dark:border-amber-500/40 dark:text-amber-300 dark:hover:bg-amber-500/15 cursor-pointer"
                              >
                                {isRepairing ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <>
                                    <Wrench className="w-3 h-3 mr-1" />
                                    Réparer
                                  </>
                                )}
                              </Button>
                            )}
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => setExpandedId(isExpanded ? null : cand.tempId)}
                              className="h-7 w-7 p-0 rounded-[8px] cursor-pointer"
                            >
                              {isExpanded ? (
                                <ChevronUp className="w-4 h-4" />
                              ) : (
                                <ChevronDown className="w-4 h-4" />
                              )}
                            </Button>
                          </div>
                        </div>

                        {isExpanded && (
                          <div className="pl-7 pt-2.5 border-t border-border space-y-2.5 text-[11px]">
                            <div>
                              <p className="font-bold text-foreground mb-1">Consignes :</p>
                              <ul className="list-disc pl-4 text-muted-foreground space-y-0.5">
                                {cand.data.instructions.map((ins, idx) => (
                                  <li key={idx}>{ins}</li>
                                ))}
                              </ul>
                            </div>
                            <div>
                              <p className="font-bold text-foreground mb-1">
                                Tests automatisés :
                              </p>
                              <ul className="space-y-1">
                                {cand.data.tests.map((t) => {
                                  const solRes = cert?.solutionResult.testResults.find(
                                    (r) => r.id === t.id
                                  );
                                  return (
                                    <li
                                      key={t.id}
                                      className="flex items-center gap-1.5 text-muted-foreground"
                                    >
                                      <span
                                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                          solRes?.passed ? 'bg-emerald-500' : 'bg-amber-500'
                                        }`}
                                      />
                                      <span className="font-semibold text-foreground">
                                        {t.label}
                                      </span>
                                      <code className="text-[10px] bg-card px-1.5 py-0.5 rounded border border-border">
                                        {t.kind}
                                      </code>
                                    </li>
                                  );
                                })}
                              </ul>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            /* ── TAB 2: BULK JSON IMPORT ── */
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-border bg-background px-3.5 py-2.5">
                <div className="flex items-center gap-2">
                  <Label className="text-[11px] font-bold text-muted-foreground whitespace-nowrap">
                    Type par défaut
                  </Label>
                  <div className="relative">
                    <select
                      value={kind}
                      onChange={(e) => handleKindChange(e.target.value as LabItemKind)}
                      className="h-8 appearance-none rounded-[8px] border border-border bg-card pl-2.5 pr-7 text-xs font-semibold text-foreground cursor-pointer"
                    >
                      <option value="exercise">Exercice</option>
                      <option value="challenge">Défi</option>
                      <option value="project">Projet</option>
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-muted-foreground pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".json,application/json"
                    onChange={(e) => void handleLoadJsonFile(e)}
                    className="hidden"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => fileInputRef.current?.click()}
                    className="h-8 px-2.5 rounded-[8px] bg-card text-[11px] font-bold cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5 mr-1" />
                    Fichier .json
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setJsonText(buildSampleLabJsonTemplate(kind));
                      setJsonCertMap({});
                    }}
                    className="h-8 px-2.5 rounded-[8px] bg-card text-[11px] font-bold cursor-pointer"
                  >
                    Insérer modèle
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={async () => {
                      await navigator.clipboard.writeText(buildSampleLabJsonTemplate(kind));
                      toast.success('Modèle JSON copié dans le presse-papiers.');
                    }}
                    className="h-8 px-2 rounded-[8px] text-[11px] font-bold cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5 mr-1" />
                    Copier
                  </Button>
                </div>
              </div>

              <Textarea
                value={jsonText}
                onChange={(e) => {
                  setJsonText(e.target.value);
                  setJsonCertMap({});
                }}
                rows={10}
                placeholder='Colle ici un objet JSON, un tableau [...] ou { "items": [...] } / { "exercises": [...], "challenges": [...], "projects": [...] }'
                className="rounded-[10px] border-border bg-muted/50 font-mono text-[11px] leading-relaxed focus-visible:border-foreground focus-visible:ring-foreground/10"
              />

              {parsedJson.errors.length > 0 && (
                <div className="rounded-[10px] border border-rose-200 bg-rose-50 dark:border-rose-500/30 dark:bg-rose-500/15 p-3 space-y-1">
                  <p className="text-xs font-bold text-rose-800 dark:text-rose-300">Erreurs détectées :</p>
                  {parsedJson.errors.map((err, i) => (
                    <p key={i} className="text-[11px] text-rose-700 dark:text-rose-200">
                      • {err}
                    </p>
                  ))}
                </div>
              )}

              {parsedJson.drafts.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-extrabold text-foreground">
                      {parsedJson.drafts.length} élément(s) prêt(s) à importer
                    </p>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={certifyingJson}
                      onClick={() => void handleCertifyJsonDrafts()}
                      className="h-8 px-3 rounded-[8px] bg-card text-[11px] font-bold cursor-pointer"
                    >
                      {certifyingJson ? (
                        <Loader2 className="w-3 h-3 mr-1 animate-spin" />
                      ) : (
                        <ShieldCheck className="w-3.5 h-3.5 mr-1 text-emerald-600" />
                      )}
                      Certifier dans le sandbox
                    </Button>
                  </div>

                  <div className="space-y-1.5 max-h-48 overflow-y-auto">
                    {parsedJson.drafts.map((d) => {
                      const cert = jsonCertMap[d.data.slug];
                      return (
                        <div
                          key={d.data.slug}
                          className="flex items-center justify-between gap-2 rounded-[10px] border border-border bg-background px-3 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-bold text-foreground truncate">{d.data.title}</p>
                            <p className="text-[10px] text-muted-foreground">
                              {d.kind} · {d.data.difficulty} · {d.data.tests.length} test(s) · /
                              {d.data.slug}
                            </p>
                          </div>
                          {cert?.certified ? (
                            <Badge className="text-[10px] rounded-[6px] bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-50 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30 dark:hover:bg-emerald-500/15">
                              Certifié
                            </Badge>
                          ) : cert ? (
                            <Badge className="text-[10px] rounded-[6px] bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-50 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30 dark:hover:bg-amber-500/15">
                              Non certifié
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-[10px] rounded-[6px] bg-card">
                              Brouillon
                            </Badge>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Sticky Solid Footer (no negative margins) */}
        <div className="shrink-0 px-6 py-3.5 border-t border-border bg-background flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <Button
            type="button"
            variant="ghost"
            onClick={() => onOpenChange(false)}
            className="h-9 px-3 rounded-[10px] text-xs font-bold text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer"
          >
            Fermer
          </Button>
          <div className="flex flex-wrap items-center justify-end gap-2">
            {selectedCount === 1 && (
              <Button
                type="button"
                variant="outline"
                disabled={saving}
                onClick={() => void handleSaveSelected(true)}
                className="h-9 px-3.5 rounded-[10px] bg-card border-foreground text-foreground hover:bg-muted text-xs font-bold cursor-pointer"
              >
                Enregistrer &amp; ouvrir dans le Studio
              </Button>
            )}
            <Button
              type="button"
              disabled={saving || selectedCount === 0}
              onClick={() => void handleSaveSelected(false)}
              className="h-9 px-4 rounded-[10px] bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-bold disabled:bg-muted disabled:text-muted-foreground disabled:opacity-70 disabled:cursor-not-allowed cursor-pointer"
            >
              {saving ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                  Enregistrement…
                </>
              ) : (
                `Enregistrer en brouillon (${selectedCount})`
              )}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
