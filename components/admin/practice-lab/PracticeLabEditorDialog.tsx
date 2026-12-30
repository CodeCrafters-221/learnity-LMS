'use client';

import {
  CheckCircle2,
  Loader2,
  Play,
  Plus,
  Trash2,
  XCircle,
} from 'lucide-react';
import type {
  AutomatedTestCase,
  AutomatedTestKind,
  CodeLanguage,
  CodingExercise,
  ExecutionResult,
  GuidedProject,
  LabDifficulty,
} from '@/lib/core/lab-types';
import type { Course } from '@/lib/core/types';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import type {
  CodeTabKey,
  LabFormState,
  LabKind,
} from '../practice-lab-helpers';

interface PracticeLabEditorDialogProps {
  editorOpen: boolean;
  setEditorOpen: (open: boolean) => void;
  editorKind: LabKind;
  editorTab: 'infos' | 'code' | 'tests';
  setEditorTab: (tab: 'infos' | 'code' | 'tests') => void;
  form: LabFormState;
  setForm: React.Dispatch<React.SetStateAction<LabFormState>>;
  allCourses: Course[];
  codeTarget: 'starter' | 'solution';
  setCodeTarget: (target: 'starter' | 'solution') => void;
  codeLangTab: CodeTabKey;
  setCodeLangTab: (tab: CodeTabKey) => void;
  saving: boolean;
  verifying: boolean;
  verifyResult: ExecutionResult | null;
  onTitleChange: (title: string) => void;
  onUpdateCodeContent: (value: string) => void;
  onAddTest: () => void;
  onUpdateTest: (idx: number, patch: Partial<AutomatedTestCase>) => void;
  onRemoveTest: (idx: number) => void;
  onVerifySolution: () => void;
  onSave: (e: React.FormEvent) => void;

  deleteTarget: { kind: LabKind; slug: string; title: string } | null;
  setDeleteTarget: (target: { kind: LabKind; slug: string; title: string } | null) => void;
  deleting: boolean;
  onConfirmDelete: () => void;
}

export function PracticeLabEditorDialog({
  editorOpen,
  setEditorOpen,
  editorKind,
  editorTab,
  setEditorTab,
  form,
  setForm,
  allCourses,
  codeTarget,
  setCodeTarget,
  codeLangTab,
  setCodeLangTab,
  saving,
  verifying,
  verifyResult,
  onTitleChange,
  onUpdateCodeContent,
  onAddTest,
  onUpdateTest,
  onRemoveTest,
  onVerifySolution,
  onSave,
  deleteTarget,
  setDeleteTarget,
  deleting,
  onConfirmDelete,
}: PracticeLabEditorDialogProps) {
  return (
    <>
      <Dialog open={editorOpen} onOpenChange={setEditorOpen}>
        <DialogContent className="sm:max-w-4xl max-h-[90vh] overflow-y-auto rounded-2xl">
          <form onSubmit={onSave} className="space-y-4">
            <DialogHeader>
              <DialogTitle className="text-lg font-extrabold text-foreground">
                {form.originalSlug ? 'Modifier' : 'Créer'}{' '}
                {editorKind === 'exercise'
                  ? 'un exercice guidé'
                  : editorKind === 'challenge'
                    ? 'un défi de code'
                    : 'un projet guidé'}
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                Configure les métadonnées, les fichiers starter/solution et les tests automatisés exécutés dans le sandbox.
              </DialogDescription>
            </DialogHeader>

            <Tabs
              value={editorTab}
              onValueChange={(v) => {
                if (v === 'infos' || v === 'code' || v === 'tests') setEditorTab(v);
              }}
            >
              <TabsList className="grid grid-cols-3 w-full h-10 bg-muted p-1 rounded-xl">
                <TabsTrigger value="infos" className="text-xs font-bold rounded-lg cursor-pointer">
                  1. Infos &amp; Pédagogie
                </TabsTrigger>
                <TabsTrigger value="code" className="text-xs font-bold rounded-lg cursor-pointer">
                  2. Starter &amp; Solution
                </TabsTrigger>
                <TabsTrigger value="tests" className="text-xs font-bold rounded-lg cursor-pointer">
                  3. Tests ({form.tests.length})
                </TabsTrigger>
              </TabsList>

              <TabsContent value="infos" className="space-y-4 pt-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold">Titre *</Label>
                    <Input
                      required
                      value={form.title}
                      onChange={(e) => onTitleChange(e.target.value)}
                      placeholder="Ex: Calculateur de remise en FCFA"
                      className="h-9 rounded-xl text-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold">Slug (URL) *</Label>
                    <Input
                      required
                      value={form.slug}
                      onChange={(e) => setForm((p) => ({ ...p, slug: e.target.value }))}
                      placeholder="calculateur-remise-fcfa"
                      className="h-9 rounded-xl text-xs font-mono"
                    />
                  </div>
                </div>

                {editorKind === 'project' && (
                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold">Accroche courte (Tagline)</Label>
                    <Input
                      value={form.tagline}
                      onChange={(e) => setForm((p) => ({ ...p, tagline: e.target.value }))}
                      placeholder="Ex: Construis une application complète publiable sur ton portfolio."
                      className="h-9 rounded-xl text-xs"
                    />
                  </div>
                )}

                <div className="space-y-1.5">
                  <Label className="text-xs font-bold">Description</Label>
                  <Textarea
                    rows={2}
                    value={form.description}
                    onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                    placeholder="Décris le contexte et ce que l’étudiant va réaliser..."
                    className="rounded-xl text-xs"
                  />
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {editorKind === 'exercise' && (
                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold">Catégorie</Label>
                      <select
                        value={form.category}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            category: e.target.value as CodingExercise['category'],
                          }))
                        }
                        className="w-full h-9 px-2.5 rounded-xl border border-border bg-white text-xs font-semibold"
                      >
                        <option value="HTML/CSS">HTML/CSS</option>
                        <option value="JavaScript">JavaScript</option>
                        <option value="TypeScript">TypeScript</option>
                        <option value="DOM">DOM</option>
                        <option value="React">React</option>
                        <option value="Next.js">Next.js</option>
                      </select>
                    </div>
                  )}

                  {editorKind !== 'project' && (
                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold">Langage principal</Label>
                      <select
                        value={form.primaryLanguage}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            primaryLanguage: e.target.value as CodeLanguage,
                          }))
                        }
                        className="w-full h-9 px-2.5 rounded-xl border border-border bg-white text-xs font-semibold"
                      >
                        {editorKind === 'exercise' && <option value="html">HTML5</option>}
                        {editorKind === 'exercise' && <option value="css">CSS3</option>}
                        <option value="javascript">JavaScript</option>
                        <option value="typescript">TypeScript</option>
                      </select>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold">Difficulté</Label>
                    <select
                      value={form.difficulty}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          difficulty: e.target.value as LabDifficulty,
                        }))
                      }
                      className="w-full h-9 px-2.5 rounded-xl border border-border bg-white text-xs font-semibold"
                    >
                      <option value="Débutant">Débutant</option>
                      <option value="Intermédiaire">Intermédiaire</option>
                      <option value="Avancé">Avancé</option>
                    </select>
                  </div>

                  {editorKind === 'project' ? (
                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold">Durée estimée</Label>
                      <Input
                        value={form.estimatedHours}
                        onChange={(e) => setForm((p) => ({ ...p, estimatedHours: e.target.value }))}
                        placeholder="2h 30"
                        className="h-9 rounded-xl text-xs"
                      />
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold">Durée (min)</Label>
                      <Input
                        type="number"
                        min={5}
                        max={240}
                        value={form.durationMinutes}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, durationMinutes: Number(e.target.value) || 15 }))
                        }
                        className="h-9 rounded-xl text-xs"
                      />
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold">Récompense XP</Label>
                    <Input
                      type="number"
                      min={10}
                      max={1000}
                      value={form.xpReward}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, xpReward: Number(e.target.value) || 40 }))
                      }
                      className="h-9 rounded-xl text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-end">
                  {editorKind !== 'challenge' ? (
                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold">Cours associé (lien bidirectionnel)</Label>
                      <select
                        value={form.courseSlug}
                        onChange={(e) => setForm((p) => ({ ...p, courseSlug: e.target.value }))}
                        className="w-full h-9 px-2.5 rounded-xl border border-border bg-white text-xs font-semibold"
                      >
                        <option value="">— Aucun cours associé —</option>
                        {allCourses.map((c) => (
                          <option key={c.slug} value={c.slug}>
                            {c.title} ({c.technology})
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold">Tags (séparés par des virgules)</Label>
                      <Input
                        value={form.tagsText}
                        onChange={(e) => setForm((p) => ({ ...p, tagsText: e.target.value }))}
                        placeholder="Algorithme, Tableaux, Regex"
                        className="h-9 rounded-xl text-xs"
                      />
                    </div>
                  )}

                  <div className="flex items-center justify-between px-3.5 h-9 rounded-xl border border-border bg-background">
                    <span className="text-xs font-bold text-foreground">
                      Publier sur la plateforme
                    </span>
                    <Switch
                      checked={form.isPublished}
                      onCheckedChange={(checked) =>
                        setForm((p) => ({ ...p, isPublished: checked }))
                      }
                    />
                  </div>
                </div>

                {editorKind === 'project' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold">Compétences (séparées par des virgules)</Label>
                      <Input
                        value={form.skillsText}
                        onChange={(e) => setForm((p) => ({ ...p, skillsText: e.target.value }))}
                        placeholder="HTML5, CSS Grid, JavaScript, DOM"
                        className="h-9 rounded-xl text-xs"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold">Style de bannière</Label>
                      <select
                        value={form.accentVariant}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            accentVariant: e.target.value as GuidedProject['accentVariant'],
                          }))
                        }
                        className="w-full h-9 px-2.5 rounded-xl border border-border bg-white text-xs font-semibold"
                      >
                        <option value="dark">Sombre (#141413)</option>
                        <option value="orange">Orange Learnity</option>
                        <option value="yellow">Jaune</option>
                        <option value="cream">Crème</option>
                        <option value="peach">Pêche</option>
                      </select>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold">Objectifs (1 par ligne)</Label>
                    <Textarea
                      rows={4}
                      value={form.objectivesText}
                      onChange={(e) => setForm((p) => ({ ...p, objectivesText: e.target.value }))}
                      placeholder="Manipuler filter() et map()&#10;Gérer les cas limites"
                      className="rounded-xl text-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold">Consignes (1 par ligne)</Label>
                    <Textarea
                      rows={4}
                      value={form.instructionsText}
                      onChange={(e) => setForm((p) => ({ ...p, instructionsText: e.target.value }))}
                      placeholder="1. Complète la fonction...&#10;2. Retourne le résultat..."
                      className="rounded-xl text-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold">Critères de validation (1 par ligne)</Label>
                    <Textarea
                      rows={4}
                      value={form.validationCriteriaText}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, validationCriteriaText: e.target.value }))
                      }
                      placeholder="Retourne 0 pour une liste vide&#10;Pas de mutation du tableau"
                      className="rounded-xl text-xs"
                    />
                  </div>
                </div>
              </TabsContent>

              <TabsContent value="code" className="space-y-3.5 pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex rounded-xl bg-muted p-1 gap-1">
                    <button
                      type="button"
                      onClick={() => setCodeTarget('starter')}
                      className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                        codeTarget === 'starter'
                          ? 'bg-[#141413] text-white'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      Code de départ (Starter)
                    </button>
                    <button
                      type="button"
                      onClick={() => setCodeTarget('solution')}
                      className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                        codeTarget === 'solution'
                          ? 'bg-[#FF5218] text-white'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      Solution complète
                    </button>
                  </div>

                  <div className="inline-flex rounded-xl bg-[#141413] p-1 gap-1">
                    {(
                      [
                        { key: 'html', label: 'index.html' },
                        { key: 'css', label: 'style.css' },
                        { key: 'js', label: 'script.js' },
                        { key: 'ts', label: 'main.ts' },
                      ] as { key: CodeTabKey; label: string }[]
                    ).map((f) => (
                      <button
                        key={f.key}
                        type="button"
                        onClick={() => setCodeLangTab(f.key)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold cursor-pointer ${
                          codeLangTab === f.key
                            ? 'bg-[#2E2D29] text-white'
                            : 'text-[#8C877E] hover:text-white'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                <Textarea
                  rows={12}
                  value={
                    codeTarget === 'starter'
                      ? form.starterFiles[codeLangTab]
                      : form.solutionFiles[codeLangTab]
                  }
                  onChange={(e) => onUpdateCodeContent(e.target.value)}
                  placeholder={`Contenu de ${codeTarget === 'starter' ? 'départ' : 'solution'} pour ${codeLangTab.toUpperCase()}...`}
                  className="rounded-xl font-mono text-xs bg-[#141413] text-[#FAF8F5] border-[#2B2925] p-3.5"
                />

                <div className="space-y-1.5">
                  <Label className="text-xs font-bold">Explication pédagogique de la solution</Label>
                  <Textarea
                    rows={3}
                    value={form.solutionExplanation}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, solutionExplanation: e.target.value }))
                    }
                    placeholder="Explique pourquoi cette approche est propre et quelles notions sont mobilisées..."
                    className="rounded-xl text-xs"
                  />
                </div>
              </TabsContent>

              <TabsContent value="tests" className="space-y-4 pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-muted-foreground">
                    Chaque test est exécuté automatiquement quand l’étudiant clique sur « Valider ».
                  </p>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={verifying}
                      onClick={onVerifySolution}
                      className="h-8 px-3 rounded-lg text-xs font-bold border-[#141413] cursor-pointer"
                    >
                      {verifying ? (
                        <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                      ) : (
                        <Play className="w-3.5 h-3.5 mr-1.5 text-[#FF5218]" />
                      )}
                      Vérifier la solution
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      onClick={onAddTest}
                      className="h-8 px-3 rounded-lg bg-[#141413] text-white text-xs font-bold cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5 mr-1" />
                      Ajouter un test
                    </Button>
                  </div>
                </div>

                {verifyResult && (
                  <div
                    className={`rounded-xl border p-3 space-y-1.5 text-xs ${
                      verifyResult.allPassed
                        ? 'bg-success-subtle border-success-border text-success-foreground'
                        : 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
                    }`}
                  >
                    <p className="font-bold">
                      Résultat sandbox : {verifyResult.passedCount}/{verifyResult.totalTests} tests réussis ({verifyResult.durationMs} ms)
                    </p>
                    {verifyResult.errorMessage && (
                      <p className="font-mono text-[11px]">{verifyResult.errorMessage}</p>
                    )}
                    <div className="space-y-1">
                      {verifyResult.testResults.map((tr) => (
                        <div key={tr.id} className="flex items-center gap-1.5 text-[11px]">
                          {tr.passed ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          ) : (
                            <XCircle className="w-3.5 h-3.5 text-red-600 shrink-0" />
                          )}
                          <span className="font-semibold">{tr.label}</span>
                          {!tr.passed && tr.message && (
                            <span className="opacity-80">— {tr.message}</span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-3">
                  {form.tests.map((t, idx) => (
                    <div
                      key={t.id + idx}
                      className="rounded-xl border border-border bg-background p-3.5 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-mono font-bold text-muted-foreground">
                          Test #{idx + 1}
                        </span>
                        <button
                          type="button"
                          onClick={() => onRemoveTest(idx)}
                          className="text-xs text-red-600 hover:underline inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          Retirer
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <div className="sm:col-span-2 space-y-1">
                          <Label className="text-[11px] font-bold">Intitulé affiché à l’étudiant</Label>
                          <Input
                            value={t.label}
                            onChange={(e) => onUpdateTest(idx, { label: e.target.value })}
                            placeholder="Ex: calculerTotal([{prix: 1000, qte: 2}]) retourne 2000"
                            className="h-8 rounded-lg bg-white text-xs"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-[11px] font-bold">Type de test</Label>
                          <select
                            value={t.kind}
                            onChange={(e) =>
                              onUpdateTest(idx, { kind: e.target.value as AutomatedTestKind })
                            }
                            className="w-full h-8 px-2 rounded-lg border border-border bg-white text-xs font-semibold"
                          >
                            <option value="js_eval">Expression JS (js_eval)</option>
                            <option value="html_contains">HTML contient</option>
                            <option value="css_contains">CSS contient</option>
                            <option value="console_includes">Console contient</option>
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {t.kind === 'js_eval' ? (
                          <div className="space-y-1">
                            <Label className="text-[11px] font-bold">Assertion JS (doit retourner true)</Label>
                            <Input
                              value={t.assertionCode ?? ''}
                              onChange={(e) => onUpdateTest(idx, { assertionCode: e.target.value })}
                              placeholder="typeof maFonction === 'function' && maFonction(2) === 4"
                              className="h-8 rounded-lg bg-white text-xs font-mono"
                            />
                          </div>
                        ) : (
                          <div className="space-y-1">
                            <Label className="text-[11px] font-bold">Motif attendu</Label>
                            <Input
                              value={t.expectedPattern ?? ''}
                              onChange={(e) => onUpdateTest(idx, { expectedPattern: e.target.value })}
                              placeholder="Ex: display: grid ou <header"
                              className="h-8 rounded-lg bg-white text-xs font-mono"
                            />
                          </div>
                        )}
                        <div className="space-y-1">
                          <Label className="text-[11px] font-bold">Indice en cas d’échec (optionnel)</Label>
                          <Input
                            value={t.hint ?? ''}
                            onChange={(e) => onUpdateTest(idx, { hint: e.target.value })}
                            placeholder="Vérifie le nom exact de la fonction..."
                            className="h-8 rounded-lg bg-white text-xs"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                  {form.tests.length === 0 && (
                    <p className="text-xs text-muted-foreground text-center py-6">
                      Aucun test configuré. Clique sur « Ajouter un test » pour activer la validation automatique.
                    </p>
                  )}
                </div>
              </TabsContent>
            </Tabs>

            <DialogFooter className="pt-2 border-t border-border">
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditorOpen(false)}
                className="h-9 rounded-xl text-xs font-bold cursor-pointer"
              >
                Annuler
              </Button>
              <Button
                type="submit"
                disabled={saving}
                className="h-9 px-5 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold cursor-pointer"
              >
                {saving && <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />}
                {form.originalSlug ? 'Enregistrer les modifications' : 'Créer et publier'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(deleteTarget)} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogContent className="sm:max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-extrabold text-foreground">
              Confirmer la suppression
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Veux-tu vraiment supprimer « {deleteTarget?.title} » ? Cette action est irréversible.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeleteTarget(null)}
              className="h-9 rounded-xl text-xs font-bold cursor-pointer"
            >
              Annuler
            </Button>
            <Button
              type="button"
              disabled={deleting}
              onClick={onConfirmDelete}
              className="h-9 px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer"
            >
              {deleting && <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />}
              Supprimer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
