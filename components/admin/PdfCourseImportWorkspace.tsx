'use client';

import { useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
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
  FileText,
  Layers,
  Loader2,
  Scissors,
  Sparkles,
  Upload,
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

import {
  compressImageToDataUrl,
  createEmptyChapter,
  type ManualChapterDraft,
  type StoredPdfEntry,
  type UploadedResourceMeta,
} from './pdf-import-helpers';

const StoredPdfsPanel = dynamic(
  () => import('./pdf-import/StoredPdfsPanel').then((m) => m.StoredPdfsPanel),
  { ssr: false }
);
const AiReviewPanel = dynamic(
  () => import('./pdf-import/AiReviewPanel').then((m) => m.AiReviewPanel),
  { ssr: false }
);
const ManualImportPanel = dynamic(
  () => import('./pdf-import/ManualImportPanel').then((m) => m.ManualImportPanel),
  { ssr: false }
);

interface PdfCourseImportWorkspaceProps {
  initialKind: CourseKind;
  defaultTargetCourseId?: string;
  ueOptions?: UeDirectoryItem[];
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
            className="inline-flex items-center gap-1.5 text-xs font-bold text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Retour
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-extrabold tracking-tight text-foreground">
              Importer ou découper un cours
            </h1>
            <Badge className="bg-[#FFF2EC] text-[#C2410C] border border-[#FFD6C4] text-[10px] font-bold uppercase tracking-wider rounded-md">
              Gemini · Secours Groq · Convex
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            Importe un PDF avec l&apos;IA, relance l&apos;IA sur un PDF déjà stocké dans Convex, ou
            découpe tes leçons manuellement avec tes propres illustrations.
          </p>
        </div>

        {/* Course kind switcher */}
        {!defaultTargetCourseId && (
          <div className="flex items-center gap-1.5 rounded-xl bg-white border border-border p-1">
            <button
              type="button"
              onClick={() => {
                setKind('training');
                setPriceFcfa(15000);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                kind === 'training'
                  ? 'bg-[#141413] text-white'
                  : 'text-muted-foreground hover:text-foreground'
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
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Renforcement UE
            </button>
          </div>
        )}
      </div>

      {/* Mode Switcher */}
      {step !== 'importing' && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 rounded-2xl bg-background border border-border p-1.5">
          <button
            type="button"
            onClick={() => {
              setErrorMsg(null);
              setImportMode('ai');
            }}
            className={`h-11 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
              importMode === 'ai'
                ? 'bg-card dark:bg-secondary text-foreground shadow-xs border border-border'
                : 'text-muted-foreground hover:text-foreground'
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
                ? 'bg-card dark:bg-secondary text-foreground shadow-xs border border-border'
                : 'text-muted-foreground hover:text-foreground'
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
                ? 'bg-card dark:bg-secondary text-foreground shadow-xs border border-border'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Scissors className="w-4 h-4 text-foreground" />
            Découpage manuel (sans IA)
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-2xl border border-danger-border bg-danger-subtle px-4 py-3 text-xs font-medium text-danger-foreground space-y-2.5">
          <p className="break-words">{errorMsg}</p>
          {importMode !== 'manual' && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={switchToManualFallback}
              className="h-8 rounded-lg border-danger-border bg-card text-[11px] font-bold text-foreground hover:bg-danger-subtle gap-1.5 cursor-pointer"
            >
              <Scissors className="w-3.5 h-3.5 text-[#FF5218]" />
              Passer en découpage manuel
            </Button>
          )}
        </div>
      )}

      {/* ================== STORED CONVEX PDFS TAB ================== */}
      {importMode === 'stored' && step !== 'importing' && (
        <StoredPdfsPanel
          loading={convexPdfs === undefined && rawStoragePdfs === undefined}
          storedPdfs={storedPdfs}
          analyzingUrl={analyzingUrl}
          onAnalyzeStoredPdf={handleAnalyzeStoredPdf}
        />
      )}

      {/* ================== AI MODE: STEP 1 UPLOAD ================== */}
      {importMode === 'ai' && step === 'upload' && (
        <Card className="rounded-2xl border border-border bg-white shadow-none ring-0 py-0">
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
                    : 'border-input bg-background hover:border-[#141413]'
              }`}
            >
              {selectedFile ? (
                <div className="space-y-2.5">
                  <div className="w-12 h-12 rounded-2xl bg-[#EAF7EF] text-[#1D9A56] flex items-center justify-center mx-auto">
                    <FileText className="w-6 h-6" />
                  </div>
                  <p className="text-base font-bold text-foreground">{selectedFile.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {(selectedFile.size / (1024 * 1024)).toFixed(2)} Mo · Cliquer pour remplacer
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="w-12 h-12 rounded-2xl bg-white border border-border text-[#FF5218] flex items-center justify-center mx-auto">
                    <Upload className="w-6 h-6" />
                  </div>
                  <p className="text-base font-bold text-foreground">
                    Dépose ton PDF de cours ici ou clique pour parcourir
                  </p>
                  <p className="text-xs text-muted-foreground">
                    PDF jusqu&apos;à 25 Mo · Stocké automatiquement dans Convex `_storage`
                  </p>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div className="rounded-xl bg-background border border-border p-4 space-y-1">
                <p className="font-bold text-foreground flex items-center gap-1.5">
                  <Layers className="w-4 h-4 text-[#FF5218]" />
                  Double moteur IA
                </p>
                <p className="text-muted-foreground leading-relaxed">
                  Gemini multimodal en priorité, puis `unpdf` + Groq automatiquement en secours.
                </p>
              </div>
              <div className="rounded-xl bg-background border border-border p-4 space-y-1">
                <p className="font-bold text-foreground flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-[#1D9A56]" />
                  Stocké dans Convex
                </p>
                <p className="text-muted-foreground leading-relaxed">
                  Le cours, les quiz, les illustrations et le PDF brut sont synchronisés en BDD.
                </p>
              </div>
              <div className="rounded-xl bg-background border border-border p-4 space-y-1">
                <p className="font-bold text-foreground flex items-center gap-1.5">
                  <BookOpen className="w-4 h-4 text-foreground" />
                  Créé en Brouillon
                </p>
                <p className="text-muted-foreground leading-relaxed">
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
                className="rounded-xl border-input text-xs font-bold cursor-pointer"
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
        <AiReviewPanel
          plan={plan}
          setPlan={setPlan}
          storedPdfSource={storedPdfSource}
          kind={kind}
          existingCourses={existingCourses}
          selectedTargetCourse={selectedTargetCourse}
          categories={categories}
          destinationMode={destinationMode}
          setDestinationMode={setDestinationMode}
          targetCourseId={targetCourseId}
          setTargetCourseId={setTargetCourseId}
          splitMode={splitMode}
          setSplitMode={setSplitMode}
          priceFcfa={priceFcfa}
          setPriceFcfa={setPriceFcfa}
          ueCode={ueCode}
          setUeCode={setUeCode}
          semester={semester}
          setSemester={setSemester}
          autoGenExercises={autoGenExercises}
          setAutoGenExercises={setAutoGenExercises}
          autoGenProject={autoGenProject}
          setAutoGenProject={setAutoGenProject}
          autoGenCount={autoGenCount}
          setAutoGenCount={setAutoGenCount}
          autoGenLang={autoGenLang}
          setAutoGenLang={setAutoGenLang}
          onUpdateChapterTitle={updateChapterTitle}
          onRemoveChapter={removeChapter}
          onBackToUpload={() => setStep('upload')}
          onConfirmImport={handleConfirmImport}
        />
      )}

      {/* ================== AI MODE: STEP 3 IMPORTING ================== */}
      {importMode === 'ai' && step === 'importing' && (
        <Card className="rounded-2xl border border-border bg-white shadow-none ring-0 py-0">
          <CardContent className="py-16 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-[#FFF2EC] text-[#FF5218] flex items-center justify-center mx-auto">
              <Loader2 className="w-7 h-7 animate-spin" />
            </div>
            <div className="space-y-1">
              <p className="text-base font-extrabold text-foreground">
                {importPhaseMessage}
              </p>
              <p className="text-xs text-muted-foreground max-w-md mx-auto leading-relaxed">
                L&apos;IA extrait fidèlement chaque chapitre, les blocs de code, les ateliers
                Live-Coding, les Audits IA et les quiz, puis synchronise le tout dans Convex.
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {/* ================== MANUAL SLICING MODE ================== */}
      {importMode === 'manual' && (
        <ManualImportPanel
          existingCourses={existingCourses}
          selectedTargetCourse={selectedTargetCourse}
          categories={categories}
          destinationMode={destinationMode}
          setDestinationMode={setDestinationMode}
          targetCourseId={targetCourseId}
          setTargetCourseId={setTargetCourseId}
          manualTitle={manualTitle}
          setManualTitle={setManualTitle}
          manualSubtitle={manualSubtitle}
          setManualSubtitle={setManualSubtitle}
          manualDomain={manualDomain}
          setManualDomain={setManualDomain}
          manualTechnology={manualTechnology}
          setManualTechnology={setManualTechnology}
          manualLevel={manualLevel}
          setManualLevel={setManualLevel}
          splitMode={splitMode}
          setSplitMode={setSplitMode}
          priceFcfa={priceFcfa}
          setPriceFcfa={setPriceFcfa}
          manualChapters={manualChapters}
          setManualChapters={setManualChapters}
          onUpdateManualChapter={updateManualChapter}
          onManualImageUpload={handleManualImageUpload}
          manualSaving={manualSaving}
          onCancel={() => router.push(backHref)}
          onSubmit={handleManualSubmit}
        />
      )}
    </div>
  );
}
