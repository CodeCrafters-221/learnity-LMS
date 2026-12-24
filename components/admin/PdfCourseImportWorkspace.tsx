'use client';

import { useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { toast } from 'sonner';
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Cloud,
  Code2,
  FileText,
  FolderGit2,
  ImagePlus,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Scissors,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useAppState } from '@/components/providers/AppProvider';
import { isConvexAuthConfigured } from '@/lib/convex/config';
import type { GeneratedLabCandidate } from '@/lib/core/lab-import';
import type { CodeLanguage, CodingExercise, GuidedProject } from '@/lib/core/lab-types';
import type { PdfCoursePlan } from '@/lib/core/lesson-blocks';
import type { CourseKind, CourseLevel, UeDirectoryItem } from '@/lib/core/types';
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

interface UploadedResourceMeta {
  storedFileName: string;
  fileUrl: string;
  fileName: string;
  sizeLabel: string;
  sizeBytes: number;
}

interface StoredPdfEntry {
  fileUrl: string;
  title: string;
  fileName: string;
  size: string;
  courseTitle: string;
  courseId: string;
  isConvex: boolean;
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

interface PdfCourseImportWorkspaceProps {
  initialKind: CourseKind;
  defaultTargetCourseId?: string;
  ueOptions?: UeDirectoryItem[];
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

export function PdfCourseImportWorkspace({
  initialKind,
  defaultTargetCourseId,
  ueOptions = [],
}: PdfCourseImportWorkspaceProps) {
  const router = useRouter();
  const { state, setStateDirect } = useAppState();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [kind, setKind] = useState<CourseKind>(initialKind);
  const existingCourses =
    kind === 'reinforcement'
      ? (state?.renforcementCourses ?? [])
      : (state?.courses ?? []);

  const allUes = ueOptions.length > 0 ? ueOptions : (state?.ueDirectory ?? []);

  const [importMode, setImportMode] = useState<'ai' | 'stored' | 'manual'>('ai');
  const [step, setStep] = useState<'upload' | 'review' | 'importing'>('upload');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzingUrl, setAnalyzingUrl] = useState<string | null>(null);
  const [manualSaving, setManualSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Active source (either uploaded File or Convex/stored PDF URL)
  const [storedPdfSource, setStoredPdfSource] = useState<{
    url: string;
    fileName: string;
    sizeLabel: string;
    isConvex: boolean;
  } | null>(null);

  const [plan, setPlan] = useState<PdfCoursePlan | null>(null);
  const [uploadedResource, setUploadedResource] = useState<UploadedResourceMeta | null>(null);
  const [destinationMode, setDestinationMode] = useState<'new' | 'existing'>(
    defaultTargetCourseId ? 'existing' : 'new'
  );
  const [targetCourseId, setTargetCourseId] = useState<string>(
    defaultTargetCourseId ?? existingCourses[0]?.id ?? ''
  );
  const [splitMode, setSplitMode] = useState<'two_lessons' | 'one_lesson'>('two_lessons');
  const [priceFcfa, setPriceFcfa] = useState<number>(initialKind === 'reinforcement' ? 0 : 15000);
  const [ueCode, setUeCode] = useState<string>(allUes[0]?.code ?? 'INF351');
  const [semester, setSemester] = useState<string>(allUes[0]?.semester ?? 'S5');

  // Auto-generate practice items alongside PDF course import
  const [autoGenExercises, setAutoGenExercises] = useState<boolean>(false);
  const [autoGenProject, setAutoGenProject] = useState<boolean>(false);
  const [autoGenCount, setAutoGenCount] = useState<number>(3);
  const [autoGenLang, setAutoGenLang] = useState<CodeLanguage>('javascript');
  const [importPhaseMessage, setImportPhaseMessage] = useState<string>(
    'Structuration du cours en cours…'
  );

  const upsertExerciseMutation = useMutation(api.codingExercises.upsertExercise);
  const upsertProjectMutation = useMutation(api.projects.upsertGuidedProject);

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
  const selectedTargetCourse =
    existingCourses.find((c) => c.id === targetCourseId) ?? existingCourses[0];

  // ── Live Convex queries — updated automatically after every import ──────────
  const convexPdfs = useQuery(api.pdfImport.listStoredPdfsPublic, { isStaff: true });
  // Fallback: read _storage directly when no lesson references a PDF yet
  const rawStoragePdfs = useQuery(api.pdfImport.listRawStoragePdfs, { isStaff: true });

  // Only expose PDFs confirmed to be in Convex _storage.
  // Local /api/resources/files/… URLs are ephemeral (unavailable in serverless
  // production) and must not appear in this tab.
  const storedPdfs = useMemo<StoredPdfEntry[]>(() => {
    // Track both storageId and fileUrl to catch all duplicate shapes.
    const seenIds = new Set<string>();
    const seenUrls = new Set<string>();
    const list: StoredPdfEntry[] = [];

    for (const p of convexPdfs ?? []) {
      if (p.storageId && seenIds.has(p.storageId)) continue;
      if (seenUrls.has(p.fileUrl)) continue;
      if (p.storageId) seenIds.add(p.storageId);
      seenUrls.add(p.fileUrl);
      list.push({
        fileUrl: p.fileUrl,
        title: p.title,
        fileName: p.fileName,
        size: p.size,
        courseTitle: p.courseTitle,
        courseId: p.courseId,
        isConvex: true,
      });
    }

    for (const raw of rawStoragePdfs ?? []) {
      if (raw.storageId && seenIds.has(raw.storageId)) continue;
      if (seenUrls.has(raw.fileUrl)) continue;
      if (raw.storageId) seenIds.add(raw.storageId);
      seenUrls.add(raw.fileUrl);
      const displayName =
        raw.fileName?.trim() || `support-cours-${raw.storageId.slice(0, 8)}.pdf`;
      list.push({
        fileUrl: raw.fileUrl,
        title: raw.title?.trim() || displayName,
        fileName: displayName,
        size: raw.size,
        courseTitle: raw.courseTitle?.trim() || '(non rattaché à un cours)',
        courseId: '',
        isConvex: true,
      });
    }

    return list;
  }, [convexPdfs, rawStoragePdfs]);

  const backHref = defaultTargetCourseId
    ? `/admin/cours/${defaultTargetCourseId}`
    : kind === 'reinforcement'
      ? '/admin/renforcement'
      : '/admin/formations';

  const switchToManualFallback = () => {
    setErrorMsg(null);
    if (!manualTitle.trim() && (plan?.title || selectedFile?.name || storedPdfSource?.fileName)) {
      setManualTitle(
        (plan?.title || selectedFile?.name || storedPdfSource?.fileName || '')
          .replace(/\.pdf$/i, '')
          .replace(/[_-]+/g, ' ')
          .trim()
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
    setStoredPdfSource(null);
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

      setStoredPdfSource(null);
      setPlan(data.plan as PdfCoursePlan);
      setUploadedResource(data.uploadedResource as UploadedResourceMeta);
      setStep('review');
    } catch {
      setErrorMsg("Erreur réseau pendant l'analyse du PDF. Tu peux basculer en découpage manuel.");
    } finally {
      setAnalyzing(false);
    }
  };

  const handleAnalyzeStoredPdf = async (entry: StoredPdfEntry) => {
    if (analyzingUrl) return;
    setAnalyzingUrl(entry.fileUrl);
    setErrorMsg(null);

    try {
      const res = await fetch('/api/admin/import-pdf', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceAction: 'analyze_url',
          sourcePdfUrl: entry.fileUrl,
          sourcePdfName: entry.fileName,
          sourcePdfSizeLabel: entry.size,
        }),
      });

      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.plan) {
        setErrorMsg(data?.error ?? "Impossible d'analyser ce PDF stocké.");
        return;
      }

      setSelectedFile(null);
      setUploadedResource(null);
      setStoredPdfSource({
        url: entry.fileUrl,
        fileName: entry.fileName,
        sizeLabel: data.sourcePdfSizeLabel || entry.size,
        isConvex: entry.isConvex,
      });
      setPlan(data.plan as PdfCoursePlan);
      setImportMode('ai');
      setStep('review');
      toast.success(
        `Sommaire extrait depuis Convex (${data.modelUsed ?? 'IA'}).`
      );
    } catch {
      setErrorMsg("Erreur réseau pendant l'analyse du PDF stocké.");
    } finally {
      setAnalyzingUrl(null);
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

      if (storedPdfSource) {
        res = await fetch('/api/admin/import-pdf', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sourceAction: 'extract_url',
            sourcePdfUrl: storedPdfSource.url,
            sourcePdfName: storedPdfSource.fileName,
            sourcePdfSizeLabel: storedPdfSource.sizeLabel,
            plan,
            kind,
            splitMode,
            targetCourseId: resolvedTargetCourseId,
            lifetimePriceFcfa: priceFcfa,
            ueCode: kind === 'reinforcement' ? ueCode : undefined,
            semester: kind === 'reinforcement' ? semester : undefined,
          }),
        });
      } else if (selectedFile) {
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
        setErrorMsg('Fichier PDF manquant. Veuillez en sélectionner un ou passer en mode manuel.');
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

      // Optional step: auto-generate & certify practice exercises / final project linked to this course
      const courseIdForLab = String(data.createdCourseId ?? resolvedTargetCourseId ?? '').trim();
      if (courseIdForLab && (autoGenExercises || autoGenProject)) {
        setImportPhaseMessage(
          'Génération et certification Red/Green des exercices pratiques et du projet…'
        );
        try {
          let createdExCount = 0;
          let createdProjCount = 0;
          let latestState = data.state;
          const tasks: Promise<GeneratedLabCandidate[]>[] = [];

          if (autoGenExercises) {
            tasks.push(
              fetch('/api/admin/ai-lab', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  mode: 'generate',
                  kind: 'exercise',
                  courseId: courseIdForLab,
                  primaryLanguage: autoGenLang,
                  difficulty: plan.level,
                  count: autoGenCount,
                }),
              })
                .then((r) => (r.ok ? r.json() : null))
                .then((d) => ((d?.candidates ?? []) as GeneratedLabCandidate[]))
            );
          }

          if (autoGenProject) {
            tasks.push(
              fetch('/api/admin/ai-lab', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  mode: 'generate',
                  kind: 'project',
                  courseId: courseIdForLab,
                  primaryLanguage: autoGenLang === 'javascript' ? 'html' : autoGenLang,
                  difficulty: plan.level,
                  count: 1,
                }),
              })
                .then((r) => (r.ok ? r.json() : null))
                .then((d) => ((d?.candidates ?? []) as GeneratedLabCandidate[]))
            );
          }

          const allBatches = await Promise.all(tasks);
          const generatedCandidates = allBatches.flat();

          for (const cand of generatedCandidates) {
            if (cand.kind === 'exercise') {
              const payload = cand.data as Omit<CodingExercise, 'id'>;
              if (isConvexAuthConfigured()) {
                try {
                  await upsertExerciseMutation(payload);
                } catch {
                  // fallback to /api/admin
                }
              }
              const saveRes = await fetch('/api/admin', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'upsert_coding_exercise', ...payload }),
              });
              const saveData = await saveRes.json().catch(() => null);
              if (saveRes.ok) {
                createdExCount += 1;
                if (saveData?.state) latestState = saveData.state;
              }
            } else if (cand.kind === 'project') {
              const payload = cand.data as Omit<GuidedProject, 'id'>;
              if (isConvexAuthConfigured()) {
                try {
                  await upsertProjectMutation(payload);
                } catch {
                  // fallback to /api/admin
                }
              }
              const saveRes = await fetch('/api/admin', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'upsert_guided_project', ...payload }),
              });
              const saveData = await saveRes.json().catch(() => null);
              if (saveRes.ok) {
                createdProjCount += 1;
                if (saveData?.state) latestState = saveData.state;
              }
            }
          }

          if (latestState) setStateDirect(latestState);
          if (createdExCount > 0 || createdProjCount > 0) {
            toast.success(
              `Pratique auto-générée en brouillon : ${createdExCount} exercice(s)${createdProjCount > 0 ? ` et ${createdProjCount} projet guidé` : ''}.`
            );
          } else {
            toast.warning(
              'Le cours est bien importé, mais la génération pratique IA n’a pas retourné de brouillon.'
            );
          }
        } catch {
          toast.warning(
            'Le cours est bien importé, mais une erreur est survenue lors de la génération pratique IA.'
          );
        } finally {
          setImportPhaseMessage('Structuration du cours en cours…');
        }
      }

      if (data.createdCourseId) {
        router.push(`/admin/cours/${data.createdCourseId}`);
      } else {
        router.push(backHref);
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
        title:
          destinationMode === 'existing'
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

      if (data.createdCourseId) {
        router.push(`/admin/cours/${data.createdCourseId}`);
      } else {
        router.push(backHref);
      }
    } catch {
      setErrorMsg('Erreur réseau pendant la création manuelle du cours.');
    } finally {
      setManualSaving(false);
    }
  };

  const updateManualChapter = (idx: number, patch: Partial<ManualChapterDraft>) => {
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
    setPlan({
      ...plan,
      chapters: plan.chapters.map((ch, i) =>
        i === idx ? { ...ch, title: nextTitle } : ch
      ),
    });
  };

  const removeChapter = (idx: number) => {
    if (!plan || plan.chapters.length <= 1) return;
    setPlan({
      ...plan,
      chapters: plan.chapters
        .filter((_, i) => i !== idx)
        .map((ch, i) => ({ ...ch, order: i + 1 })),
    });
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <Link
            href={backHref}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#6E6B65] hover:text-[#141413] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Retour
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-extrabold tracking-tight text-[#141413]">
              Importer ou découper un cours
            </h1>
            <Badge className="bg-[#FFF2EC] text-[#C2410C] border border-[#FFD6C4] text-[10px] font-bold uppercase tracking-wider rounded-md">
              Gemini · Secours Groq · Convex
            </Badge>
          </div>
          <p className="text-sm text-[#6E6B65]">
            Importe un PDF avec l&apos;IA, relance l&apos;IA sur un PDF déjà stocké dans Convex, ou
            découpe tes leçons manuellement avec tes propres illustrations.
          </p>
        </div>

        {/* Course kind switcher */}
        {!defaultTargetCourseId && (
          <div className="flex items-center gap-1.5 rounded-xl bg-white border border-[#E8E5DE] p-1">
            <button
              type="button"
              onClick={() => {
                setKind('training');
                setPriceFcfa(15000);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                kind === 'training'
                  ? 'bg-[#141413] text-white'
                  : 'text-[#6E6B65] hover:text-[#141413]'
              }`}
            >
              Formation
            </button>
            <button
              type="button"
              onClick={() => {
                setKind('reinforcement');
                setPriceFcfa(0);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                kind === 'reinforcement'
                  ? 'bg-[#141413] text-white'
                  : 'text-[#6E6B65] hover:text-[#141413]'
              }`}
            >
              Renforcement UE
            </button>
          </div>
        )}
      </div>

      {/* Mode Switcher */}
      {step !== 'importing' && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 rounded-2xl bg-[#FAF8F5] border border-[#E8E5DE] p-1.5">
          <button
            type="button"
            onClick={() => {
              setErrorMsg(null);
              setImportMode('ai');
            }}
            className={`h-11 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
              importMode === 'ai'
                ? 'bg-white text-[#141413] shadow-xs border border-[#E8E5DE]'
                : 'text-[#6E6B65] hover:text-[#141413]'
            }`}
          >
            <Sparkles className="w-4 h-4 text-[#FF5218]" />
            Import IA (nouveau PDF)
          </button>
          <button
            type="button"
            onClick={() => {
              setErrorMsg(null);
              setImportMode('stored');
            }}
            className={`h-11 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
              importMode === 'stored'
                ? 'bg-white text-[#141413] shadow-xs border border-[#E8E5DE]'
                : 'text-[#6E6B65] hover:text-[#141413]'
            }`}
          >
            <Cloud className="w-4 h-4 text-[#1D9A56]" />
            PDF dans Convex ({convexPdfs === undefined && rawStoragePdfs === undefined ? <Loader2 className="w-3 h-3 animate-spin inline" /> : storedPdfs.length})
          </button>
          <button
            type="button"
            onClick={switchToManualFallback}
            className={`h-11 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
              importMode === 'manual'
                ? 'bg-white text-[#141413] shadow-xs border border-[#E8E5DE]'
                : 'text-[#6E6B65] hover:text-[#141413]'
            }`}
          >
            <Scissors className="w-4 h-4 text-[#141413]" />
            Découpage manuel (sans IA)
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700 space-y-2.5">
          <p className="break-words">{errorMsg}</p>
          {importMode !== 'manual' && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={switchToManualFallback}
              className="h-8 rounded-lg border-red-300 bg-white text-[11px] font-bold text-[#141413] hover:bg-red-50 gap-1.5 cursor-pointer"
            >
              <Scissors className="w-3.5 h-3.5 text-[#FF5218]" />
              Passer en découpage manuel
            </Button>
          )}
        </div>
      )}

      {/* ================== STORED CONVEX PDFS TAB ================== */}
      {importMode === 'stored' && step !== 'importing' && (
        <Card className="rounded-2xl border border-[#E8E5DE] bg-white shadow-none ring-0 py-0">
          <CardContent className="p-6 space-y-4">
            <div className="space-y-1">
              <h2 className="text-base font-extrabold text-[#141413]">
                Relancer l&apos;IA depuis un PDF déjà enregistré
              </h2>
              <p className="text-xs text-[#6E6B65]">
                Sélectionne un PDF déjà présent dans tes cours (Convex `_storage`) pour
                analyser son sommaire et régénérer ou enrichir des chapitres sans le ré-uploader.
              </p>
            </div>

            {convexPdfs === undefined && rawStoragePdfs === undefined ? (
              <div className="rounded-2xl border border-dashed border-[#D8D4CC] bg-[#FAF8F5] p-10 text-center space-y-2">
                <Loader2 className="w-8 h-8 text-[#B5B0A6] mx-auto animate-spin" />
                <p className="text-sm font-bold text-[#141413]">Synchronisation avec Convex…</p>
              </div>
            ) : storedPdfs.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#D8D4CC] bg-[#FAF8F5] p-10 text-center space-y-2">
                <Cloud className="w-8 h-8 text-[#B5B0A6] mx-auto" />
                <p className="text-sm font-bold text-[#141413]">
                  Aucun PDF enregistré pour le moment
                </p>
                <p className="text-xs text-[#6E6B65]">
                  Importe d&apos;abord un PDF dans l&apos;onglet « Import IA (nouveau PDF) » : il
                  sera sauvegardé dans Convex et apparaîtra automatiquement ici.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {storedPdfs.map((entry, idx) => {
                  const busy = analyzingUrl === entry.fileUrl;
                  return (
                    <div
                      key={entry.fileUrl}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E8E5DE] bg-[#FAF8F5] p-4"
                    >
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        <div className="w-10 h-10 rounded-xl bg-white border border-[#E8E5DE] flex items-center justify-center shrink-0">
                          <FileText className="w-5 h-5 text-[#FF5218]" />
                        </div>
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm font-bold text-[#141413] truncate">
                              {entry.fileName}
                            </p>
                            {entry.isConvex && (
                              <Badge className="bg-[#EAF7EF] text-[#15803D] border border-[#BBF7D0] text-[10px] font-bold gap-1">
                                <Cloud className="w-3 h-3" />
                                Convex
                              </Badge>
                            )}
                          </div>
                          <p className="text-xs text-[#6E6B65] truncate">
                            {entry.size} · Associé à « {entry.courseTitle} »
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <a
                          href={entry.fileUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="px-3 h-9 rounded-xl border border-[#D8D4CC] bg-white hover:bg-[#FAF8F5] text-xs font-bold text-[#141413] inline-flex items-center"
                        >
                          Ouvrir
                        </a>
                        <Button
                          type="button"
                          disabled={Boolean(analyzingUrl)}
                          onClick={() => handleAnalyzeStoredPdf(entry)}
                          className="h-9 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold gap-1.5 cursor-pointer"
                        >
                          {busy ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              Analyse…
                            </>
                          ) : (
                            <>
                              <RefreshCw className="w-3.5 h-3.5" />
                              Relancer l&apos;IA
                            </>
                          )}
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* ================== AI MODE: STEP 1 UPLOAD ================== */}
      {importMode === 'ai' && step === 'upload' && (
        <Card className="rounded-2xl border border-[#E8E5DE] bg-white shadow-none ring-0 py-0">
          <CardContent className="p-6 space-y-5">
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
              className={`rounded-2xl border-2 border-dashed p-12 text-center transition-colors cursor-pointer ${
                dragging
                  ? 'border-[#FF5218] bg-[#FFF6F2]'
                  : selectedFile
                    ? 'border-[#28A766] bg-[#F2FBF6]'
                    : 'border-[#D8D4CC] bg-[#FAF8F5] hover:border-[#141413]'
              }`}
            >
              {selectedFile ? (
                <div className="space-y-2.5">
                  <div className="w-12 h-12 rounded-2xl bg-[#EAF7EF] text-[#1D9A56] flex items-center justify-center mx-auto">
                    <FileText className="w-6 h-6" />
                  </div>
                  <p className="text-base font-bold text-[#141413]">{selectedFile.name}</p>
                  <p className="text-xs text-[#6E6B65]">
                    {(selectedFile.size / (1024 * 1024)).toFixed(2)} Mo · Cliquer pour remplacer
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="w-12 h-12 rounded-2xl bg-white border border-[#E8E5DE] text-[#FF5218] flex items-center justify-center mx-auto">
                    <Upload className="w-6 h-6" />
                  </div>
                  <p className="text-base font-bold text-[#141413]">
                    Dépose ton PDF de cours ici ou clique pour parcourir
                  </p>
                  <p className="text-xs text-[#6E6B65]">
                    PDF jusqu&apos;à 25 Mo · Stocké automatiquement dans Convex `_storage`
                  </p>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div className="rounded-xl bg-[#FAF8F5] border border-[#E8E5DE] p-4 space-y-1">
                <p className="font-bold text-[#141413] flex items-center gap-1.5">
                  <Layers className="w-4 h-4 text-[#FF5218]" />
                  Double moteur IA
                </p>
                <p className="text-[#6E6B65] leading-relaxed">
                  Gemini multimodal en priorité, puis `unpdf` + Groq automatiquement en secours.
                </p>
              </div>
              <div className="rounded-xl bg-[#FAF8F5] border border-[#E8E5DE] p-4 space-y-1">
                <p className="font-bold text-[#141413] flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-[#1D9A56]" />
                  Stocké dans Convex
                </p>
                <p className="text-[#6E6B65] leading-relaxed">
                  Le cours, les quiz, les illustrations et le PDF brut sont synchronisés en BDD.
                </p>
              </div>
              <div className="rounded-xl bg-[#FAF8F5] border border-[#E8E5DE] p-4 space-y-1">
                <p className="font-bold text-[#141413] flex items-center gap-1.5">
                  <BookOpen className="w-4 h-4 text-[#141413]" />
                  Créé en Brouillon
                </p>
                <p className="text-[#6E6B65] leading-relaxed">
                  Tu relis, ajoutes tes illustrations et publies quand le rendu te convient.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => router.push(backHref)}
                disabled={analyzing}
                className="rounded-xl border-[#D8D4CC] text-xs font-bold cursor-pointer"
              >
                Annuler
              </Button>
              <Button
                type="button"
                disabled={!selectedFile || analyzing}
                onClick={handleAnalyzePdf}
                className="rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold gap-2 px-5 h-10 cursor-pointer"
              >
                {analyzing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Analyse du sommaire PDF…
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    Analyser la structure du PDF
                  </>
                )}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* ================== AI MODE: STEP 2 REVIEW ================== */}
      {importMode === 'ai' && step === 'review' && plan && (
        <Card className="rounded-2xl border border-[#E8E5DE] bg-white shadow-none ring-0 py-0">
          <CardContent className="p-6 space-y-5">
            <div className="flex flex-wrap items-center gap-2 rounded-xl bg-[#FAF8F5] border border-[#E8E5DE] px-4 py-3 text-xs">
              <Badge variant="secondary" className="bg-white border border-[#E8E5DE] text-[#141413] font-bold">
                {plan.totalPages} pages
              </Badge>
              <Badge variant="secondary" className="bg-white border border-[#E8E5DE] text-[#141413] font-bold">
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

            {existingCourses.length > 0 && (
              <div className="rounded-xl border border-[#E8E5DE] bg-[#FAF8F5] p-4 space-y-3">
                <Label className="text-xs font-extrabold text-[#141413]">
                  Destination de l&apos;import
                </Label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setDestinationMode('new')}
                    className={`text-left px-3.5 py-2.5 rounded-xl border text-xs font-bold cursor-pointer ${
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
                    className={`text-left px-3.5 py-2.5 rounded-xl border text-xs font-bold cursor-pointer ${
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
                  <Label className="text-xs font-semibold text-[#141413]">Titre du cours</Label>
                  <Input
                    value={plan.title}
                    onChange={(e) => setPlan({ ...plan, title: e.target.value })}
                    className="h-10 rounded-xl border-[#D8D4CC] text-sm font-semibold"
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
              </div>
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

            <div className="space-y-2">
              <Label className="text-xs font-semibold text-[#141413]">
                Chapitres détectés ({plan.chapters.length})
              </Label>
              <div className="space-y-2">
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
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Optional: Auto-generate Practice Exercises & Final Project */}
            <div className="rounded-2xl border border-[#E8E5DE] bg-[#FAF8F5] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <p className="text-xs font-extrabold text-[#141413] flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-[#FF5218]" />
                    Automatisation Pratique (optionnel)
                  </p>
                  <p className="text-[11px] text-[#6E6B65]">
                    Génère automatiquement des exercices et/ou un projet guidé en brouillon, liés à ce cours et pré-certifiés Red/Green.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex items-center justify-between gap-3 rounded-xl border border-[#E8E5DE] bg-white px-3 py-2.5 cursor-pointer">
                  <div className="flex items-center gap-2 min-w-0">
                    <Code2 className="w-4 h-4 text-[#FF5218] shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#141413]">Exercices pratiques</p>
                      <p className="text-[10px] text-[#6E6B65]">Code + tests auto-certifiés</p>
                    </div>
                  </div>
                  <Switch
                    checked={autoGenExercises}
                    onCheckedChange={setAutoGenExercises}
                  />
                </label>

                <label className="flex items-center justify-between gap-3 rounded-xl border border-[#E8E5DE] bg-white px-3 py-2.5 cursor-pointer">
                  <div className="flex items-center gap-2 min-w-0">
                    <FolderGit2 className="w-4 h-4 text-[#FF5218] shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#141413]">1 Projet guidé final</p>
                      <p className="text-[10px] text-[#6E6B65]">Projet complet lié au cours</p>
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
                    <Label className="text-[11px] font-semibold text-[#6E6B65]">
                      Langage principal des exercices
                    </Label>
                    <select
                      value={autoGenLang}
                      onChange={(e) => setAutoGenLang(e.target.value as CodeLanguage)}
                      className="w-full h-8 rounded-lg border border-[#D8D4CC] bg-white px-2.5 text-xs font-semibold text-[#141413]"
                    >
                      <option value="javascript">JavaScript</option>
                      <option value="typescript">TypeScript</option>
                      <option value="html">HTML / CSS</option>
                      <option value="css">CSS</option>
                    </select>
                  </div>
                  {autoGenExercises && (
                    <div className="space-y-1">
                      <Label className="text-[11px] font-semibold text-[#6E6B65]">
                        Nombre d’exercices à générer
                      </Label>
                      <select
                        value={autoGenCount}
                        onChange={(e) => setAutoGenCount(Number(e.target.value))}
                        className="w-full h-8 rounded-lg border border-[#D8D4CC] bg-white px-2.5 text-xs font-semibold text-[#141413]"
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
                onClick={() => setStep('upload')}
                className="rounded-xl border-[#D8D4CC] text-xs font-bold cursor-pointer"
              >
                ← Changer de source
              </Button>
              <Button
                type="button"
                onClick={handleConfirmImport}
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
      )}

      {/* ================== AI MODE: STEP 3 IMPORTING ================== */}
      {importMode === 'ai' && step === 'importing' && (
        <Card className="rounded-2xl border border-[#E8E5DE] bg-white shadow-none ring-0 py-0">
          <CardContent className="py-16 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-[#FFF2EC] text-[#FF5218] flex items-center justify-center mx-auto">
              <Loader2 className="w-7 h-7 animate-spin" />
            </div>
            <div className="space-y-1">
              <p className="text-base font-extrabold text-[#141413]">
                {importPhaseMessage}
              </p>
              <p className="text-xs text-[#6E6B65] max-w-md mx-auto leading-relaxed">
                L&apos;IA extrait fidèlement chaque chapitre, les blocs de code, les ateliers
                Live-Coding, les Audits IA et les quiz, puis synchronise le tout dans Convex.
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {/* ================== MANUAL SLICING MODE ================== */}
      {importMode === 'manual' && (
        <Card className="rounded-2xl border border-[#E8E5DE] bg-white shadow-none ring-0 py-0">
          <CardContent className="p-6 space-y-5">
            {existingCourses.length > 0 && (
              <div className="rounded-xl border border-[#E8E5DE] bg-[#FAF8F5] p-4 space-y-3">
                <Label className="text-xs font-extrabold text-[#141413]">Destination</Label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setDestinationMode('new')}
                    className={`text-left px-3.5 py-2.5 rounded-xl border text-xs font-bold cursor-pointer ${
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
                    className={`text-left px-3.5 py-2.5 rounded-xl border text-xs font-bold cursor-pointer ${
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
                    className="h-10 rounded-xl border-[#D8D4CC] text-sm font-semibold"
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
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <Label className="text-sm font-extrabold text-[#141413]">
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
                    className="rounded-2xl border border-[#E8E5DE] bg-[#FAF8F5] p-4 space-y-3"
                  >
                    <div className="flex items-center gap-2">
                      <Input
                        value={ch.code}
                        onChange={(e) => updateManualChapter(idx, { code: e.target.value })}
                        className="w-20 h-9 bg-[#141413] text-white border-[#141413] rounded-lg text-[11px] font-bold text-center"
                      />
                      <Input
                        value={ch.title}
                        onChange={(e) => updateManualChapter(idx, { title: e.target.value })}
                        placeholder="Titre du chapitre (ex: Structure HTML5)"
                        className="h-9 bg-white border-[#D8D4CC] rounded-lg text-xs font-semibold flex-1"
                      />
                      <Input
                        value={ch.duration}
                        onChange={(e) => updateManualChapter(idx, { duration: e.target.value })}
                        placeholder="12 min"
                        className="w-20 h-9 bg-white border-[#D8D4CC] rounded-lg text-xs text-center"
                      />
                      {manualChapters.length > 1 && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() =>
                            setManualChapters((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="h-9 w-9 text-[#6E6B65] hover:text-red-600 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      )}
                    </div>

                    <Textarea
                      value={ch.contentMarkdown}
                      onChange={(e) => updateManualChapter(idx, { contentMarkdown: e.target.value })}
                      rows={4}
                      placeholder="Contenu de la leçon (texte, titres ##, listes, blocs ```html ... ```)…"
                      className="bg-white border-[#D8D4CC] rounded-xl text-xs"
                    />

                    <div className="rounded-xl border border-dashed border-[#D8D4CC] bg-white p-3 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#141413] flex items-center gap-1.5">
                          <ImagePlus className="w-4 h-4 text-[#FF5218]" />
                          Illustration / capture du PDF (optionnel)
                        </span>
                        <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FAF8F5] hover:bg-[#141413] hover:text-white border border-[#E8E5DE] text-[11px] font-bold cursor-pointer transition-colors">
                          <Upload className="w-3.5 h-3.5" />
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
                          className="h-9 text-xs rounded-lg border-[#E8E5DE]"
                        />
                        <Input
                          value={ch.illustrationCaption}
                          onChange={(e) =>
                            updateManualChapter(idx, { illustrationCaption: e.target.value })
                          }
                          placeholder="Légende (ex: Figure 1 — Arborescence DOM)"
                          className="h-9 text-xs rounded-lg border-[#E8E5DE]"
                        />
                      </div>
                      {ch.illustrationUrl && (
                        <div className="relative inline-block">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={ch.illustrationUrl}
                            alt="Aperçu"
                            className="h-24 w-auto rounded-lg border border-[#E8E5DE] object-contain bg-[#FAF8F5]"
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

                    <div className="flex flex-wrap items-center gap-4 text-xs">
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
                      <div className="space-y-2 pl-3 border-l-2 border-[#FF5218]">
                        <Input
                          value={ch.atelierTitle}
                          onChange={(e) => updateManualChapter(idx, { atelierTitle: e.target.value })}
                          placeholder="Titre de l'atelier (ex: Créer la barre de navigation)"
                          className="h-9 bg-white text-xs rounded-lg border-[#D8D4CC]"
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
                      <div className="space-y-2 pl-3 border-l-2 border-amber-500">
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
                            className="h-9 bg-white text-xs rounded-lg border-[#D8D4CC]"
                          />
                          <Input
                            value={ch.auditSolution}
                            onChange={(e) =>
                              updateManualChapter(idx, { auditSolution: e.target.value })
                            }
                            placeholder="Corrigé (optionnel)"
                            className="h-9 bg-white text-xs rounded-lg border-[#D8D4CC]"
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
                onClick={() => router.push(backHref)}
                disabled={manualSaving}
                className="rounded-xl border-[#D8D4CC] text-xs font-bold cursor-pointer"
              >
                Annuler
              </Button>
              <Button
                type="button"
                disabled={manualSaving}
                onClick={handleManualSubmit}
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
      )}
    </div>
  );
}
