'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  FileText,
  FolderOpen,
  Loader2,
  Play,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import dynamic from 'next/dynamic';
import { VideoSourceInput } from '@/components/admin/VideoSourceInput';
import { ResourceSourceInput } from '@/components/admin/ResourceSourceInput';
import { VideoPlayer } from '@/components/shared/VideoPlayer';

// Éditeur de contenu (gros chunk) : chargé seulement quand une leçon est sélectionnée.
const LessonContentEditor = dynamic(
  () => import('@/components/admin/LessonContentEditor').then((mod) => mod.LessonContentEditor),
  {
    ssr: false,
    loading: () => (
      <div className="rounded-xl border border-border bg-white p-6 text-xs text-muted-foreground">
        Chargement de l’éditeur de contenu…
      </div>
    ),
  }
);
import type { ClientQuiz } from '@/components/providers/AppProvider';
import { validateVideoUrl } from '@/lib/core/video';
import { validateResourceUrl } from '@/lib/core/resource';
import type { LessonContentBlock } from '@/lib/core/lesson-blocks';
import type { Course, Lesson } from '@/lib/core/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { normalizeExternalSandboxUrl } from '@/lib/core/codesandbox-embed';
import { Textarea } from '@/components/ui/textarea';

const PREVIEW_LABELS: Record<string, string> = {
  '1': 'Aperçu public (sans compte)',
  '2': 'Aperçu gratuit (compte)',
  null: 'Premium ou achat',
};

export interface LessonDraftPayload {
  lessonId: string;
  lessonTitle: string;
  lessonType: 'Vidéo' | 'Texte' | 'Quiz';
  lessonDuration: string;
  lessonVideoFileName: string;
  lessonVideoUrl: string;
  lessonVideoSourceType: 'upload' | 'url';
  lessonSummary: string;
  lessonContentMarkdown: string;
  lessonContentBlocks?: LessonContentBlock[] | null;
  lessonCodeLanguage: string;
  lessonCodeSnippet: string;
  lessonSandboxUrl: string;
  lessonKeyTakeaway: string;
  lessonExercise: {
    prompt: string;
    hint: string;
    solutionCode: string;
  } | null;
  lessonQuizId?: string;
  lessonXp: number;
  lessonPreviewRank: string;
}

export type SaveStatus = 'idle' | 'dirty' | 'saving' | 'saved';

interface LessonEditorPanelProps {
  course: Course;
  lesson: Lesson;
  courseQuizzes: ClientQuiz[];
  saveStatus: SaveStatus;
  onSaveStatusChange: (status: SaveStatus) => void;
  onSaveLesson: (payload: LessonDraftPayload, silent?: boolean) => Promise<boolean>;
  onDeleteLesson: (lessonId: string) => Promise<void>;
  onAddResource: (
    lessonId: string,
    resource: {
      title: string;
      fileName: string;
      type: 'pdf' | 'zip' | 'code';
      size: string;
      fileUrl?: string;
      storageId?: string;
      sourceType: 'upload' | 'url';
    }
  ) => Promise<boolean>;
  onDeleteResource: (lessonId: string, resourceId: string) => Promise<void>;
  onOpenQuizTab: (quizId?: string) => void;
  flushRef: React.MutableRefObject<(() => Promise<void>) | null>;
}

export function LessonEditorPanel({
  course,
  lesson,
  courseQuizzes,
  saveStatus,
  onSaveStatusChange,
  onSaveLesson,
  onDeleteLesson,
  onAddResource,
  onDeleteResource,
  onOpenQuizTab,
  flushRef,
}: LessonEditorPanelProps) {
  const [title, setTitle] = useState(lesson.title);
  const [type, setType] = useState<'Vidéo' | 'Texte' | 'Quiz'>(lesson.type);
  const [duration, setDuration] = useState(lesson.duration);
  const [videoFileName, setVideoFileName] = useState(
    lesson.videoFileName ?? `${course.slug}-${lesson.id}.mp4`
  );
  const [videoUrl, setVideoUrl] = useState(lesson.videoUrl ?? '');
  const [videoSourceType, setVideoSourceType] = useState<'upload' | 'url'>(
    lesson.videoSourceType ?? (lesson.videoUrl?.startsWith('/api/videos/') ? 'upload' : 'url')
  );
  const [previewRank, setPreviewRank] = useState<string>(
    lesson.previewRank === null || lesson.previewRank === undefined
      ? 'null'
      : String(lesson.previewRank)
  );
  const [xpReward, setXpReward] = useState<number>(lesson.xpReward ?? 10);
  const [summary, setSummary] = useState(lesson.summary ?? '');
  const [contentMarkdown, setContentMarkdown] = useState(lesson.contentMarkdown ?? '');
  const [contentBlocks, setContentBlocks] = useState<LessonContentBlock[] | undefined>(
    lesson.contentBlocks && lesson.contentBlocks.length > 0 ? lesson.contentBlocks : undefined
  );
  const [codeLanguage, setCodeLanguage] = useState(lesson.codeLanguage ?? 'JSX');
  const [codeSnippet, setCodeSnippet] = useState(lesson.codeSnippet ?? '');
  const [sandboxUrl, setSandboxUrl] = useState(lesson.sandboxUrl ?? '');
  const [keyTakeaway, setKeyTakeaway] = useState(lesson.keyTakeaway ?? '');
  const [exercisePrompt, setExercisePrompt] = useState(lesson.exercise?.prompt ?? '');
  const [exerciseHint, setExerciseHint] = useState(lesson.exercise?.hint ?? '');
  const [exerciseSolution, setExerciseSolution] = useState(lesson.exercise?.solutionCode ?? '');
  const [quizId, setQuizId] = useState(lesson.quizId ?? courseQuizzes[0]?.id ?? '');

  // Collapsible optional sections (collapsed by default when empty)
  const [exerciseOpen, setExerciseOpen] = useState(
    Boolean(lesson.exercise?.prompt?.trim() || lesson.sandboxUrl?.trim())
  );
  const [resourcesOpen, setResourcesOpen] = useState((lesson.resources?.length ?? 0) > 0);
  const [legacyCodeOpen, setLegacyCodeOpen] = useState(false);

  // Modals
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [videoModalOpen, setVideoModalOpen] = useState(false);
  const [videoDraftUrl, setVideoDraftUrl] = useState('');
  const [videoDraftSourceType, setVideoDraftSourceType] = useState<'upload' | 'url'>('upload');
  const [videoDraftName, setVideoDraftName] = useState('');
  const [videoDraftDuration, setVideoDraftDuration] = useState('');

  const [resourceModalOpen, setResourceModalOpen] = useState(false);
  const [resTitle, setResTitle] = useState('');
  const [resFileName, setResFileName] = useState('');
  const [resType, setResType] = useState<'pdf' | 'zip' | 'code'>('pdf');
  const [resSize, setResSize] = useState('420 Ko');
  const [resFileUrl, setResFileUrl] = useState('');
  const [resStorageId, setResStorageId] = useState<string | undefined>(undefined);
  const [resSourceType, setResSourceType] = useState<'upload' | 'url'>('upload');

  const isDirtyRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const buildPayload = useCallback(
    (overrides?: Partial<LessonDraftPayload>): LessonDraftPayload => ({
      lessonId: lesson.id,
      lessonTitle: overrides?.lessonTitle ?? title,
      lessonType: overrides?.lessonType ?? type,
      lessonDuration: overrides?.lessonDuration ?? duration,
      lessonVideoFileName: overrides?.lessonVideoFileName ?? videoFileName,
      lessonVideoUrl: overrides?.lessonVideoUrl ?? videoUrl,
      lessonVideoSourceType: overrides?.lessonVideoSourceType ?? videoSourceType,
      lessonSummary: overrides?.lessonSummary ?? summary,
      lessonContentMarkdown: overrides?.lessonContentMarkdown ?? contentMarkdown,
      lessonContentBlocks:
        overrides?.lessonContentBlocks !== undefined
          ? overrides.lessonContentBlocks
          : contentBlocks ?? null,
      lessonCodeLanguage: overrides?.lessonCodeLanguage ?? codeLanguage,
      lessonCodeSnippet: overrides?.lessonCodeSnippet ?? codeSnippet,
      lessonSandboxUrl: overrides?.lessonSandboxUrl ?? sandboxUrl,
      lessonKeyTakeaway: overrides?.lessonKeyTakeaway ?? keyTakeaway,
      lessonExercise:
        overrides?.lessonExercise !== undefined
          ? overrides.lessonExercise
          : exercisePrompt.trim()
            ? {
                prompt: exercisePrompt.trim(),
                hint: exerciseHint.trim(),
                solutionCode: exerciseSolution,
              }
            : null,
      lessonQuizId:
        (overrides?.lessonType ?? type) === 'Quiz' ? (overrides?.lessonQuizId ?? quizId) : undefined,
      lessonXp: overrides?.lessonXp ?? xpReward,
      lessonPreviewRank: overrides?.lessonPreviewRank ?? previewRank,
    }),
    [
      lesson.id,
      title,
      type,
      duration,
      videoFileName,
      videoUrl,
      videoSourceType,
      summary,
      contentMarkdown,
      contentBlocks,
      codeLanguage,
      codeSnippet,
      sandboxUrl,
      keyTakeaway,
      exercisePrompt,
      exerciseHint,
      exerciseSolution,
      quizId,
      xpReward,
      previewRank,
    ]
  );

  const payloadRef = useRef<LessonDraftPayload>(buildPayload());
  useEffect(() => {
    payloadRef.current = buildPayload();
  }, [buildPayload]);

  const executeSave = useCallback(
    async (silent = true, overrides?: Partial<LessonDraftPayload>) => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      const nextPayload = overrides ? buildPayload(overrides) : payloadRef.current;
      if (!nextPayload.lessonTitle.trim()) return false;
      onSaveStatusChange('saving');
      const ok = await onSaveLesson(nextPayload, silent);
      if (ok) {
        isDirtyRef.current = false;
        onSaveStatusChange('saved');
      } else {
        onSaveStatusChange('dirty');
      }
      return ok;
    },
    [buildPayload, onSaveLesson, onSaveStatusChange]
  );

  const scheduleAutoSave = useCallback(() => {
    isDirtyRef.current = true;
    onSaveStatusChange('dirty');
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      void executeSave(true);
    }, 900);
  }, [executeSave, onSaveStatusChange]);

  // Expose flush so parent can auto-save before switching lessons or tabs
  useEffect(() => {
    flushRef.current = async () => {
      if (isDirtyRef.current) {
        await executeSave(true);
      }
    };
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      flushRef.current = null;
    };
  }, [executeSave, flushRef]);

  const handleResourceSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resTitle.trim() || !resFileName.trim()) return;
    if (resFileUrl.trim() && !validateResourceUrl(resFileUrl)) {
      toast.error('URL du support invalide (HTTP ou HTTPS requis).');
      return;
    }
    const ok = await onAddResource(lesson.id, {
      title: resTitle.trim(),
      fileName: resFileName.trim(),
      type: resType,
      size: resSize.trim() || '450 Ko',
      fileUrl: resFileUrl.trim() || undefined,
      storageId: resStorageId,
      sourceType: resSourceType,
    });
    if (ok) {
      setResTitle('');
      setResFileName('');
      setResFileUrl('');
      setResStorageId(undefined);
      setResType('pdf');
      setResSize('420 Ko');
      setResourceModalOpen(false);
      setResourcesOpen(true);
    }
  };

  const resourceCount = lesson.resources?.length ?? 0;
  const resolvedSandbox = normalizeExternalSandboxUrl(sandboxUrl);
  const hasExercise = Boolean(exercisePrompt.trim() || resolvedSandbox);

  return (
    <div className="space-y-4">
      <Card className="rounded-2xl border border-border ring-0 py-0 shadow-none">
        <CardContent className="p-6 space-y-5">
          {/* Lesson Header */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-border">
            <div className="min-w-0 flex-1">
              <h2 className="text-lg font-extrabold text-foreground truncate">
                {title || 'Leçon sans titre'}
              </h2>
              <div className="flex items-center gap-2 mt-0.5 text-[11px] text-muted-foreground">
                {saveStatus === 'saving' && (
                  <span className="inline-flex items-center gap-1 text-[#B45309] font-semibold">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    Enregistrement…
                  </span>
                )}
                {saveStatus === 'saved' && (
                  <span className="inline-flex items-center gap-1 text-[#1D9A56] font-semibold">
                    <Check className="w-3 h-3" />
                    Enregistré automatiquement
                  </span>
                )}
                {saveStatus === 'dirty' && (
                  <span className="text-muted-foreground">Modifications en attente…</span>
                )}
                {saveStatus === 'idle' && (
                  <span>Auto-sauvegarde active</span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setDeleteConfirmOpen(true)}
                className="px-3 h-8 rounded-xl border-border text-[#D9383A] hover:bg-[#FEECEE] text-xs font-bold gap-1 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Supprimer</span>
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={saveStatus === 'saving'}
                onClick={() => void executeSave(false)}
                className="px-4 h-8 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
              >
                Enregistrer
              </Button>
            </div>
          </div>

          {/* Core Metadata Row */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-6 space-y-1">
              <Label htmlFor="ed-title" className="text-xs font-semibold text-muted-foreground">
                Titre de la leçon
              </Label>
              <Input
                id="ed-title"
                type="text"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  scheduleAutoSave();
                }}
                className="h-9 px-3 rounded-xl border-input text-xs font-semibold"
              />
            </div>

            <div className="sm:col-span-3 space-y-1">
              <Label htmlFor="ed-type" className="text-xs font-semibold text-muted-foreground">
                Type
              </Label>
              <Select
                value={type}
                onValueChange={(value) => {
                  if (value === 'Vidéo' || value === 'Texte' || value === 'Quiz') {
                    setType(value);
                    scheduleAutoSave();
                  }
                }}
              >
                <SelectTrigger
                  id="ed-type"
                  className="w-full !h-9 px-3 rounded-xl border-input bg-white text-xs"
                >
                  <SelectValue>{type}</SelectValue>
                </SelectTrigger>
                <SelectContent className="rounded-xl border-border bg-white">
                  <SelectItem value="Vidéo" className="text-xs">Vidéo</SelectItem>
                  <SelectItem value="Texte" className="text-xs">Texte</SelectItem>
                  <SelectItem value="Quiz" className="text-xs">Quiz</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="sm:col-span-3 space-y-1">
              <Label htmlFor="ed-vis" className="text-xs font-semibold text-muted-foreground">
                Accès
              </Label>
              <Select
                value={previewRank}
                onValueChange={(value) => {
                  if (value !== null) {
                    setPreviewRank(value);
                    scheduleAutoSave();
                  }
                }}
              >
                <SelectTrigger
                  id="ed-vis"
                  className="w-full !h-9 px-3 rounded-xl border-input bg-white text-xs"
                >
                  <SelectValue>{PREVIEW_LABELS[previewRank] ?? 'Premium ou achat'}</SelectValue>
                </SelectTrigger>
                <SelectContent className="rounded-xl border-border bg-white">
                  <SelectItem value="1" className="text-xs">Aperçu public (sans compte)</SelectItem>
                  <SelectItem value="2" className="text-xs">Aperçu gratuit (compte)</SelectItem>
                  <SelectItem value="null" className="text-xs">Premium ou achat</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="space-y-1">
              <Label htmlFor="ed-dur" className="text-xs font-semibold text-muted-foreground">
                Durée
              </Label>
              <Input
                id="ed-dur"
                type="text"
                value={duration}
                onChange={(e) => {
                  setDuration(e.target.value);
                  scheduleAutoSave();
                }}
                placeholder="12:00"
                className="h-9 px-3 rounded-xl border-input text-xs font-mono"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="ed-xp" className="text-xs font-semibold text-muted-foreground">
                Récompense XP
              </Label>
              <Input
                id="ed-xp"
                type="number"
                min={0}
                value={xpReward}
                onChange={(e) => {
                  setXpReward(Number(e.target.value));
                  scheduleAutoSave();
                }}
                className="h-9 px-3 rounded-xl border-input text-xs font-mono"
              />
            </div>
          </div>

          {/* QUIZ TYPE: dedicated clean view */}
          {type === 'Quiz' ? (
            <div className="rounded-xl border border-border bg-background p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label htmlFor="ed-quiz" className="text-xs font-bold text-foreground">
                  Quiz associé à cette étape
                </Label>
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={() => onOpenQuizTab(quizId || undefined)}
                  className="h-7 px-3 rounded-lg border-[#FF5218]/40 bg-[#FFEFE8] text-[#D94312] hover:bg-[#FFE3D6] text-[11px] font-bold gap-1 cursor-pointer"
                >
                  <Sparkles className="w-3 h-3" />
                  <span>Gérer / Générer les quiz du cours</span>
                </Button>
              </div>

              <Select
                value={quizId}
                onValueChange={(v) => {
                  if (v !== null) {
                    setQuizId(v);
                    scheduleAutoSave();
                  }
                }}
              >
                <SelectTrigger
                  id="ed-quiz"
                  className="w-full !h-10 px-3 rounded-xl border-input bg-white text-xs"
                >
                  <SelectValue>
                    {courseQuizzes.find((q) => q.id === quizId)?.title ??
                      (courseQuizzes.length === 0
                        ? 'Aucun quiz créé pour ce cours'
                        : 'Choisir un quiz du cours')}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent className="rounded-xl border-border bg-white">
                  {courseQuizzes.length === 0 ? (
                    <div className="p-2 text-xs text-muted-foreground">
                      Aucun quiz encore créé. Ouvre l&apos;onglet « Quiz du cours » pour en créer ou en générer un avec l&apos;IA.
                    </div>
                  ) : (
                    courseQuizzes.map((q) => (
                      <SelectItem key={q.id} value={q.id} className="text-xs">
                        {q.title} · {q.questions.length} q. ·{' '}
                        {q.isFinalTest ? 'Test final' : q.chapterTitle ?? 'Chapitre'}
                      </SelectItem>
                    ))
                  )}
                </SelectContent>
              </Select>
            </div>
          ) : (
            <>
              {/* VIDEO ASSET BOX */}
              {type === 'Vidéo' && (
                <div className="rounded-xl border border-border p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-9 h-9 rounded-xl bg-[#141413] text-[#FF5218] flex items-center justify-center shrink-0">
                        <Play className="w-4 h-4 fill-current" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-foreground truncate">
                          {videoFileName || 'Aucune vidéo configurée'}
                        </p>
                        <p className="text-[11px] text-[#1D9A56]">
                          {videoUrl
                            ? `${videoSourceType === 'upload' ? 'Fichier importé' : 'Lien vidéo URL'} · ${duration}`
                            : `Aucune source vidéo liée · ${duration}`}
                        </p>
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setVideoDraftUrl(videoUrl);
                        setVideoDraftSourceType(videoSourceType);
                        setVideoDraftName(videoFileName);
                        setVideoDraftDuration(duration);
                        setVideoModalOpen(true);
                      }}
                      className="px-3.5 h-8 rounded-xl border-input text-xs font-bold cursor-pointer"
                    >
                      {videoUrl ? 'Modifier la vidéo' : 'Ajouter une vidéo'}
                    </Button>
                  </div>

                  {videoUrl && (
                    <VideoPlayer
                      videoUrl={videoUrl}
                      title={title || 'Aperçu leçon'}
                      duration={duration}
                      compact
                    />
                  )}
                </div>
              )}

              {/* CONTENT (Summary + Markdown Editor + Key Takeaway) */}
              <div className="space-y-4">
                <div className="space-y-1">
                  <Label htmlFor="ed-sum" className="text-xs font-semibold text-muted-foreground">
                    {type === 'Texte' ? 'Introduction / Résumé' : 'Résumé court de la leçon'}
                  </Label>
                  <Textarea
                    id="ed-sum"
                    rows={2}
                    value={summary}
                    onChange={(e) => {
                      setSummary(e.target.value);
                      scheduleAutoSave();
                    }}
                    placeholder="En 2 phrases, ce que l'élève va maîtriser dans cette leçon…"
                    className="w-full p-3 rounded-xl border-input text-xs text-foreground"
                  />
                </div>

                <LessonContentEditor
                  lessonId={lesson.id}
                  value={contentMarkdown}
                  onChange={(next) => {
                    setContentMarkdown(next);
                    scheduleAutoSave();
                  }}
                  contentBlocks={contentBlocks}
                  onContentBlocksChange={(next) => {
                    setContentBlocks(next);
                    scheduleAutoSave();
                  }}
                  isTextLesson={type === 'Texte'}
                  defaultLanguage={codeLanguage}
                />

                <div className="space-y-1">
                  <Label htmlFor="ed-take" className="text-xs font-semibold text-muted-foreground">
                    À retenir (encadré en fin de leçon, optionnel)
                  </Label>
                  <Input
                    id="ed-take"
                    type="text"
                    value={keyTakeaway}
                    onChange={(e) => {
                      setKeyTakeaway(e.target.value);
                      scheduleAutoSave();
                    }}
                    placeholder="Point clé à mémoriser…"
                    className="h-9 px-3 rounded-xl border-input text-xs"
                  />
                </div>

                {/* Legacy standalone code snippet: only visible if already populated */}
                {codeSnippet.trim() && (
                  <div className="rounded-xl border border-border overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setLegacyCodeOpen((v) => !v)}
                      className="w-full px-3.5 py-2.5 bg-background flex items-center justify-between text-xs font-semibold text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        {legacyCodeOpen ? (
                          <ChevronDown className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5" />
                        )}
                        <span>Extrait de code séparé ({codeLanguage || 'Code'})</span>
                      </span>
                      <Badge variant="secondary" className="text-[10px] bg-white">
                        Existant
                      </Badge>
                    </button>
                    {legacyCodeOpen && (
                      <div className="p-3.5 space-y-2.5 border-t border-border">
                        <Input
                          type="text"
                          value={codeLanguage}
                          onChange={(e) => {
                            setCodeLanguage(e.target.value);
                            scheduleAutoSave();
                          }}
                          placeholder="JSX, TypeScript, SQL..."
                          className="h-8 px-3 rounded-lg border-input text-xs font-mono"
                        />
                        <Textarea
                          rows={3}
                          value={codeSnippet}
                          onChange={(e) => {
                            setCodeSnippet(e.target.value);
                            scheduleAutoSave();
                          }}
                          className="w-full p-3 rounded-xl bg-[#141413] text-white border-[#262522] font-mono text-xs"
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Collapsible Optional Section: Practice Exercise */}
      {type !== 'Quiz' && (
        <Card className="rounded-2xl border border-border ring-0 py-0 shadow-none overflow-hidden">
          <button
            type="button"
            onClick={() => setExerciseOpen((v) => !v)}
            className="w-full px-5 py-3.5 flex items-center justify-between gap-2 text-left hover:bg-background/70 transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              {exerciseOpen ? (
                <ChevronDown className="w-4 h-4 text-muted-foreground" />
              ) : (
                <ChevronRight className="w-4 h-4 text-muted-foreground" />
              )}
              <Code2 className="w-4 h-4 text-[#FF5218]" />
              <span className="text-xs font-extrabold text-foreground">
                Exercice pratique (Bac à sable)
              </span>
            </span>
            <Badge
              variant="secondary"
              className={`rounded px-2 py-0.5 text-[10px] font-bold h-auto ${
                hasExercise
                  ? 'bg-[#EAF7EF] text-[#1D9A56]'
                  : 'bg-muted text-muted-foreground'
              }`}
            >
              {hasExercise ? 'Configuré' : 'Optionnel'}
            </Badge>
          </button>

          {exerciseOpen && (
            <CardContent className="px-5 pb-5 pt-2 border-t border-border space-y-3">
              <div className="space-y-1">
                <Label htmlFor="ed-ex-prompt" className="text-xs font-semibold text-muted-foreground">
                  Consigne de l&apos;exercice
                </Label>
                <Textarea
                  id="ed-ex-prompt"
                  rows={2}
                  value={exercisePrompt}
                  onChange={(e) => {
                    setExercisePrompt(e.target.value);
                    scheduleAutoSave();
                  }}
                  placeholder="Ex. Crée une carte profil centrée avec Tailwind CSS contenant un titre et un bouton…"
                  className="w-full p-3 rounded-xl border-input text-xs text-foreground"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="ed-ex-hint" className="text-xs font-semibold text-muted-foreground">
                    Indice (optionnel)
                  </Label>
                  <Input
                    id="ed-ex-hint"
                    type="text"
                    value={exerciseHint}
                    onChange={(e) => {
                      setExerciseHint(e.target.value);
                      scheduleAutoSave();
                    }}
                    placeholder="Ex. Utilise flex, rounded-2xl et p-6…"
                    className="h-9 px-3 rounded-xl border-input text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="ed-ex-sol" className="text-xs font-semibold text-muted-foreground">
                    Code de correction
                  </Label>
                  <Textarea
                    id="ed-ex-sol"
                    rows={2}
                    value={exerciseSolution}
                    onChange={(e) => {
                      setExerciseSolution(e.target.value);
                      scheduleAutoSave();
                    }}
                    placeholder="Code de la solution affichée dans « Voir la correction »"
                    className="w-full p-2.5 rounded-xl bg-[#141413] text-white border-[#262522] font-mono text-xs placeholder:text-[#6E6B65]"
                  />
                </div>
              </div>
              <div className="space-y-1.5 pt-2 border-t border-border">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="ed-ex-sandbox" className="text-xs font-semibold text-muted-foreground">
                    Environnement CodeSandbox / GitHub (Next.js, Full-Stack — optionnel)
                  </Label>
                  {sandboxUrl.trim() && (
                    <Badge
                      variant="secondary"
                      className={`rounded px-2 py-0.5 text-[10px] font-bold h-auto ${
                        resolvedSandbox
                          ? 'bg-[#EAF7EF] text-[#1D9A56]'
                          : 'bg-[#FEECEE] text-[#D9383A]'
                      }`}
                    >
                      {resolvedSandbox
                        ? `✓ ${resolvedSandbox.label}`
                        : 'URL non reconnue'}
                    </Badge>
                  )}
                </div>
                <Input
                  id="ed-ex-sandbox"
                  type="url"
                  value={sandboxUrl}
                  onChange={(e) => {
                    setSandboxUrl(e.target.value);
                    scheduleAutoSave();
                  }}
                  placeholder="https://codesandbox.io/p/devbox/... ou https://github.com/org/starter-nextjs"
                  className="h-9 px-3 rounded-xl border-input text-xs font-mono"
                />
                <p className="text-[11px] text-[#8C877E]">
                  Accepte un lien CodeSandbox Devbox, un dépôt GitHub starter (converti automatiquement en Devbox) ou StackBlitz.
                </p>
              </div>
            </CardContent>
          )}
        </Card>
      )}

      {/* Collapsible Optional Section: PDF / ZIP / Code Resources */}
      {type !== 'Quiz' && (
        <Card className="rounded-2xl border border-border ring-0 py-0 shadow-none overflow-hidden">
          <button
            type="button"
            onClick={() => setResourcesOpen((v) => !v)}
            className="w-full px-5 py-3.5 flex items-center justify-between gap-2 text-left hover:bg-background/70 transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              {resourcesOpen ? (
                <ChevronDown className="w-4 h-4 text-muted-foreground" />
              ) : (
                <ChevronRight className="w-4 h-4 text-muted-foreground" />
              )}
              <FolderOpen className="w-4 h-4 text-[#FF5218]" />
              <span className="text-xs font-extrabold text-foreground">
                Supports PDF, archives (.zip) &amp; code source
              </span>
            </span>
            <Badge
              variant="secondary"
              className={`rounded px-2 py-0.5 text-[10px] font-bold h-auto tabular-nums ${
                resourceCount > 0
                  ? 'bg-[#FFEFE8] text-[#D94312]'
                  : 'bg-muted text-muted-foreground'
              }`}
            >
              {resourceCount > 0 ? `${resourceCount} fichier(s)` : 'Aucun fichier'}
            </Badge>
          </button>

          {resourcesOpen && (
            <CardContent className="px-5 pb-5 pt-2 border-t border-border space-y-3">
              {resourceCount > 0 && (
                <div className="space-y-2">
                  {(lesson.resources ?? []).map((res) => (
                    <div
                      key={res.id}
                      className="rounded-xl border border-border px-3.5 py-2.5 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <FileText className="w-4 h-4 text-muted-foreground shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-foreground truncate">{res.title}</p>
                          <p className="text-[11px] font-mono text-muted-foreground truncate">
                            {res.fileName} · {res.size}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <Badge
                          variant="secondary"
                          className="px-2 py-0.5 rounded bg-[#FFEFE8] text-[#D94312] text-[10px] font-bold uppercase h-auto"
                        >
                          {res.type === 'code' ? 'CODE' : res.type}
                        </Badge>
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          onClick={() => void onDeleteResource(lesson.id, res.id)}
                          className="px-2.5 h-7 rounded-lg border-input text-xs font-bold cursor-pointer"
                        >
                          Retirer
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setResourceModalOpen(true)}
                className="px-3.5 h-8 rounded-xl border-input text-xs font-bold cursor-pointer gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Ajouter un PDF, ZIP ou code source</span>
              </Button>
              <div className="space-y-1.5 pt-2 border-t border-border">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="ed-ex-sandbox" className="text-xs font-semibold text-muted-foreground">
                    Environnement CodeSandbox / GitHub (Next.js, Full-Stack — optionnel)
                  </Label>
                  {sandboxUrl.trim() && (
                    <Badge
                      variant="secondary"
                      className={`rounded px-2 py-0.5 text-[10px] font-bold h-auto ${
                        resolvedSandbox
                          ? 'bg-[#EAF7EF] text-[#1D9A56]'
                          : 'bg-[#FEECEE] text-[#D9383A]'
                      }`}
                    >
                      {resolvedSandbox
                        ? `✓ ${resolvedSandbox.label}`
                        : 'URL non reconnue'}
                    </Badge>
                  )}
                </div>
                <Input
                  id="ed-ex-sandbox"
                  type="url"
                  value={sandboxUrl}
                  onChange={(e) => {
                    setSandboxUrl(e.target.value);
                    scheduleAutoSave();
                  }}
                  placeholder="https://codesandbox.io/p/devbox/... ou https://github.com/org/starter-nextjs"
                  className="h-9 px-3 rounded-xl border-input text-xs font-mono"
                />
                <p className="text-[11px] text-[#8C877E]">
                  Accepte un lien CodeSandbox Devbox, un dépôt GitHub starter (converti automatiquement en Devbox) ou StackBlitz.
                </p>
              </div>
            </CardContent>
          )}
        </Card>
      )}

      {/* Delete Lesson Dialog */}
      <Dialog open={deleteConfirmOpen} onOpenChange={setDeleteConfirmOpen}>
        <DialogContent className="sm:max-w-md rounded-2xl border border-border bg-white p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-extrabold text-foreground">
              Supprimer cette leçon ?
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              « {lesson.title} » sera retirée du chapitre.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="bg-transparent border-t-0 p-0 m-0 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeleteConfirmOpen(false)}
              className="rounded-xl border-input text-xs font-bold cursor-pointer"
            >
              Annuler
            </Button>
            <Button
              type="button"
              onClick={async () => {
                setDeleteConfirmOpen(false);
                await onDeleteLesson(lesson.id);
              }}
              className="rounded-xl bg-[#D9383A] hover:bg-[#b82b2d] text-white text-xs font-bold cursor-pointer"
            >
              Supprimer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Video Config Dialog */}
      <Dialog open={videoModalOpen} onOpenChange={setVideoModalOpen}>
        <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl border border-border bg-white p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-extrabold text-foreground">
              Configurer la vidéo de la leçon
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Importe un fichier vidéo (MP4, WebM, MOV) ou colle un lien URL (MP4, YouTube, Vimeo, Loom).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <VideoSourceInput
              videoUrl={videoDraftUrl}
              fileName={videoDraftName}
              sourceType={videoDraftSourceType}
              duration={videoDraftDuration || duration}
              previewTitle={title || 'Aperçu de la leçon'}
              onChange={(next) => {
                setVideoDraftUrl(next.videoUrl);
                setVideoDraftSourceType(next.sourceType);
                if (next.fileName) setVideoDraftName(next.fileName);
                if (next.detectedDuration) setVideoDraftDuration(next.detectedDuration);
              }}
              onDurationChange={(dur) => setVideoDraftDuration(dur)}
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="vid-name" className="text-xs font-semibold text-foreground">
                  Libellé du fichier
                </Label>
                <Input
                  id="vid-name"
                  type="text"
                  value={videoDraftName}
                  onChange={(e) => setVideoDraftName(e.target.value)}
                  placeholder="video-lecon.mp4"
                  className="h-9 px-3 rounded-xl border-input text-xs font-mono"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="vid-dur" className="text-xs font-semibold text-foreground">
                  Durée affichée
                </Label>
                <Input
                  id="vid-dur"
                  type="text"
                  value={videoDraftDuration}
                  onChange={(e) => setVideoDraftDuration(e.target.value)}
                  placeholder="14:30"
                  className="h-9 px-3 rounded-xl border-input text-xs font-mono"
                />
              </div>
            </div>
            <DialogFooter className="bg-transparent border-t-0 p-0 m-0 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setVideoModalOpen(false)}
                className="rounded-xl border-input text-xs font-bold cursor-pointer"
              >
                Annuler
              </Button>
              <Button
                type="button"
                onClick={async () => {
                  const trimmedDraftUrl = videoDraftUrl.trim();
                  if (trimmedDraftUrl && !validateVideoUrl(trimmedDraftUrl)) {
                    toast.error('URL vidéo invalide (HTTP ou HTTPS requis).');
                    return;
                  }
                  const nextFileName = videoDraftName.trim() || videoFileName;
                  const nextDuration = videoDraftDuration.trim() || duration;
                  setVideoUrl(trimmedDraftUrl);
                  setVideoSourceType(videoDraftSourceType);
                  setVideoFileName(nextFileName);
                  setDuration(nextDuration);
                  const saved = await executeSave(false, {
                    lessonVideoUrl: trimmedDraftUrl,
                    lessonVideoSourceType: videoDraftSourceType,
                    lessonVideoFileName: nextFileName,
                    lessonDuration: nextDuration,
                  });
                  if (saved) setVideoModalOpen(false);
                }}
                className="rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
              >
                Appliquer et enregistrer
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

      {/* Add Resource Dialog */}
      <Dialog open={resourceModalOpen} onOpenChange={setResourceModalOpen}>
        <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl border border-border bg-white p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-extrabold text-foreground">
              Ajouter un support (PDF, archive .zip ou code source)
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Importe un fichier ou colle un lien URL pour cette leçon.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleResourceSubmit} className="space-y-4">
            <ResourceSourceInput
              fileUrl={resFileUrl}
              fileName={resFileName}
              sourceType={resSourceType}
              onChange={(next) => {
                setResFileUrl(next.fileUrl);
                setResStorageId(next.storageId);
                setResSourceType(next.sourceType);
                if (next.fileName) setResFileName(next.fileName);
                setResType(next.type);
                if (next.sizeLabel) setResSize(next.sizeLabel);
                if (next.suggestedTitle && !resTitle.trim()) {
                  setResTitle(next.suggestedTitle);
                }
              }}
            />
            <div className="space-y-1.5">
              <Label htmlFor="res-title" className="text-xs font-semibold text-foreground">
                Titre affiché
              </Label>
              <Input
                id="res-title"
                type="text"
                required
                value={resTitle}
                onChange={(e) => setResTitle(e.target.value)}
                placeholder="Ex. Fiche mémo Hooks React"
                className="h-9 px-3 rounded-xl border-input text-xs"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="res-file" className="text-xs font-semibold text-foreground">
                Nom du fichier
              </Label>
              <Input
                id="res-file"
                type="text"
                required
                value={resFileName}
                onChange={(e) => setResFileName(e.target.value)}
                placeholder="fiche-hooks-react.pdf"
                className="h-9 px-3 rounded-xl border-input text-xs font-mono"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="res-type" className="text-xs font-semibold text-foreground">
                  Format
                </Label>
                <Select
                  value={resType}
                  onValueChange={(v) => {
                    if (v === 'pdf' || v === 'zip' || v === 'code') setResType(v);
                  }}
                >
                  <SelectTrigger id="res-type" className="w-full !h-9 px-3 rounded-xl border-input bg-white text-xs">
                    <SelectValue>
                      {resType === 'pdf' ? 'PDF' : resType === 'zip' ? 'ZIP (archive)' : 'Code source'}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent className="rounded-xl border-border bg-white">
                    <SelectItem value="pdf" className="text-xs">PDF</SelectItem>
                    <SelectItem value="zip" className="text-xs">ZIP (archive)</SelectItem>
                    <SelectItem value="code" className="text-xs">Code source</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="res-size" className="text-xs font-semibold text-foreground">
                  Taille
                </Label>
                <Input
                  id="res-size"
                  type="text"
                  value={resSize}
                  onChange={(e) => setResSize(e.target.value)}
                  placeholder="420 Ko"
                  className="h-9 px-3 rounded-xl border-input text-xs font-mono"
                />
              </div>
            </div>
            <DialogFooter className="bg-transparent border-t-0 p-0 m-0 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setResourceModalOpen(false)}
                className="rounded-xl border-input text-xs font-bold cursor-pointer"
              >
                Annuler
              </Button>
              <Button
                type="submit"
                className="rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
              >
                Ajouter le support
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
