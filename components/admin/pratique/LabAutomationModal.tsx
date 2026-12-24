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
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';

interface LabAutomationModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  activeTab: 'ai' | 'json';
  onActiveTabChange: (tab: 'ai' | 'json') => void;
  defaultKind?: LabItemKind;
  courses: Course[];
  existingSlugs: string[];
  onSaveDrafts: (drafts: LabUpsertPayload[]) => Promise<{ savedCount: number; firstSlug?: string; firstKind?: LabItemKind }>;
}

const KIND_OPTIONS: Array<{ value: LabItemKind; label: string; icon: typeof Code2 }> = [
  { value: 'exercise', label: 'Exercice', icon: Code2 },
  { value: 'challenge', label: 'Défi', icon: Flame },
  { value: 'project', label: 'Projet', icon: FolderGit2 },
];

const DIFFICULTY_OPTIONS: LabDifficulty[] = ['Débutant', 'Intermédiaire', 'Avancé'];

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
  const [jsonCertMap, setJsonCertMap] = useState<Record<string, LabCertificationReport | null>>({});
  const [certifyingJson, setCertifyingJson] = useState(false);

  // Saving state
  const [saving, setSaving] = useState(false);

  const selectedCourse = useMemo(
    () => courses.find((c) => c.id === courseId),
    [courses, courseId]
  );

  const existingSlugSet = useMemo(() => new Set(existingSlugs), [existingSlugs]);

  const parsedJson = useMemo(() => {
    if (!jsonText.trim()) return { drafts: [] as LabUpsertPayload[], errors: [] as string[] };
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
      toast.success(`Vérification sandbox terminée : ${okCount}/${parsedJson.drafts.length} certifié(s).`);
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

  const selectedCount =
    activeTab === 'ai' ? selectedIds.size : parsedJson.drafts.length;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl max-h-[90vh] flex flex-col p-0 overflow-hidden bg-white border-[#E8E5DE]">
        <DialogHeader className="px-6 pt-5 pb-3 border-b border-[#E8E5DE]">
          <DialogTitle className="flex items-center gap-2 text-lg font-extrabold text-[#141413]">
            <Sparkles className="w-5 h-5 text-[#FF5218]" />
            Automatiser la création pratique
          </DialogTitle>
          <DialogDescription className="text-xs text-[#6E6B65]">
            Génère des exercices, défis ou projets complets avec l’IA (auto-certifiés Red/Green) ou importe un lot au format JSON. Tous les éléments sont créés en brouillon.
          </DialogDescription>
        </DialogHeader>

        <Tabs
          value={activeTab}
          onValueChange={(v) => onActiveTabChange(v as 'ai' | 'json')}
          className="flex-1 flex flex-col min-h-0"
        >
          <div className="px-6 pt-3">
            <TabsList className="grid w-full grid-cols-2 bg-[#F5F2EC] p-1 rounded-xl h-9">
              <TabsTrigger
                value="ai"
                className="rounded-lg text-xs font-bold data-[state=active]:bg-white data-[state=active]:text-[#141413]"
              >
                <Sparkles className="w-3.5 h-3.5 mr-1.5 text-[#FF5218]" />
                Générer avec l’IA
              </TabsTrigger>
              <TabsTrigger
                value="json"
                className="rounded-lg text-xs font-bold data-[state=active]:bg-white data-[state=active]:text-[#141413]"
              >
                <FileJson className="w-3.5 h-3.5 mr-1.5 text-[#FF5218]" />
                Importer en masse (JSON)
              </TabsTrigger>
            </TabsList>
          </div>

          {/* ── TAB 1: AI GENERATOR ── */}
          <TabsContent
            value="ai"
            className="flex-1 overflow-y-auto px-6 py-4 space-y-4 mt-0"
          >
            {/* Kind selector */}
            <div className="grid grid-cols-3 gap-2">
              {KIND_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = kind === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => handleKindChange(opt.value)}
                    className={`flex items-center justify-center gap-2 h-10 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#141413] text-white border-[#141413]'
                        : 'bg-white text-[#141413] border-[#E8E5DE] hover:border-[#141413]'
                    }`}
                  >
                    <Icon className={`w-3.5 h-3.5 ${active ? 'text-[#FF5218]' : 'text-[#6E6B65]'}`} />
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {/* Parameters row */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label className="text-[11px] font-bold text-[#6E6B65]">Langage</Label>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as CodeLanguage)}
                  className="w-full h-9 rounded-xl border border-[#E8E5DE] bg-white px-3 text-xs font-semibold text-[#141413]"
                >
                  <option value="javascript">JavaScript</option>
                  <option value="typescript">TypeScript</option>
                  {kind !== 'challenge' && <option value="html">HTML / CSS</option>}
                  {kind !== 'challenge' && <option value="css">CSS</option>}
                </select>
              </div>
              <div className="space-y-1">
                <Label className="text-[11px] font-bold text-[#6E6B65]">Difficulté</Label>
                <select
                  value={difficulty}
                  onChange={(e) => setDifficulty(e.target.value as LabDifficulty)}
                  className="w-full h-9 rounded-xl border border-[#E8E5DE] bg-white px-3 text-xs font-semibold text-[#141413]"
                >
                  {DIFFICULTY_OPTIONS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label className="text-[11px] font-bold text-[#6E6B65]">Quantité</Label>
                <select
                  value={count}
                  onChange={(e) => setCount(Number(e.target.value))}
                  className="w-full h-9 rounded-xl border border-[#E8E5DE] bg-white px-3 text-xs font-semibold text-[#141413]"
                >
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {n} élément{n > 1 ? 's' : ''}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Course & Chapter selector */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-[11px] font-bold text-[#6E6B65]">
                  Depuis une formation (optionnel)
                </Label>
                <select
                  value={courseId}
                  onChange={(e) => {
                    setCourseId(e.target.value);
                    setChapterId('__all__');
                  }}
                  className="w-full h-9 rounded-xl border border-[#E8E5DE] bg-white px-3 text-xs font-semibold text-[#141413]"
                >
                  <option value="">— Sujet libre uniquement —</option>
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </select>
              </div>
              {selectedCourse && selectedCourse.chapters.length > 0 && (
                <div className="space-y-1">
                  <Label className="text-[11px] font-bold text-[#6E6B65]">Chapitre ciblé</Label>
                  <select
                    value={chapterId}
                    onChange={(e) => setChapterId(e.target.value)}
                    className="w-full h-9 rounded-xl border border-[#E8E5DE] bg-white px-3 text-xs font-semibold text-[#141413]"
                  >
                    <option value="__all__">Toute la formation</option>
                    {selectedCourse.chapters.map((ch) => (
                      <option key={ch.id} value={ch.id}>
                        {ch.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {/* Prompt */}
            <div className="space-y-1">
              <Label className="text-[11px] font-bold text-[#6E6B65]">
                Consigne / Sujet {courseId ? '(optionnel pour orienter l’IA)' : '(requis)'}
              </Label>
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
                className="rounded-xl border-[#E8E5DE] text-xs resize-none"
              />
            </div>

            <div className="flex items-center justify-end">
              <Button
                type="button"
                disabled={generating}
                onClick={() => void handleGenerate()}
                className="h-9 px-4 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold cursor-pointer"
              >
                {generating ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                    Génération et certification...
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5 mr-1.5" />
                    Générer et certifier ({count})
                  </>
                )}
              </Button>
            </div>

            {/* Generated candidates preview */}
            {candidates.length > 0 && (
              <div className="space-y-2.5 pt-2 border-t border-[#E8E5DE]">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-extrabold text-[#141413]">
                    Brouillons générés ({candidates.length})
                  </p>
                  <span className="text-[11px] text-[#6E6B65]">
                    {selectedIds.size} sélectionné(s)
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
                      className="rounded-xl border border-[#E8E5DE] bg-[#FAF8F5] p-3 space-y-2"
                    >
                      <div className="flex items-start gap-2.5">
                        <Checkbox
                          checked={checked}
                          onCheckedChange={() => toggleSelect(cand.tempId)}
                          className="mt-0.5"
                        />
                        <div className="flex-1 min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-extrabold text-[#141413] truncate">
                              {cand.data.title}
                            </span>
                            <Badge variant="outline" className="text-[10px] h-5 bg-white">
                              {cand.data.difficulty}
                            </Badge>
                            <Badge variant="outline" className="text-[10px] h-5 bg-white">
                              {cand.data.tests.length} test{cand.data.tests.length > 1 ? 's' : ''}
                            </Badge>
                            {cert?.certified ? (
                              <Badge className="text-[10px] h-5 bg-emerald-100 text-emerald-800 border border-emerald-200 hover:bg-emerald-100">
                                <CheckCircle2 className="w-3 h-3 mr-1" />
                                Certifié Red/Green
                              </Badge>
                            ) : cert ? (
                              <Badge className="text-[10px] h-5 bg-amber-100 text-amber-800 border border-amber-200 hover:bg-amber-100">
                                <AlertTriangle className="w-3 h-3 mr-1" />
                                {!cert.redPassed
                                  ? 'Départ passe déjà'
                                  : `Solution ${cert.solutionResult.passedCount}/${cert.solutionResult.totalTests}`}
                              </Badge>
                            ) : null}
                          </div>
                          <p className="text-[11px] text-[#6E6B65] line-clamp-2">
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
                              className="h-7 px-2.5 rounded-lg text-[11px] font-bold bg-white border-amber-300 text-amber-800 hover:bg-amber-50 cursor-pointer"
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
                            className="h-7 w-7 p-0 rounded-lg cursor-pointer"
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
                        <div className="pl-6 pt-2 border-t border-[#E8E5DE] space-y-2 text-[11px]">
                          <div>
                            <p className="font-bold text-[#141413] mb-1">Consignes :</p>
                            <ul className="list-disc pl-4 text-[#6E6B65] space-y-0.5">
                              {cand.data.instructions.map((ins, idx) => (
                                <li key={idx}>{ins}</li>
                              ))}
                            </ul>
                          </div>
                          <div>
                            <p className="font-bold text-[#141413] mb-1">Tests automatisés :</p>
                            <ul className="space-y-1">
                              {cand.data.tests.map((t) => {
                                const solRes = cert?.solutionResult.testResults.find(
                                  (r) => r.id === t.id
                                );
                                return (
                                  <li
                                    key={t.id}
                                    className="flex items-center gap-1.5 text-[#6E6B65]"
                                  >
                                    <span
                                      className={`w-1.5 h-1.5 rounded-full ${
                                        solRes?.passed ? 'bg-emerald-500' : 'bg-amber-500'
                                      }`}
                                    />
                                    <span className="font-semibold text-[#141413]">{t.label}</span>
                                    <code className="text-[10px] bg-white px-1.5 py-0.5 rounded border border-[#E8E5DE]">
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
          </TabsContent>

          {/* ── TAB 2: BULK JSON IMPORT ── */}
          <TabsContent
            value="json"
            className="flex-1 overflow-y-auto px-6 py-4 space-y-4 mt-0"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Label className="text-[11px] font-bold text-[#6E6B65]">Type par défaut :</Label>
                <select
                  value={kind}
                  onChange={(e) => handleKindChange(e.target.value as LabItemKind)}
                  className="h-8 rounded-lg border border-[#E8E5DE] bg-white px-2.5 text-xs font-semibold text-[#141413]"
                >
                  <option value="exercise">Exercice</option>
                  <option value="challenge">Défi</option>
                  <option value="project">Projet</option>
                </select>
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
                  className="h-8 px-2.5 rounded-lg text-[11px] font-bold cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5 mr-1" />
                  Fichier .json
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    const tpl = buildSampleLabJsonTemplate(kind);
                    setJsonText(tpl);
                    setJsonCertMap({});
                  }}
                  className="h-8 px-2.5 rounded-lg text-[11px] font-bold cursor-pointer"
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
                  className="h-8 px-2 rounded-lg text-[11px] font-bold cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5 mr-1" />
                  Copier modèle
                </Button>
              </div>
            </div>

            <Textarea
              value={jsonText}
              onChange={(e) => {
                setJsonText(e.target.value);
                setJsonCertMap({});
              }}
              rows={9}
              placeholder='Colle ici un objet JSON, un tableau [...] ou { "items": [...] } / { "exercises": [...], "challenges": [...], "projects": [...] }'
              className="rounded-xl border-[#E8E5DE] font-mono text-[11px]"
            />

            {parsedJson.errors.length > 0 && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 space-y-1">
                <p className="text-xs font-bold text-rose-800">Erreurs détectées :</p>
                {parsedJson.errors.map((err, i) => (
                  <p key={i} className="text-[11px] text-rose-700">
                    • {err}
                  </p>
                ))}
              </div>
            )}

            {parsedJson.drafts.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-extrabold text-[#141413]">
                    {parsedJson.drafts.length} élément(s) prêt(s) à importer
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={certifyingJson}
                    onClick={() => void handleCertifyJsonDrafts()}
                    className="h-7 px-2.5 rounded-lg text-[11px] font-bold cursor-pointer"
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
                        className="flex items-center justify-between gap-2 rounded-xl border border-[#E8E5DE] bg-[#FAF8F5] px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-bold text-[#141413] truncate">{d.data.title}</p>
                          <p className="text-[10px] text-[#6E6B65]">
                            {d.kind} · {d.data.difficulty} · {d.data.tests.length} test(s) · /{d.data.slug}
                          </p>
                        </div>
                        {cert?.certified ? (
                          <Badge className="text-[10px] bg-emerald-100 text-emerald-800 border-emerald-200 hover:bg-emerald-100">
                            Certifié
                          </Badge>
                        ) : cert ? (
                          <Badge className="text-[10px] bg-amber-100 text-amber-800 border-amber-200 hover:bg-amber-100">
                            Non certifié
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-[10px] bg-white">
                            Brouillon
                          </Badge>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </TabsContent>
        </Tabs>

        <DialogFooter className="px-6 py-3.5 border-t border-[#E8E5DE] bg-[#FAF8F5] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <Button
            type="button"
            variant="ghost"
            onClick={() => onOpenChange(false)}
            className="h-9 rounded-xl text-xs font-bold cursor-pointer"
          >
            Fermer
          </Button>
          <div className="flex flex-wrap items-center gap-2">
            {selectedCount === 1 && (
              <Button
                type="button"
                variant="outline"
                disabled={saving}
                onClick={() => void handleSaveSelected(true)}
                className="h-9 px-3.5 rounded-xl bg-white border-[#141413] text-[#141413] text-xs font-bold cursor-pointer"
              >
                Enregistrer &amp; ouvrir dans le Studio
              </Button>
            )}
            <Button
              type="button"
              disabled={saving || selectedCount === 0}
              onClick={() => void handleSaveSelected(false)}
              className="h-9 px-4 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
            >
              {saving ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                  Enregistrement...
                </>
              ) : (
                `Enregistrer en brouillon (${selectedCount})`
              )}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
