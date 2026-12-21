'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  BookOpen,
  CheckCircle2,
  FileText,
  FileUp,
  ImagePlus,
  Layers,
  Loader2,
  Plus,
  Scissors,
  Sparkles,
  Trash2,
  Upload,
  X,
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

interface ManualChapterDraft {
  id: string;
  code: string;
  title: string;
  description: string;
  duration: string;
  contentMarkdown: string;
  illustrationUrl: string;
  illustrationCaption: string;
  hasAtelier: boolean;
  atelierTitle: string;
  atelierContent: string;
  hasAuditIa: boolean;
  auditPrompt: string;
  auditHint: string;
  auditSolution: string;
}

interface PdfCourseImportModalProps {
  kind: CourseKind;
  ueOptions?: UeDirectoryItem[];
  defaultTargetCourseId?: string;
  triggerLabel?: string;
  triggerClassName?: string;
}

function createEmptyChapter(index: number): ManualChapterDraft {
  return {
    id: `mch_${Date.now()}_${index}_${Math.random().toString(36).slice(2, 6)}`,
    code: `CH${index}`,
    title: '',
    description: '',
    duration: '12 min',
    contentMarkdown: '',
    illustrationUrl: '',
    illustrationCaption: '',
    hasAtelier: false,
    atelierTitle: '',
    atelierContent: '',
    hasAuditIa: false,
    auditPrompt: '',
    auditHint: '',
    auditSolution: '',
  };
}

/**
 * Compresses a selected image file into a lightweight JPEG data URL
 * so it can be embedded cleanly in lesson contentBlocks and synced to Convex.
 */
function compressImageToDataUrl(file: File, maxWidth = 1280, quality = 0.78): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Impossible de lire l'image."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Format image non supporté.'));
      img.onload = () => {
        const scale = Math.min(1, maxWidth / Math.max(1, img.width));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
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
  const [importMode, setImportMode] = useState<'ai' | 'manual'>('ai');
  const [step, setStep] = useState<'upload' | 'review' | 'importing'>('upload');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [manualSaving, setManualSaving] = useState(false);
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

  // Manual slicing state
  const [manualTitle, setManualTitle] = useState('');
  const [manualSubtitle, setManualSubtitle] = useState('');
  const [manualDomain, setManualDomain] = useState('Développement web');
  const [manualTechnology, setManualTechnology] = useState('HTML & CSS');
  const [manualLevel, setManualLevel] = useState<CourseLevel>('Débutant');
  const [manualChapters, setManualChapters] = useState<ManualChapterDraft[]>([
    createEmptyChapter(1),
  ]);

  const categories = state?.categories ?? [];
  const selectedTargetCourse = existingCourses.find((c) => c.id === targetCourseId) ?? existingCourses[0];

  const resetModal = () => {
    setImportMode('ai');
    setStep('upload');
    setSelectedFile(null);
    setDragging(false);
    setAnalyzing(false);
    setManualSaving(false);
    setErrorMsg(null);
    setPlan(null);
    setUploadedResource(null);
    setDestinationMode(defaultTargetCourseId ? 'existing' : 'new');
    setTargetCourseId(defaultTargetCourseId ?? existingCourses[0]?.id ?? '');
    setSplitMode('two_lessons');
    setPriceFcfa(kind === 'reinforcement' ? 0 : 15000);
    setManualTitle('');
    setManualSubtitle('');
    setManualDomain('Développement web');
    setManualTechnology('HTML & CSS');
    setManualLevel('Débutant');
    setManualChapters([createEmptyChapter(1)]);
  };

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && (analyzing || manualSaving || step === 'importing')) return;
    setOpen(nextOpen);
    if (!nextOpen) {
      resetModal();
    }
  };

  const switchToManualFallback = () => {
    setErrorMsg(null);
    if (!manualTitle.trim() && (plan?.title || selectedFile?.name)) {
      setManualTitle(
        (plan?.title || selectedFile?.name || '').replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim()
      );
    }
    if (!manualSubtitle.trim() && plan?.subtitle) {
      setManualSubtitle(plan.subtitle);
    }
    if (plan?.chapters?.length && manualChapters.length === 1 && !manualChapters[0].title.trim()) {
      setManualChapters(
        plan.chapters.map((ch, idx) => ({
          ...createEmptyChapter(idx + 1),
          code: ch.code || `CH${idx + 1}`,
          title: ch.title,
          description: ch.description || '',
          hasAtelier: Boolean(ch.hasAtelier),
          hasAuditIa: Boolean(ch.hasAuditIa),
        }))
      );
    }
    setImportMode('manual');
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
      formData.append('mode', 'analyze');
      formData.append('file', selectedFile);

      const res = await fetch('/api/admin/import-pdf', {
        method: 'POST',
        body: formData,
      });

      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.plan) {
        setErrorMsg(data?.error ?? "Impossible d'analyser ce PDF avec l'IA.");
        return;
      }

      setPlan(data.plan as PdfCoursePlan);
      setUploadedResource(data.uploadedResource as UploadedResourceMeta);
      setStep('review');
    } catch {
      setErrorMsg("Erreur réseau pendant l'analyse du PDF. Tu peux basculer en découpage manuel.");
    } finally {
      setAnalyzing(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!plan || plan.chapters.length === 0) return;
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
      let res: Response;

      // Prefer stateless multipart upload with the in-memory File so serverless prod never hits /tmp 404
      if (selectedFile) {
        const formData = new FormData();
        formData.append('mode', 'extract');
        formData.append('file', selectedFile);
        formData.append('plan', JSON.stringify(plan));
        formData.append('kind', kind);
        formData.append('splitMode', splitMode);
        if (resolvedTargetCourseId) {
          formData.append('targetCourseId', resolvedTargetCourseId);
        }
        formData.append('lifetimePriceFcfa', String(priceFcfa));
        if (kind === 'reinforcement') {
          formData.append('ueCode', ueCode);
          formData.append('semester', semester);
        }

        res = await fetch('/api/admin/import-pdf', {
          method: 'POST',
          body: formData,
        });
      } else if (uploadedResource?.storedFileName) {
        res = await fetch('/api/admin/import-pdf', {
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
      } else {
        setErrorMsg('Fichier PDF manquant. Veuillez le sélectionner à nouveau ou passer en mode manuel.');
        setStep('review');
        return;
      }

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
      const syncNote =
        data.convexSynced === false
          ? ' (Attention : non synchronisé sur Convex)'
          : data.pdfStoredInConvex
            ? ' · PDF stocké dans Convex'
            : '';

      if (data.appendedToExisting) {
        toast.success(
          `Tome ajouté à « ${selectedTargetCourse?.title ?? plan.title} » (+${summary?.chaptersCount ?? plan.chapters.length} chapitres, +${summary?.lessonsCount ?? 0} leçons${summary?.quizzesCount ? `, +${summary.quizzesCount} quiz` : ''})${syncNote}.`
        );
      } else {
        toast.success(
          `Cours « ${plan.title} » importé en brouillon (${summary?.chaptersCount ?? plan.chapters.length} chapitres, ${summary?.lessonsCount ?? 0} leçons${summary?.quizzesCount ? `, ${summary.quizzesCount} quiz` : ''})${syncNote}.`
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

  const handleManualSubmit = async () => {
    setErrorMsg(null);
    const resolvedTargetCourseId =
      destinationMode === 'existing'
        ? (selectedTargetCourse?.id ?? targetCourseId)
        : undefined;

    if (destinationMode === 'existing' && !resolvedTargetCourseId) {
      setErrorMsg('Veuillez sélectionner un cours existant.');
      return;
    }

    if (destinationMode === 'new' && !manualTitle.trim()) {
      setErrorMsg('Veuillez renseigner le titre du cours.');
      return;
    }

    const validChapters = manualChapters.filter((ch) => ch.title.trim().length > 0);
    if (validChapters.length === 0) {
      setErrorMsg('Ajoute au moins un chapitre avec un titre.');
      return;
    }

    setManualSaving(true);
    try {
      const manualPlan: PdfCoursePlan = {
        title: destinationMode === 'existing'
          ? (selectedTargetCourse?.title ?? 'Cours')
          : manualTitle.trim(),
        subtitle:
          manualSubtitle.trim() ||
          'Cours structuré par découpage manuel avec illustrations et exercices.',
        domain: manualDomain,
        technology: manualTechnology.trim() || 'HTML & CSS',
        level: manualLevel,
        prerequisites: 'Aucun prérequis particulier.',
        objectives: ['Maîtriser les notions clés du cours.'],
        tags: [manualTechnology.trim() || 'Cours', 'Illustrations'],
        totalDuration: `${validChapters.length * 15} min`,
        totalPages: validChapters.length,
        detectedQuizCount: 0,
        detectedAtelierCount: validChapters.filter((c) => c.hasAtelier).length,
        detectedAuditCount: validChapters.filter((c) => c.hasAuditIa).length,
        chapters: validChapters.map((ch, idx) => ({
          order: idx + 1,
          code: ch.code || `CH${idx + 1}`,
          title: ch.title.trim(),
          description: ch.description.trim(),
          pageStart: idx + 1,
          pageEnd: idx + 1,
          hasAtelier: ch.hasAtelier,
          hasAuditIa: ch.hasAuditIa,
          isQuizOrSummary: false,
        })),
      };

      const res = await fetch('/api/admin/import-pdf', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          manualMode: true,
          plan: manualPlan,
          manualChapters: validChapters.map((ch) => ({
            code: ch.code,
            title: ch.title.trim(),
            description: ch.description.trim(),
            duration: ch.duration.trim() || '12 min',
            contentMarkdown: ch.contentMarkdown.trim(),
            illustrationUrl: ch.illustrationUrl.trim(),
            illustrationCaption: ch.illustrationCaption.trim(),
            hasAtelier: ch.hasAtelier,
            atelierTitle: ch.atelierTitle.trim(),
            atelierContent: ch.atelierContent.trim(),
            hasAuditIa: ch.hasAuditIa,
            auditPrompt: ch.auditPrompt.trim(),
            auditHint: ch.auditHint.trim(),
            auditSolution: ch.auditSolution.trim(),
          })),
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
        setErrorMsg(data?.error ?? 'Erreur lors de la création manuelle du cours.');
        return;
      }

      setStateDirect(data.state);
      const summary = data.summary as
        | { chaptersCount?: number; lessonsCount?: number }
        | undefined;
      const syncNote =
        data.convexSynced === false ? ' (Non synchronisé sur Convex)' : ' (Synchronisé en BDD)';

      toast.success(
        data.appendedToExisting
          ? `Chapitres ajoutés (+${summary?.chaptersCount ?? validChapters.length} ch., +${summary?.lessonsCount ?? 0} leçons)${syncNote}.`
          : `Cours « ${manualPlan.title} » créé (${summary?.chaptersCount ?? validChapters.length} ch., ${summary?.lessonsCount ?? 0} leçons)${syncNote}.`
      );
      setOpen(false);
      resetModal();

      if (data.createdCourseId && !defaultTargetCourseId) {
        router.push(`/admin/cours/${data.createdCourseId}`);
      }
    } catch {
      setErrorMsg('Erreur réseau pendant la création manuelle du cours.');
    } finally {
      setManualSaving(false);
    }
  };

  const updateManualChapter = (
    idx: number,
    patch: Partial<ManualChapterDraft>
  ) => {
    setManualChapters((prev) =>
      prev.map((ch, i) => (i === idx ? { ...ch, ...patch } : ch))
    );
  };

  const handleManualImageUpload = async (idx: number, file: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('Veuillez choisir un fichier image (PNG, JPG, WebP).');
      return;
    }
    try {
      const dataUrl = await compressImageToDataUrl(file);
      updateManualChapter(idx, { illustrationUrl: dataUrl });
      toast.success('Illustration ajoutée et optimisée.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Impossible d'ajouter l'image.");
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

      <DialogContent className="sm:max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl border border-[#E8E5DE] bg-white p-6">
        <DialogHeader>
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <Badge className="bg-[#FFF2EC] text-[#C2410C] border border-[#FFD6C4] text-[10px] font-bold uppercase tracking-wider rounded-md">
              {importMode === 'ai' ? (
                <>
                  <Sparkles className="w-3 h-3 mr-1" />
                  Import IA · Blocs Learnity v3.0
                </>
              ) : (
                <>
                  <Scissors className="w-3 h-3 mr-1" />
                  Découpage manuel · Sans IA
                </>
              )}
            </Badge>
            {importMode === 'ai' && (
              <span className="text-[11px] font-semibold text-[#6E6B65]">
                {step === 'upload'
                  ? 'Étape 1/2 · Document PDF'
                  : step === 'review'
                    ? 'Étape 2/2 · Validation du plan'
                    : 'Structuration en cours…'}
              </span>
            )}
          </div>
          <DialogTitle className="text-lg font-extrabold text-[#141413]">
            {importMode === 'ai'
              ? 'Importer et structurer un cours depuis un PDF'
              : 'Découper et créer un cours manuellement'}
          </DialogTitle>
          <DialogDescription className="text-xs text-[#6E6B65]">
            {importMode === 'ai'
              ? 'L’IA analyse ton PDF pour recréer chapitres, leçons, blocs de code, ateliers Live-Coding, Audits IA et quiz en statut Brouillon.'
              : 'Crée tes chapitres et leçons exactement comme dans ton PDF (découpage 1 ou 2 leçons, illustrations, atelier, audit IA) sans dépendre de l’IA.'}
          </DialogDescription>
        </DialogHeader>

        {/* MODE SWITCHER */}
        {step !== 'importing' && (
          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#FAF8F5] border border-[#E8E5DE] p-1">
            <button
              type="button"
              onClick={() => {
                setErrorMsg(null);
                setImportMode('ai');
              }}
              className={`h-9 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                importMode === 'ai'
                  ? 'bg-white text-[#141413] shadow-xs border border-[#E8E5DE]'
                  : 'text-[#6E6B65] hover:text-[#141413]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 text-[#FF5218]" />
              Import IA (PDF)
            </button>
            <button
              type="button"
              onClick={switchToManualFallback}
              className={`h-9 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                importMode === 'manual'
                  ? 'bg-white text-[#141413] shadow-xs border border-[#E8E5DE]'
                  : 'text-[#6E6B65] hover:text-[#141413]'
              }`}
            >
              <Scissors className="w-3.5 h-3.5 text-[#141413]" />
              Découpage manuel (sans IA)
            </button>
          </div>
        )}

        {errorMsg && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 space-y-2">
            <p className="break-words">{errorMsg}</p>
            {importMode === 'ai' && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={switchToManualFallback}
                className="h-7 rounded-lg border-red-300 bg-white text-[11px] font-bold text-[#141413] hover:bg-red-50 gap-1.5 cursor-pointer"
              >
                <Scissors className="w-3 h-3 text-[#FF5218]" />
                Passer en découpage manuel
              </Button>
            )}
          </div>
        )}

        {/* ================== MANUAL SLICING MODE ================== */}
        {importMode === 'manual' && (
          <div className="space-y-4">
            {existingCourses.length > 0 && (
              <div className="rounded-xl border border-[#E8E5DE] bg-[#FAF8F5] p-3.5 space-y-2.5">
                <Label className="text-xs font-extrabold text-[#141413]">Destination</Label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setDestinationMode('new')}
                    className={`text-left px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer ${
                      destinationMode === 'new'
                        ? 'bg-white border-[#141413] text-[#141413]'
                        : 'bg-transparent border-[#E8E5DE] text-[#6E6B65]'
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
                    className={`text-left px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer ${
                      destinationMode === 'existing'
                        ? 'bg-white border-[#FF5218] text-[#141413]'
                        : 'bg-transparent border-[#E8E5DE] text-[#6E6B65]'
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
                )}
              </div>
            )}

            {destinationMode === 'new' && (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-[#141413]">Titre du cours *</Label>
                  <Input
                    value={manualTitle}
                    onChange={(e) => setManualTitle(e.target.value)}
                    placeholder="Ex: Maîtriser HTML5 & CSS3 (Standards 2026)"
                    className="h-9 rounded-xl border-[#D8D4CC] text-sm font-semibold"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-[#141413]">Sous-titre</Label>
                  <Textarea
                    value={manualSubtitle}
                    onChange={(e) => setManualSubtitle(e.target.value)}
                    rows={2}
                    placeholder="Résumé court de ce que l'apprenant va maîtriser…"
                    className="rounded-xl border-[#D8D4CC] text-xs"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold text-[#141413]">Domaine</Label>
                    <Select
                      value={manualDomain}
                      onValueChange={(v) => {
                        if (v) setManualDomain(v);
                      }}
                    >
                      <SelectTrigger className="w-full !h-9 rounded-xl border-[#D8D4CC] bg-white text-xs">
                        <SelectValue>{manualDomain}</SelectValue>
                      </SelectTrigger>
                      <SelectContent className="rounded-xl border-[#E8E5DE] bg-white">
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
                    <Label className="text-xs font-semibold text-[#141413]">Technologie</Label>
                    <Input
                      value={manualTechnology}
                      onChange={(e) => setManualTechnology(e.target.value)}
                      className="h-9 rounded-xl border-[#D8D4CC] text-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold text-[#141413]">Niveau</Label>
                    <Select
                      value={manualLevel}
                      onValueChange={(v) => {
                        if (v) setManualLevel(v as CourseLevel);
                      }}
                    >
                      <SelectTrigger className="w-full !h-9 rounded-xl border-[#D8D4CC] bg-white text-xs">
                        <SelectValue>{manualLevel}</SelectValue>
                      </SelectTrigger>
                      <SelectContent className="rounded-xl border-[#E8E5DE] bg-white">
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
                <Label className="text-xs font-semibold text-[#141413]">Découpage</Label>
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
              {destinationMode === 'new' && (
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
              )}
            </div>

            {/* Manual chapters list */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-extrabold text-[#141413]">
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

              <div className="space-y-3 max-h-[38vh] overflow-y-auto pr-1">
                {manualChapters.map((ch, idx) => (
                  <div
                    key={ch.id}
                    className="rounded-xl border border-[#E8E5DE] bg-[#FAF8F5] p-3.5 space-y-2.5"
                  >
                    <div className="flex items-center gap-2">
                      <Input
                        value={ch.code}
                        onChange={(e) => updateManualChapter(idx, { code: e.target.value })}
                        className="w-20 h-8 bg-[#141413] text-white border-[#141413] rounded-lg text-[11px] font-bold text-center"
                      />
                      <Input
                        value={ch.title}
                        onChange={(e) => updateManualChapter(idx, { title: e.target.value })}
                        placeholder="Titre du chapitre (ex: Structure HTML5)"
                        className="h-8 bg-white border-[#D8D4CC] rounded-lg text-xs font-semibold flex-1"
                      />
                      <Input
                        value={ch.duration}
                        onChange={(e) => updateManualChapter(idx, { duration: e.target.value })}
                        placeholder="12 min"
                        className="w-20 h-8 bg-white border-[#D8D4CC] rounded-lg text-xs text-center"
                      />
                      {manualChapters.length > 1 && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() =>
                            setManualChapters((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="h-8 w-8 text-[#6E6B65] hover:text-red-600 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      )}
                    </div>

                    <Textarea
                      value={ch.contentMarkdown}
                      onChange={(e) => updateManualChapter(idx, { contentMarkdown: e.target.value })}
                      rows={3}
                      placeholder="Contenu de la leçon (texte, titres ##, listes, blocs ```html ... ```)…"
                      className="bg-white border-[#D8D4CC] rounded-lg text-xs"
                    />

                    {/* Illustration picker (file upload OR URL) */}
                    <div className="rounded-lg border border-dashed border-[#D8D4CC] bg-white p-2.5 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-[#141413] flex items-center gap-1.5">
                          <ImagePlus className="w-3.5 h-3.5 text-[#FF5218]" />
                          Illustration / capture du PDF (optionnel)
                        </span>
                        <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#FAF8F5] hover:bg-[#141413] hover:text-white border border-[#E8E5DE] text-[10px] font-bold cursor-pointer transition-colors">
                          <Upload className="w-3 h-3" />
                          Importer une image
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            className="hidden"
                            onChange={(e) => handleManualImageUpload(idx, e.target.files?.[0] ?? null)}
                          />
                        </label>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <Input
                          value={ch.illustrationUrl.startsWith('data:') ? '' : ch.illustrationUrl}
                          onChange={(e) =>
                            updateManualChapter(idx, { illustrationUrl: e.target.value })
                          }
                          placeholder={
                            ch.illustrationUrl.startsWith('data:')
                              ? 'Image locale importée ✓'
                              : 'Ou colle une URL d’image (https://...)'
                          }
                          className="h-8 text-[11px] rounded-md border-[#E8E5DE]"
                        />
                        <Input
                          value={ch.illustrationCaption}
                          onChange={(e) =>
                            updateManualChapter(idx, { illustrationCaption: e.target.value })
                          }
                          placeholder="Légende (ex: Figure 1 — Arborescence DOM)"
                          className="h-8 text-[11px] rounded-md border-[#E8E5DE]"
                        />
                      </div>
                      {ch.illustrationUrl && (
                        <div className="relative inline-block">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={ch.illustrationUrl}
                            alt="Aperçu"
                            className="h-20 w-auto rounded-md border border-[#E8E5DE] object-contain bg-[#FAF8F5]"
                          />
                          <button
                            type="button"
                            onClick={() => updateManualChapter(idx, { illustrationUrl: '' })}
                            className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-[#141413] text-white flex items-center justify-center cursor-pointer"
                            aria-label="Retirer l'image"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Optional Atelier & Audit IA toggles */}
                    <div className="flex flex-wrap items-center gap-3 text-[11px]">
                      <label className="inline-flex items-center gap-1.5 font-semibold text-[#141413] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={ch.hasAtelier}
                          onChange={(e) =>
                            updateManualChapter(idx, { hasAtelier: e.target.checked })
                          }
                          className="accent-[#FF5218]"
                        />
                        Inclure un Atelier Live-Coding
                      </label>
                      <label className="inline-flex items-center gap-1.5 font-semibold text-[#141413] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={ch.hasAuditIa}
                          onChange={(e) =>
                            updateManualChapter(idx, { hasAuditIa: e.target.checked })
                          }
                          className="accent-[#FF5218]"
                        />
                        Inclure un Audit IA / Exercice
                      </label>
                    </div>

                    {ch.hasAtelier && (
                      <div className="space-y-1.5 pl-3 border-l-2 border-[#FF5218]">
                        <Input
                          value={ch.atelierTitle}
                          onChange={(e) => updateManualChapter(idx, { atelierTitle: e.target.value })}
                          placeholder="Titre de l'atelier (ex: Créer la barre de navigation)"
                          className="h-8 bg-white text-xs rounded-lg border-[#D8D4CC]"
                        />
                        <Textarea
                          value={ch.atelierContent}
                          onChange={(e) =>
                            updateManualChapter(idx, { atelierContent: e.target.value })
                          }
                          rows={2}
                          placeholder="Consigne détaillée de l'atelier pratique…"
                          className="bg-white text-xs rounded-lg border-[#D8D4CC]"
                        />
                      </div>
                    )}

                    {ch.hasAuditIa && (
                      <div className="space-y-1.5 pl-3 border-l-2 border-amber-500">
                        <Textarea
                          value={ch.auditPrompt}
                          onChange={(e) => updateManualChapter(idx, { auditPrompt: e.target.value })}
                          rows={2}
                          placeholder="Énoncé de l'exercice ou de l'Audit IA…"
                          className="bg-white text-xs rounded-lg border-[#D8D4CC]"
                        />
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <Input
                            value={ch.auditHint}
                            onChange={(e) => updateManualChapter(idx, { auditHint: e.target.value })}
                            placeholder="Indice (optionnel)"
                            className="h-8 bg-white text-xs rounded-lg border-[#D8D4CC]"
                          />
                          <Input
                            value={ch.auditSolution}
                            onChange={(e) =>
                              updateManualChapter(idx, { auditSolution: e.target.value })
                            }
                            placeholder="Corrigé (optionnel)"
                            className="h-8 bg-white text-xs rounded-lg border-[#D8D4CC]"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => handleOpenChange(false)}
                disabled={manualSaving}
                className="rounded-xl border-[#D8D4CC] text-xs font-bold cursor-pointer"
              >
                Annuler
              </Button>
              <Button
                type="button"
                disabled={manualSaving}
                onClick={handleManualSubmit}
                className="rounded-xl bg-[#141413] hover:bg-[#FF5218] text-white text-xs font-bold gap-2 cursor-pointer"
              >
                {manualSaving ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Enregistrement en BDD…</span>
                  </>
                ) : (
                  <>
                    <Scissors className="w-3.5 h-3.5" />
                    <span>
                      {destinationMode === 'existing'
                        ? 'Ajouter les chapitres (sans IA)'
                        : 'Créer le cours (sans IA)'}
                    </span>
                  </>
                )}
              </Button>
            </DialogFooter>
          </div>
        )}

        {/* ================== AI PDF MODE: STEP 1 UPLOAD ================== */}
        {importMode === 'ai' && step === 'upload' && (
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
                  Tableaux, blocs de code, comparaisons et grilles Live-Coding.
                </p>
              </div>
              <div className="rounded-xl bg-[#FAF8F5] border border-[#E8E5DE] p-3 space-y-1">
                <p className="font-bold text-[#141413] flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#1D9A56]" />
                  Corrigés réconciliés
                </p>
                <p className="text-[#6E6B65] leading-relaxed">
                  Audits IA et Quiz reliés automatiquement aux corrigés en fin de PDF.
                </p>
              </div>
              <div className="rounded-xl bg-[#FAF8F5] border border-[#E8E5DE] p-3 space-y-1">
                <p className="font-bold text-[#141413] flex items-center gap-1.5">
                  <BookOpen className="w-3.5 h-3.5 text-[#141413]" />
                  Créé en Brouillon
                </p>
                <p className="text-[#6E6B65] leading-relaxed">
                  Sauvegardé dans Convex ; tu peux aussi ajouter tes propres illustrations ensuite.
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

        {/* ================== AI PDF MODE: STEP 2 REVIEW ================== */}
        {importMode === 'ai' && step === 'review' && plan && (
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
                        Cours cible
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
                          <SelectItem value="Débutant" className="text-xs">Débutant</SelectItem>
                          <SelectItem value="Intermédiaire" className="text-xs">Intermédiaire</SelectItem>
                          <SelectItem value="Avancé" className="text-xs">Avancé</SelectItem>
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
                        <Input
                          value={ueCode}
                          onChange={(e) => setUeCode(e.target.value)}
                          className="h-9 rounded-xl border-[#D8D4CC] text-xs"
                        />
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

        {/* ================== AI PDF MODE: STEP 3 IMPORTING ================== */}
        {importMode === 'ai' && step === 'importing' && (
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
                comparatives, les ateliers Live-Coding, les Audits IA et les quiz. Cela prend
                généralement 20 à 45 secondes.
              </p>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
