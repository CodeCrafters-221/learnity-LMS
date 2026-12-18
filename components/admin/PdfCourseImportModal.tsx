'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  BookOpen,
  CheckCircle2,
  FileText,
  FileUp,
  Layers,
  Loader2,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAppState } from '@/components/providers/AppProvider';
import type { PdfCoursePlan } from '@/lib/core/lesson-blocks';
import type { CourseKind, CourseLevel, UeDirectoryItem } from '@/lib/core/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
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

interface UploadedResourceMeta {
  storedFileName: string;
  fileUrl: string;
  fileName: string;
  sizeLabel: string;
  sizeBytes: number;
}

interface PdfCourseImportModalProps {
  kind: CourseKind;
  ueOptions?: UeDirectoryItem[];
  defaultTargetCourseId?: string;
  triggerLabel?: string;
  triggerClassName?: string;
}

export function PdfCourseImportModal({
  kind,
  ueOptions = [],
  defaultTargetCourseId,
  triggerLabel = 'Importer un PDF',
  triggerClassName,
}: PdfCourseImportModalProps) {
  const router = useRouter();
  const { state, setStateDirect } = useAppState();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const existingCourses =
    kind === 'reinforcement'
      ? (state?.renforcementCourses ?? [])
      : (state?.courses ?? []);

  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<'upload' | 'review' | 'importing'>('upload');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [plan, setPlan] = useState<PdfCoursePlan | null>(null);
  const [uploadedResource, setUploadedResource] = useState<UploadedResourceMeta | null>(null);
  const [destinationMode, setDestinationMode] = useState<'new' | 'existing'>(
    defaultTargetCourseId ? 'existing' : 'new'
  );
  const [targetCourseId, setTargetCourseId] = useState<string>(
    defaultTargetCourseId ?? existingCourses[0]?.id ?? ''
  );
  const [splitMode, setSplitMode] = useState<'two_lessons' | 'one_lesson'>('two_lessons');
  const [priceFcfa, setPriceFcfa] = useState<number>(kind === 'reinforcement' ? 0 : 15000);
  const [ueCode, setUeCode] = useState<string>(ueOptions[0]?.code ?? 'INF351');
  const [semester, setSemester] = useState<string>(ueOptions[0]?.semester ?? 'S5');

  const categories = state?.categories ?? [];
  const selectedTargetCourse = existingCourses.find((c) => c.id === targetCourseId) ?? existingCourses[0];

  const resetModal = () => {
    setStep('upload');
    setSelectedFile(null);
    setDragging(false);
    setAnalyzing(false);
    setErrorMsg(null);
    setPlan(null);
    setUploadedResource(null);
    setDestinationMode(defaultTargetCourseId ? 'existing' : 'new');
    setTargetCourseId(defaultTargetCourseId ?? existingCourses[0]?.id ?? '');
    setSplitMode('two_lessons');
    setPriceFcfa(kind === 'reinforcement' ? 0 : 15000);
  };

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && (analyzing || step === 'importing')) return;
    setOpen(nextOpen);
    if (!nextOpen) {
      resetModal();
    }
  };

  const handleFileSelected = (file: File | null) => {
    setErrorMsg(null);
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      setErrorMsg('Veuillez sélectionner un fichier au format PDF (.pdf).');
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      setErrorMsg('Le fichier PDF dépasse la limite maximale de 25 Mo.');
      return;
    }
    setSelectedFile(file);
  };

  const handleAnalyzePdf = async () => {
    if (!selectedFile || analyzing) return;
    setAnalyzing(true);
    setErrorMsg(null);

    try {
      const formData = new FormData();
      formData.append('file', selectedFile);

      const res = await fetch('/api/admin/import-pdf', {
        method: 'POST',
        body: formData,
      });

      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.plan) {
        setErrorMsg(data?.error ?? "Impossible d'analyser ce PDF.");
        return;
      }

      setPlan(data.plan as PdfCoursePlan);
      setUploadedResource(data.uploadedResource as UploadedResourceMeta);
      setStep('review');
    } catch {
      setErrorMsg("Erreur réseau pendant l'analyse du PDF.");
    } finally {
      setAnalyzing(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!plan || !uploadedResource || plan.chapters.length === 0) return;
    const resolvedTargetCourseId =
      destinationMode === 'existing'
        ? (selectedTargetCourse?.id ?? targetCourseId)
        : undefined;

    if (destinationMode === 'existing' && !resolvedTargetCourseId) {
      setErrorMsg('Veuillez sélectionner un cours existant dans lequel ajouter ce tome.');
      return;
    }

    setStep('importing');
    setErrorMsg(null);

    try {
      const res = await fetch('/api/admin/import-pdf', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storedFileName: uploadedResource.storedFileName,
          fileUrl: uploadedResource.fileUrl,
          fileName: uploadedResource.fileName,
          sizeLabel: uploadedResource.sizeLabel,
          plan,
          kind,
          splitMode,
          targetCourseId: resolvedTargetCourseId,
          lifetimePriceFcfa: priceFcfa,
          ueCode: kind === 'reinforcement' ? ueCode : undefined,
          semester: kind === 'reinforcement' ? semester : undefined,
        }),
      });

      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.state) {
        setErrorMsg(data?.error ?? "Erreur lors de l'importation structurée du cours.");
        setStep('review');
        return;
      }

      setStateDirect(data.state);
      const summary = data.summary as
        | { chaptersCount?: number; lessonsCount?: number; quizzesCount?: number }
        | undefined;
      if (data.appendedToExisting) {
        toast.success(
          `Tome ajouté à « ${selectedTargetCourse?.title ?? plan.title} » (+${summary?.chaptersCount ?? plan.chapters.length} chapitres, +${summary?.lessonsCount ?? 0} leçons${summary?.quizzesCount ? `, +${summary.quizzesCount} quiz` : ''}).`
        );
      } else {
        toast.success(
          `Cours « ${plan.title} » importé en brouillon (${summary?.chaptersCount ?? plan.chapters.length} chapitres, ${summary?.lessonsCount ?? 0} leçons${summary?.quizzesCount ? `, ${summary.quizzesCount} quiz` : ''}).`
        );
      }
      setOpen(false);
      resetModal();

      if (data.createdCourseId && !defaultTargetCourseId) {
        router.push(`/admin/cours/${data.createdCourseId}`);
      }
    } catch {
      setErrorMsg("Erreur réseau pendant l'importation du cours.");
      setStep('review');
    }
  };

  const updateChapterTitle = (idx: number, nextTitle: string) => {
    if (!plan) return;
    const nextChapters = plan.chapters.map((ch, i) =>
      i === idx ? { ...ch, title: nextTitle } : ch
    );
    setPlan({ ...plan, chapters: nextChapters });
  };

  const removeChapter = (idx: number) => {
    if (!plan || plan.chapters.length <= 1) return;
    const nextChapters = plan.chapters
      .filter((_, i) => i !== idx)
      .map((ch, i) => ({ ...ch, order: i + 1 }));
    setPlan({ ...plan, chapters: nextChapters });
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger
        render={
          <Button
            type="button"
            variant="outline"
            className={
              triggerClassName ??
              'px-4 h-10 rounded-xl border-[#141413] bg-white hover:bg-[#FAF8F5] text-[#141413] text-xs font-bold gap-1.5 cursor-pointer'
            }
          />
        }
      >
        <FileUp className="w-4 h-4 text-[#FF5218]" />
        <span>{triggerLabel}</span>
      </DialogTrigger>

      <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-[#E8E5DE] bg-white p-6">
        <DialogHeader>
          <div className="flex items-center gap-2 mb-1">
            <Badge className="bg-[#FFF2EC] text-[#C2410C] border border-[#FFD6C4] text-[10px] font-bold uppercase tracking-wider rounded-md">
              <Sparkles className="w-3 h-3 mr-1" />
              Import IA · Blocs Learnity v3.0
            </Badge>
            <span className="text-[11px] font-semibold text-[#6E6B65]">
              {step === 'upload'
                ? 'Étape 1/2 · Document PDF'
                : step === 'review'
                  ? 'Étape 2/2 · Validation du plan'
                  : 'Structuration en cours…'}
            </span>
          </div>
          <DialogTitle className="text-lg font-extrabold text-[#141413]">
            Importer et structurer un cours depuis un PDF
          </DialogTitle>
          <DialogDescription className="text-xs text-[#6E6B65]">
            L&apos;IA analyse ton manuel PDF pour recréer automatiquement chapitres, leçons, blocs de
            code, cartes comparatives, ateliers Live-Coding, Audits IA corrigés et quiz — en statut{' '}
            <strong className="text-[#141413]">Brouillon</strong> prêt à relire.
          </DialogDescription>
        </DialogHeader>

        {errorMsg && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
            {errorMsg}
          </div>
        )}

        {/* STEP 1: UPLOAD */}
        {step === 'upload' && (
          <div className="space-y-4">
            <input
              ref={fileInputRef}
              type="file"
              accept="application/pdf,.pdf"
              className="hidden"
              onChange={(e) => handleFileSelected(e.target.files?.[0] ?? null)}
            />

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                handleFileSelected(e.dataTransfer.files?.[0] ?? null);
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`rounded-2xl border-2 border-dashed p-7 text-center transition-colors cursor-pointer ${
                dragging
                  ? 'border-[#FF5218] bg-[#FFF6F2]'
                  : selectedFile
                    ? 'border-[#28A766] bg-[#F2FBF6]'
                    : 'border-[#D8D4CC] bg-[#FAF8F5] hover:border-[#141413]'
              }`}
            >
              {selectedFile ? (
                <div className="space-y-2">
                  <div className="w-11 h-11 rounded-xl bg-[#EAF7EF] text-[#1D9A56] flex items-center justify-center mx-auto">
                    <FileText className="w-5 h-5" />
                  </div>
                  <p className="text-sm font-bold text-[#141413]">{selectedFile.name}</p>
                  <p className="text-xs text-[#6E6B65]">
                    {(selectedFile.size / (1024 * 1024)).toFixed(2)} Mo · Cliquer pour remplacer
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="w-11 h-11 rounded-xl bg-white border border-[#E8E5DE] text-[#FF5218] flex items-center justify-center mx-auto">
                    <Upload className="w-5 h-5" />
                  </div>
                  <p className="text-sm font-bold text-[#141413]">
                    Dépose ton PDF de cours ici ou clique pour parcourir
                  </p>
                  <p className="text-xs text-[#6E6B65]">
                    Format PDF uniquement · Jusqu&apos;à 25 Mo (manuels Learnity, polycopiés, slides)
                  </p>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[11px]">
              <div className="rounded-xl bg-[#FAF8F5] border border-[#E8E5DE] p-3 space-y-1">
                <p className="font-bold text-[#141413] flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-[#FF5218]" />
                  Fidèle au PDF
                </p>
                <p className="text-[#6E6B65] leading-relaxed">
                  Tableaux, blocs de code, comparaisons 2013/2026 et grilles Live-Coding 4 signaux.
                </p>
              </div>
              <div className="rounded-xl bg-[#FAF8F5] border border-[#E8E5DE] p-3 space-y-1">
                <p className="font-bold text-[#141413] flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#1D9A56]" />
                  Corrigés réconciliés
                </p>
                <p className="text-[#6E6B65] leading-relaxed">
                  Les Audits IA et Quiz sont reliés automatiquement à leurs corrigés en fin de PDF.
                </p>
              </div>
              <div className="rounded-xl bg-[#FAF8F5] border border-[#E8E5DE] p-3 space-y-1">
                <p className="font-bold text-[#141413] flex items-center gap-1.5">
                  <BookOpen className="w-3.5 h-3.5 text-[#141413]" />
                  Créé en Brouillon
                </p>
                <p className="text-[#6E6B65] leading-relaxed">
                  PDF original joint dans Ressources ; tu relis et publies quand tu es prêt.
                </p>
              </div>
            </div>

            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => handleOpenChange(false)}
                disabled={analyzing}
                className="rounded-xl border-[#D8D4CC] text-xs font-bold cursor-pointer"
              >
                Annuler
              </Button>
              <Button
                type="button"
                disabled={!selectedFile || analyzing}
                onClick={handleAnalyzePdf}
                className="rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold gap-2 cursor-pointer"
              >
                {analyzing ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Analyse du sommaire PDF…</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Analyser la structure du PDF</span>
                  </>
                )}
              </Button>
            </DialogFooter>
          </div>
        )}

        {/* STEP 2: REVIEW PLAN */}
        {step === 'review' && plan && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 rounded-xl bg-[#FAF8F5] border border-[#E8E5DE] px-3.5 py-2.5 text-xs">
              <Badge variant="secondary" className="bg-white border border-[#E8E5DE] text-[#141413] font-bold">
                {plan.totalPages} pages
              </Badge>
              <Badge variant="secondary" className="bg-white border border-[#E8E5DE] text-[#141413] font-bold">
                {plan.chapters.length} chapitres
              </Badge>
              {plan.detectedAtelierCount > 0 && (
                <Badge variant="secondary" className="bg-[#FFF2EC] text-[#C2410C] font-bold">
                  {plan.detectedAtelierCount} ateliers Live-Coding
                </Badge>
              )}
              {plan.detectedAuditCount > 0 && (
                <Badge variant="secondary" className="bg-amber-50 text-amber-800 font-bold">
                  {plan.detectedAuditCount} audits IA
                </Badge>
              )}
              {plan.detectedQuizCount > 0 && (
                <Badge variant="secondary" className="bg-[#EAF7EF] text-[#1D9A56] font-bold">
                  {plan.detectedQuizCount} quiz
                </Badge>
              )}
            </div>

            <div className="space-y-3">
              {/* Destination selector: New course vs Append Tome to existing course */}
              {existingCourses.length > 0 && (
                <div className="rounded-xl border border-[#E8E5DE] bg-[#FAF8F5] p-3.5 space-y-2.5">
                  <Label className="text-xs font-extrabold text-[#141413]">
                    Destination de l&apos;import
                  </Label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setDestinationMode('new')}
                      className={`text-left px-3 py-2.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                        destinationMode === 'new'
                          ? 'bg-white border-[#141413] text-[#141413] shadow-xs'
                          : 'bg-transparent border-[#E8E5DE] text-[#6E6B65] hover:text-[#141413]'
                      }`}
                    >
                      Créer un nouveau cours
                      <span className="block text-[10px] font-normal text-[#6E6B65] mt-0.5">
                        Idéal pour le Tome 1 ou un cours indépendant
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDestinationMode('existing');
                        if (!targetCourseId && existingCourses[0]) {
                          setTargetCourseId(existingCourses[0].id);
                        }
                      }}
                      className={`text-left px-3 py-2.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                        destinationMode === 'existing'
                          ? 'bg-white border-[#FF5218] text-[#141413] shadow-xs'
                          : 'bg-transparent border-[#E8E5DE] text-[#6E6B65] hover:text-[#141413]'
                      }`}
                    >
                      Ajouter à un cours existant
                      <span className="block text-[10px] font-normal text-[#6E6B65] mt-0.5">
                        Enchaîne le Tome 2 / Tome 3 à la suite du sommaire
                      </span>
                    </button>
                  </div>

                  {destinationMode === 'existing' && (
                    <div className="space-y-1.5 pt-1">
                      <Label className="text-[11px] font-semibold text-[#141413]">
                        Cours cible (les nouveaux chapitres seront ajoutés à la suite)
                      </Label>
                      <Select
                        value={selectedTargetCourse?.id ?? ''}
                        onValueChange={(v) => {
                          if (v) setTargetCourseId(v);
                        }}
                      >
                        <SelectTrigger className="w-full !h-9 rounded-xl border-[#D8D4CC] bg-white text-xs font-semibold">
                          <SelectValue>
                            {selectedTargetCourse
                              ? `${selectedTargetCourse.title} (${selectedTargetCourse.chapters.length} ch.)`
                              : 'Sélectionner un cours'}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent className="rounded-xl border-[#E8E5DE] bg-white">
                          {existingCourses.map((c) => (
                            <SelectItem key={c.id} value={c.id} className="text-xs">
                              {c.title} ({c.chapters.length} chapitres)
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {selectedTargetCourse && (
                        <p className="text-[11px] text-[#1D9A56] font-medium">
                          Les {plan.chapters.length} chapitres de ce PDF seront ajoutés en chapitres{' '}
                          {selectedTargetCourse.chapters.length + 1} à{' '}
                          {selectedTargetCourse.chapters.length + plan.chapters.length}, avec le PDF
                          du tome attaché dans les ressources.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}

              {destinationMode === 'new' && (
                <>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold text-[#141413]">Titre du cours</Label>
                    <Input
                      value={plan.title}
                      onChange={(e) => setPlan({ ...plan, title: e.target.value })}
                      className="h-9 rounded-xl border-[#D8D4CC] text-sm font-semibold"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold text-[#141413]">Sous-titre</Label>
                    <Textarea
                      value={plan.subtitle}
                      onChange={(e) => setPlan({ ...plan, subtitle: e.target.value })}
                      rows={2}
                      className="rounded-xl border-[#D8D4CC] text-xs"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold text-[#141413]">Domaine</Label>
                      <Select
                        value={plan.domain}
                        onValueChange={(v) => {
                          if (v) setPlan({ ...plan, domain: v });
                        }}
                      >
                        <SelectTrigger className="w-full !h-9 rounded-xl border-[#D8D4CC] bg-white text-xs">
                          <SelectValue>{plan.domain}</SelectValue>
                        </SelectTrigger>
                        <SelectContent className="rounded-xl border-[#E8E5DE] bg-white">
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
                      <Label className="text-xs font-semibold text-[#141413]">Technologie</Label>
                      <Input
                        value={plan.technology}
                        onChange={(e) => setPlan({ ...plan, technology: e.target.value })}
                        className="h-9 rounded-xl border-[#D8D4CC] text-xs"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold text-[#141413]">Niveau</Label>
                      <Select
                        value={plan.level}
                        onValueChange={(v) => {
                          if (v) setPlan({ ...plan, level: v as CourseLevel });
                        }}
                      >
                        <SelectTrigger className="w-full !h-9 rounded-xl border-[#D8D4CC] bg-white text-xs">
                          <SelectValue>{plan.level}</SelectValue>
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
                  </div>
                </>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-[#141413]">
                    Découpage des chapitres
                  </Label>
                  <Select
                    value={splitMode}
                    onValueChange={(v) => {
                      if (v === 'two_lessons' || v === 'one_lesson') setSplitMode(v);
                    }}
                  >
                    <SelectTrigger className="w-full !h-9 rounded-xl border-[#D8D4CC] bg-white text-xs">
                      <SelectValue>
                        {splitMode === 'two_lessons'
                          ? '2 leçons / chapitre (Cours + Atelier & Audit)'
                          : '1 leçon complète / chapitre'}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent className="rounded-xl border-[#E8E5DE] bg-white">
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
                        <Label className="text-xs font-semibold text-[#141413]">Code UE</Label>
                        {ueOptions.length > 0 ? (
                          <Select
                            value={ueCode}
                            onValueChange={(v) => {
                              if (!v) return;
                              setUeCode(v);
                              const found = ueOptions.find((u) => u.code === v);
                              if (found) setSemester(found.semester);
                            }}
                          >
                            <SelectTrigger className="w-full !h-9 rounded-xl border-[#D8D4CC] bg-white text-xs">
                              <SelectValue>{ueCode}</SelectValue>
                            </SelectTrigger>
                            <SelectContent className="rounded-xl border-[#E8E5DE] bg-white">
                              {ueOptions.map((u) => (
                                <SelectItem key={u.code} value={u.code} className="text-xs">
                                  {u.code} · {u.title}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        ) : (
                          <Input
                            value={ueCode}
                            onChange={(e) => setUeCode(e.target.value)}
                            className="h-9 rounded-xl border-[#D8D4CC] text-xs"
                          />
                        )}
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold text-[#141413]">Semestre</Label>
                        <Input
                          value={semester}
                          onChange={(e) => setSemester(e.target.value)}
                          className="h-9 rounded-xl border-[#D8D4CC] text-xs"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold text-[#141413]">
                        Prix accès à vie (FCFA)
                      </Label>
                      <Input
                        type="number"
                        min={0}
                        step={500}
                        value={priceFcfa}
                        onChange={(e) => setPriceFcfa(Math.max(0, Number(e.target.value) || 0))}
                        className="h-9 rounded-xl border-[#D8D4CC] text-xs"
                      />
                    </div>
                  ))}
              </div>
            </div>

            {/* Detected chapters preview */}
            <div className="space-y-2">
              <Label className="text-xs font-semibold text-[#141413]">
                Chapitres détectés dans le PDF ({plan.chapters.length})
              </Label>
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {plan.chapters.map((ch, idx) => (
                  <div
                    key={`${ch.code}-${idx}`}
                    className="flex items-center gap-2 rounded-xl border border-[#E8E5DE] bg-[#FAF8F5] p-2.5"
                  >
                    <span className="px-2 py-0.5 rounded-md bg-[#141413] text-white text-[10px] font-bold shrink-0">
                      {ch.code}
                    </span>
                    <Input
                      value={ch.title}
                      onChange={(e) => updateChapterTitle(idx, e.target.value)}
                      className="h-8 bg-white border-[#E8E5DE] rounded-lg text-xs font-semibold flex-1"
                    />
                    <span className="text-[10px] font-semibold text-[#6E6B65] shrink-0">
                      p.{ch.pageStart}
                      {ch.pageEnd > ch.pageStart ? `–${ch.pageEnd}` : ''}
                    </span>
                    <div className="hidden sm:flex items-center gap-1 shrink-0">
                      {ch.hasAtelier && (
                        <Badge className="bg-[#FFF2EC] text-[#C2410C] text-[9px] px-1.5 py-0">
                          Atelier
                        </Badge>
                      )}
                      {ch.hasAuditIa && (
                        <Badge className="bg-amber-50 text-amber-800 text-[9px] px-1.5 py-0">
                          Audit IA
                        </Badge>
                      )}
                      {ch.isQuizOrSummary && (
                        <Badge className="bg-[#EAF7EF] text-[#1D9A56] text-[9px] px-1.5 py-0">
                          Quiz/Bilan
                        </Badge>
                      )}
                    </div>
                    {plan.chapters.length > 1 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => removeChapter(idx)}
                        className="h-7 w-7 text-[#6E6B65] hover:text-red-600 cursor-pointer shrink-0"
                        title="Retirer ce chapitre"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setStep('upload')}
                className="rounded-xl border-[#D8D4CC] text-xs font-bold cursor-pointer"
              >
                ← Changer de PDF
              </Button>
              <Button
                type="button"
                onClick={handleConfirmImport}
                disabled={!plan.title.trim() || plan.chapters.length === 0}
                className="rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold gap-2 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>
                  {destinationMode === 'existing'
                    ? 'Ajouter ce tome au cours'
                    : 'Importer et structurer le cours'}
                </span>
              </Button>
            </DialogFooter>
          </div>
        )}

        {/* STEP 3: IMPORTING */}
        {step === 'importing' && (
          <div className="py-10 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-[#FFF2EC] text-[#FF5218] flex items-center justify-center mx-auto">
              <Loader2 className="w-6 h-6 animate-spin" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-extrabold text-[#141413]">
                Structuration du cours en cours…
              </p>
              <p className="text-xs text-[#6E6B65] max-w-md mx-auto leading-relaxed">
                L&apos;IA extrait fidèlement chaque chapitre, les blocs de code, les cartes
                comparatives, les ateliers Live-Coding, les Audits IA avec leurs corrigés et les
                questions de quiz. Cela prend généralement 20 à 45 secondes.
              </p>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
