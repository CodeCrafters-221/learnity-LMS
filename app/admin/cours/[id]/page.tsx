'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { toast } from 'sonner';
import {
  Check,
  ExternalLink,
  FileText,
  GripVertical,
  Loader2,
  Pencil,
  Play,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { AdminShell } from '@/components/layout/AdminShell';
import { VideoSourceInput } from '@/components/admin/VideoSourceInput';
import { ResourceSourceInput } from '@/components/admin/ResourceSourceInput';
import { LessonContentEditor } from '@/components/admin/LessonContentEditor';
import { VideoPlayer } from '@/components/shared/VideoPlayer';
import { type AppState, useAppState } from '@/components/providers/AppProvider';
import { isStaffRole } from '@/lib/core/rbac';
import { validateVideoUrl } from '@/lib/core/video';
import { validateResourceUrl } from '@/lib/core/resource';
import type { Course, CourseFormat, CourseLevel, Lesson, QuizQuestion } from '@/lib/core/types';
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
import { Textarea } from '@/components/ui/textarea';

export default function AdminCourseEditorPage() {
  const params = useParams<{ id: string }>();
  const { state, loading, setStateDirect } = useAppState();

  if (loading && !state) {
    return <div className="p-8 text-sm text-[#6E6B65]">Chargement de l&apos;éditeur…</div>;
  }

  if (state && !isStaffRole(state.user?.role)) {
    return <AdminShell>{null}</AdminShell>;
  }

  const allCourses = [...(state?.courses ?? []), ...(state?.renforcementCourses ?? [])];
  const course = allCourses.find((c) => c.id === params.id || c.slug === params.id);

  if (!course) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] flex items-center justify-center p-6">
        <Card className="max-w-md w-full rounded-2xl border border-[#E8E5DE] ring-0 py-0 shadow-none">
          <CardContent className="p-8 text-center space-y-4">
            <h1 className="text-xl font-extrabold text-[#141413]">Formation introuvable</h1>
            <p className="text-xs text-[#6E6B65]">
              Cette formation n&apos;existe pas ou a été supprimée du catalogue.
            </p>
            <Button
              nativeButton={false}
              render={
                <Link
                  href="/admin/formations"
                  className="px-5 h-10 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold"
                />
              }
            >
              ← Retour au catalogue admin
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <AdminCourseEditorInner
      key={course.id}
      course={course}
      state={state!}
      setStateDirect={setStateDirect}
    />
  );
}

const PREVIEW_LABELS: Record<string, string> = {
  '1': 'Aperçu public (sans compte)',
  '2': 'Aperçu gratuit (compte)',
  null: 'Premium ou achat',
};

function AdminCourseEditorInner({
  course,
  state,
  setStateDirect,
}: {
  course: Course;
  state: AppState;
  setStateDirect: (next: AppState) => void;
}) {
  const allLessons = course.chapters.flatMap((ch) => ch.lessons);
  const initialLesson = allLessons[0] ?? null;

  const courseQuizzes = state.quizzes.filter((q) => q.courseId === course.id);

  const [selectedLessonId, setSelectedLessonId] = useState<string>(initialLesson?.id ?? '');
  const [lessonTitle, setLessonTitle] = useState(initialLesson?.title ?? '');
  const [lessonType, setLessonType] = useState<'Vidéo' | 'Texte' | 'Quiz'>(
    initialLesson?.type ?? 'Vidéo'
  );
  const [lessonDuration, setLessonDuration] = useState(initialLesson?.duration ?? '12:00');
  const [lessonVideoFileName, setLessonVideoFileName] = useState(
    initialLesson?.videoFileName ?? `${course.slug}-intro.mp4`
  );
  const [lessonVideoUrl, setLessonVideoUrl] = useState(initialLesson?.videoUrl ?? '');
  const [lessonVideoSourceType, setLessonVideoSourceType] = useState<'upload' | 'url'>(
    initialLesson?.videoSourceType ??
      (initialLesson?.videoUrl?.startsWith('/api/videos/') ? 'upload' : 'url')
  );
  const [previewRank, setPreviewRank] = useState<string>(
    initialLesson?.previewRank === null || initialLesson?.previewRank === undefined
      ? 'null'
      : String(initialLesson.previewRank)
  );
  const [xpReward, setXpReward] = useState<number>(initialLesson?.xpReward ?? 10);
  const [lessonSummary, setLessonSummary] = useState(initialLesson?.summary ?? '');
  const [lessonContentMarkdown, setLessonContentMarkdown] = useState(
    initialLesson?.contentMarkdown ?? ''
  );
  const [lessonCodeLanguage, setLessonCodeLanguage] = useState(
    initialLesson?.codeLanguage ?? 'JSX'
  );
  const [lessonCodeSnippet, setLessonCodeSnippet] = useState(initialLesson?.codeSnippet ?? '');
  const [lessonKeyTakeaway, setLessonKeyTakeaway] = useState(initialLesson?.keyTakeaway ?? '');
  const [lessonExercisePrompt, setLessonExercisePrompt] = useState(
    initialLesson?.exercise?.prompt ?? ''
  );
  const [lessonExerciseHint, setLessonExerciseHint] = useState(
    initialLesson?.exercise?.hint ?? ''
  );
  const [lessonExerciseSolution, setLessonExerciseSolution] = useState(
    initialLesson?.exercise?.solutionCode ?? ''
  );
  const [lessonQuizId, setLessonQuizId] = useState(
    initialLesson?.quizId ?? courseQuizzes[0]?.id ?? ''
  );

  // Course settings state
  const [courseTitle, setCourseTitle] = useState(course.title);
  const [courseSubtitle, setCourseSubtitle] = useState(course.subtitle);
  const [domain, setDomain] = useState(course.domain);
  const [technology, setTechnology] = useState(course.technology);
  const [level, setLevel] = useState<CourseLevel>(course.level);
  const [tags, setTags] = useState(course.tags.join(', '));
  const [format, setFormat] = useState<CourseFormat>(course.format);
  const [lifetimePrice, setLifetimePrice] = useState<string>(
    String(course.lifetimePriceFcfa || '')
  );
  const [prerequisites, setPrerequisites] = useState(course.prerequisites);
  const [savedNotice, setSavedNotice] = useState('');

  // Modals state
  const [chapterModalOpen, setChapterModalOpen] = useState(false);
  const [newChapterTitle, setNewChapterTitle] = useState('');

  const [renameChapterTarget, setRenameChapterTarget] = useState<{
    id: string;
    title: string;
  } | null>(null);
  const [deleteChapterTarget, setDeleteChapterTarget] = useState<{
    id: string;
    title: string;
  } | null>(null);

  const [addLessonChapterId, setAddLessonChapterId] = useState<string | null>(null);
  const [newLessonTitle, setNewLessonTitle] = useState('');
  const [newLessonType, setNewLessonType] = useState<'Vidéo' | 'Texte' | 'Quiz'>('Vidéo');
  const [newLessonDuration, setNewLessonDuration] = useState('12:00');
  const [newLessonRank, setNewLessonRank] = useState('null');
  const [newLessonSummary, setNewLessonSummary] = useState('');
  const [newLessonVideoUrl, setNewLessonVideoUrl] = useState('');
  const [newLessonVideoFileName, setNewLessonVideoFileName] = useState('');
  const [newLessonVideoSourceType, setNewLessonVideoSourceType] = useState<'upload' | 'url'>('upload');
  const [newLessonQuizId, setNewLessonQuizId] = useState(courseQuizzes[0]?.id ?? '');

  // AI Quiz Studio Generator Modal
  const [aiQuizModalOpen, setAiQuizModalOpen] = useState(false);
  const [aiQuizTitle, setAiQuizTitle] = useState('');
  const [aiQuizChapterId, setAiQuizChapterId] = useState<string>('__all__');
  const [aiQuizCount, setAiQuizCount] = useState('3');
  const [aiQuizFocus, setAiQuizFocus] = useState('');
  const [aiQuizLoading, setAiQuizLoading] = useState(false);
  const [aiQuizSaving, setAiQuizSaving] = useState(false);
  const [aiQuizDraftId, setAiQuizDraftId] = useState<string | null>(null);
  const [aiQuizDraft, setAiQuizDraft] = useState<(QuizQuestion & { verified?: boolean })[]>([]);

  const [deleteLessonConfirm, setDeleteLessonConfirm] = useState(false);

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
  const [resSourceType, setResSourceType] = useState<'upload' | 'url'>('upload');

  const selectedLesson = allLessons.find((l) => l.id === selectedLessonId) ?? null;

  const domainOptions = Array.from(
    new Set([course.domain, ...state.categories.map((c) => c.domain)])
  );
  const techOptions = Array.from(
    new Set([
      technology,
      ...(state.categories.find((c) => c.domain === domain)?.technologies ??
        state.categories.flatMap((c) => c.technologies)),
    ])
  );

  const syncFormFromLesson = (l: Lesson) => {
    setSelectedLessonId(l.id);
    setLessonTitle(l.title);
    setLessonType(l.type);
    setLessonDuration(l.duration);
    setLessonVideoFileName(l.videoFileName ?? `${course.slug}-${l.id}.mp4`);
    setLessonVideoUrl(l.videoUrl ?? '');
    setLessonVideoSourceType(
      l.videoSourceType ?? (l.videoUrl?.startsWith('/api/videos/') ? 'upload' : 'url')
    );
    setPreviewRank(l.previewRank === null || l.previewRank === undefined ? 'null' : String(l.previewRank));
    setXpReward(l.xpReward);
    setLessonSummary(l.summary);
    setLessonContentMarkdown(l.contentMarkdown ?? '');
    setLessonCodeLanguage(l.codeLanguage ?? 'JSX');
    setLessonCodeSnippet(l.codeSnippet ?? '');
    setLessonKeyTakeaway(l.keyTakeaway ?? '');
    setLessonExercisePrompt(l.exercise?.prompt ?? '');
    setLessonExerciseHint(l.exercise?.hint ?? '');
    setLessonExerciseSolution(l.exercise?.solutionCode ?? '');
    setLessonQuizId(l.quizId ?? courseQuizzes[0]?.id ?? '');
  };

  const handleToggleStatus = async () => {
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'toggle_course_status', courseId: course.id }),
    });
    if (res.ok) {
      const data = await res.json();
      setStateDirect(data.state);
      toast.success(
        course.status === 'Publié' ? 'Cours repassé en brouillon.' : 'Cours publié avec succès.'
      );
    }
  };

  const handleSave = async (overrides?: {
    lessonVideoUrl?: string;
    lessonVideoSourceType?: 'upload' | 'url';
    lessonVideoFileName?: string;
    lessonDuration?: string;
  }): Promise<boolean> => {
    const nextVideoUrl =
      overrides?.lessonVideoUrl !== undefined ? overrides.lessonVideoUrl : lessonVideoUrl;
    const nextVideoSourceType =
      overrides?.lessonVideoSourceType ?? lessonVideoSourceType;
    const nextVideoFileName =
      overrides?.lessonVideoFileName !== undefined
        ? overrides.lessonVideoFileName
        : lessonVideoFileName;
    const nextDuration =
      overrides?.lessonDuration !== undefined ? overrides.lessonDuration : lessonDuration;

    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'update_course_settings',
        courseId: course.id,
        title: courseTitle,
        subtitle: courseSubtitle,
        domain,
        technology,
        prerequisites,
        lessonId: selectedLesson ? selectedLessonId : undefined,
        lessonTitle,
        lessonType,
        lessonDuration: nextDuration,
        lessonVideoFileName: nextVideoFileName,
        lessonVideoUrl: nextVideoUrl,
        lessonVideoSourceType: nextVideoSourceType,
        lessonSummary,
        lessonContentMarkdown,
        lessonCodeLanguage,
        lessonCodeSnippet,
        lessonKeyTakeaway,
        lessonExercise: lessonExercisePrompt.trim()
          ? {
              prompt: lessonExercisePrompt.trim(),
              hint: lessonExerciseHint.trim(),
              solutionCode: lessonExerciseSolution,
            }
          : null,
        lessonQuizId: lessonType === 'Quiz' ? lessonQuizId : undefined,
        lessonXp: xpReward,
        lessonPreviewRank: previewRank,
        level,
        tags,
        format,
        lifetimePriceFcfa: Number(lifetimePrice) || 0,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setStateDirect(data.state);
      setSavedNotice('Enregistré avec succès');
      toast.success('Modifications enregistrées.');
      setTimeout(() => setSavedNotice(''), 2500);
      return true;
    } else {
      const err = await res.json().catch(() => null);
      toast.error(err?.error ?? 'Impossible d’enregistrer les modifications.');
      return false;
    }
  };

  const handleAddChapter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newChapterTitle.trim()) return;
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'add_chapter',
        courseId: course.id,
        title: newChapterTitle.trim(),
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setStateDirect(data.state);
      setNewChapterTitle('');
      setChapterModalOpen(false);
      setSavedNotice('Chapitre ajouté');
      toast.success('Chapitre ajouté.');
    } else {
      toast.error('Impossible d’ajouter le chapitre.');
    }
  };

  const handleRenameChapter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renameChapterTarget || !renameChapterTarget.title.trim()) return;
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'update_chapter',
        courseId: course.id,
        chapterId: renameChapterTarget.id,
        title: renameChapterTarget.title.trim(),
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setStateDirect(data.state);
      setRenameChapterTarget(null);
      toast.success('Chapitre renommé.');
    }
  };

  const handleDeleteChapter = async () => {
    if (!deleteChapterTarget) return;
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'delete_chapter',
        courseId: course.id,
        chapterId: deleteChapterTarget.id,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setStateDirect(data.state);
      setDeleteChapterTarget(null);
      toast.success('Chapitre supprimé.');
    }
  };

  const handleAddLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addLessonChapterId || !newLessonTitle.trim()) return;
    if (newLessonType === 'Vidéo' && newLessonVideoUrl.trim() && !validateVideoUrl(newLessonVideoUrl)) {
      toast.error('URL vidéo invalide (HTTP ou HTTPS requis).');
      return;
    }
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'add_lesson',
        courseId: course.id,
        chapterId: addLessonChapterId,
        title: newLessonTitle.trim(),
        type: newLessonType,
        duration: newLessonDuration.trim() || (newLessonType === 'Quiz' ? '5 q.' : '12:00'),
        previewRank: newLessonRank,
        summary: newLessonSummary.trim(),
        videoUrl: newLessonType === 'Vidéo' ? newLessonVideoUrl.trim() : undefined,
        videoFileName: newLessonType === 'Vidéo' ? newLessonVideoFileName.trim() : undefined,
        videoSourceType: newLessonType === 'Vidéo' ? newLessonVideoSourceType : undefined,
        quizId: newLessonType === 'Quiz' ? newLessonQuizId : undefined,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      const nextState = data.state as AppState;
      setStateDirect(nextState);
      setAddLessonChapterId(null);
      setNewLessonTitle('');
      setNewLessonSummary('');
      setNewLessonVideoUrl('');
      setNewLessonVideoFileName('');
      const updatedCourse = [
        ...(nextState.courses ?? []),
        ...(nextState.renforcementCourses ?? []),
      ].find((c) => c.id === course.id);
      const created = updatedCourse?.chapters
        .flatMap((ch) => ch.lessons)
        .find((l) => l.id === data.createdLessonId);
      if (created) syncFormFromLesson(created);
      toast.success('Élément ajouté au programme.');
    } else {
      const err = await res.json().catch(() => null);
      toast.error(err?.error ?? 'Impossible d’ajouter la leçon.');
    }
  };

  const handleDeleteLesson = async () => {
    if (!selectedLesson) return;
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'delete_lesson',
        courseId: course.id,
        lessonId: selectedLesson.id,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      const nextState = data.state as AppState;
      setStateDirect(nextState);
      setDeleteLessonConfirm(false);
      const updatedCourse = [
        ...(nextState.courses ?? []),
        ...(nextState.renforcementCourses ?? []),
      ].find((c) => c.id === course.id);
      const nextFirst = updatedCourse?.chapters.flatMap((ch) => ch.lessons)[0];
      if (nextFirst) {
        syncFormFromLesson(nextFirst);
      } else {
        setSelectedLessonId('');
        setLessonTitle('');
      }
      toast.success('Leçon supprimée.');
    }
  };

  const handleAddResource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLesson || !resTitle.trim() || !resFileName.trim()) return;
    if (resFileUrl.trim() && !validateResourceUrl(resFileUrl)) {
      toast.error('URL du support invalide (HTTP ou HTTPS requis).');
      return;
    }
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'add_lesson_resource',
        courseId: course.id,
        lessonId: selectedLesson.id,
        title: resTitle.trim(),
        fileName: resFileName.trim(),
        type: resType,
        size: resSize.trim() || '450 Ko',
        fileUrl: resFileUrl.trim() || undefined,
        sourceType: resSourceType,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setStateDirect(data.state);
      setResTitle('');
      setResFileName('');
      setResFileUrl('');
      setResType('pdf');
      setResSize('420 Ko');
      setResourceModalOpen(false);
      toast.success('Support ajouté à la leçon.');
    } else {
      const err = await res.json().catch(() => null);
      toast.error(err?.error ?? 'Impossible d’ajouter ce support.');
    }
  };

  const handleDeleteResource = async (resourceId: string) => {
    if (!selectedLesson) return;
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'delete_lesson_resource',
        courseId: course.id,
        lessonId: selectedLesson.id,
        resourceId,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setStateDirect(data.state);
      toast.info('Support retiré.');
    }
  };

  const openAiQuizModal = () => {
    const chId = selectedLesson?.chapterId ?? course.chapters[0]?.id ?? '__all__';
    const matchedCh = course.chapters.find((c) => c.id === chId);
    setAiQuizChapterId(chId);
    setAiQuizTitle(
      matchedCh ? `Quiz · ${matchedCh.title}` : `Test final · ${course.technology}`
    );
    setAiQuizFocus('');
    setAiQuizDraftId(null);
    setAiQuizDraft([]);
    setAiQuizModalOpen(true);
  };

  const handleGenerateAiQuiz = async () => {
    setAiQuizLoading(true);
    try {
      const res = await fetch('/api/admin/ai-quiz', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          courseId: course.id,
          chapterId: aiQuizChapterId,
          count: Number(aiQuizCount) || 3,
          focus: aiQuizFocus,
          createQuizTitle: aiQuizTitle.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(data?.error ?? "Impossible de générer ce quiz avec l'IA.");
        return;
      }
      if (data.state) setStateDirect(data.state);
      setAiQuizDraftId(data?.draft?.id ?? null);
      setAiQuizDraft(
        Array.isArray(data?.questions)
          ? data.questions.map((q: QuizQuestion & { verified?: boolean }) => ({
              ...q,
              verified: Boolean(q.verified),
            }))
          : []
      );
      toast.success('Brouillon généré : coche les questions vérifiées avant publication.');
    } finally {
      setAiQuizLoading(false);
    }
  };

  const handleToggleDraftQuestionVerified = async (questionId: string, verified: boolean) => {
    setAiQuizDraft((prev) =>
      prev.map((q) => (q.id === questionId ? { ...q, verified } : q))
    );
    if (!aiQuizDraftId) return;
    const res = await fetch('/api/admin/ai-quiz', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'verify_question',
        draftId: aiQuizDraftId,
        questionId,
        verified,
      }),
    });
    const data = await res.json().catch(() => null);
    if (res.ok && data?.state) {
      setStateDirect(data.state);
    }
  };

  const handleSaveAiQuiz = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiQuizTitle.trim()) return;
    const verifiedQuestions = aiQuizDraft.filter((q) => q.verified);
    if (aiQuizDraft.length > 0 && verifiedQuestions.length === 0) {
      toast.error('Validation humaine requise : coche au moins une question vérifiée.');
      return;
    }

    setAiQuizSaving(true);
    try {
      if (aiQuizDraftId && aiQuizDraft.length > 0) {
        const res = await fetch('/api/admin/ai-quiz', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'publish_draft',
            draftId: aiQuizDraftId,
            title: aiQuizTitle.trim(),
          }),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          toast.error(data?.error ?? 'Publication impossible.');
          return;
        }
        setStateDirect(data.state);
        if (data.publishedQuizId) {
          setLessonQuizId(data.publishedQuizId);
          setNewLessonQuizId(data.publishedQuizId);
        }
        setAiQuizModalOpen(false);
        setAiQuizDraft([]);
        setAiQuizDraftId(null);
        toast.success('Quiz vérifié et publié pour cette formation.');
        return;
      }

      const res = await fetch('/api/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create_quiz',
          title: aiQuizTitle.trim(),
          courseId: course.id,
          chapterId: aiQuizChapterId,
          isFinalTest: aiQuizChapterId === '__all__',
          xpReward: aiQuizChapterId === '__all__' ? 100 : 50,
          questions: [],
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(data?.error ?? 'Impossible de créer ce quiz.');
        return;
      }
      setStateDirect(data.state);
      if (data.createdQuizId) {
        setLessonQuizId(data.createdQuizId);
        setNewLessonQuizId(data.createdQuizId);
      }
      setAiQuizModalOpen(false);
      setAiQuizDraft([]);
      toast.success('Quiz créé et rattaché à cette formation.');
    } finally {
      setAiQuizSaving(false);
    }
  };

  const hasPublicPreview = allLessons.some((l) => l.previewRank === 1);
  const hasQuiz = allLessons.some((l) => l.type === 'Quiz');
  const hasPrice = Number(lifetimePrice) > 0;

  return (
    <div className="min-h-screen bg-[#FAF8F5] flex flex-col">
      {/* Dark Studio Top Bar */}
      <header className="bg-[#141413] text-white px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 sm:gap-4 min-w-0">
          <Button
            nativeButton={false}
            render={
              <Link
                href={course.kind === 'reinforcement' ? '/admin/renforcement' : '/admin/formations'}
                className="px-3.5 h-8 rounded-xl bg-[#262522] hover:bg-[#35332F] text-white text-xs font-bold whitespace-nowrap"
              />
            }
          >
            ← Formations
          </Button>
          <div className="min-w-0">
            <h1 className="text-sm font-extrabold truncate">{courseTitle}</h1>
            <p className="text-[11px] text-[#9C978F] truncate">
              {savedNotice || `${course.chapters.length} chapitres · ${allLessons.length} éléments`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <Button
            nativeButton={false}
            variant="ghost"
            render={
              <Link
                href={
                  course.kind === 'reinforcement' && course.ueCode
                    ? `/renforcement/ue/${course.ueCode}`
                    : `/cours/${course.slug}`
                }
                className="hidden sm:inline-flex items-center gap-1.5 px-3 h-8 rounded-xl text-[#D8D4CC] hover:text-white hover:bg-[#262522] text-xs font-semibold"
              />
            }
          >
            <span>Fiche publique</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </Button>
          <Badge
            variant="secondary"
            className={`px-2.5 py-1 rounded text-[11px] font-bold h-auto ${
              course.status === 'Publié'
                ? 'bg-[#163423] text-[#34D399]'
                : 'bg-[#262522] text-[#A6A199]'
            }`}
          >
            {course.status}
          </Badge>
          {course.kind === 'training' && (
            <Button
              type="button"
              onClick={handleToggleStatus}
              className="px-4 h-9 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold whitespace-nowrap cursor-pointer"
            >
              {course.status === 'Publié' ? 'Repasser en brouillon' : 'Publier le cours'}
            </Button>
          )}
        </div>
      </header>

      {/* 3-Column Course Studio */}
      <div className="flex-1 max-w-[1340px] w-full mx-auto px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Structure Column */}
        <aside className="lg:col-span-3">
          <Card className="rounded-2xl border border-[#E8E5DE] ring-0 py-0 shadow-none">
            <CardContent className="p-4 space-y-5">
              <div className="flex items-center justify-between">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#6E6B65]">
                  STRUCTURE ({course.chapters.length})
                </p>
              </div>

              {course.chapters.length === 0 ? (
                <p className="text-xs text-[#6E6B65] py-2">
                  Aucun chapitre pour le moment. Commence par en ajouter un ci-dessous.
                </p>
              ) : (
                course.chapters.map((ch) => (
                  <div key={ch.id} className="space-y-2">
                    <div className="flex items-center justify-between gap-1 text-xs font-extrabold text-[#141413]">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <GripVertical className="w-3.5 h-3.5 text-[#BDB8AF] shrink-0" />
                        <span className="truncate">
                          {String(ch.order).padStart(2, '0')} · {ch.title}
                        </span>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          onClick={() => setRenameChapterTarget({ id: ch.id, title: ch.title })}
                          aria-label={`Renommer ${ch.title}`}
                          className="h-6 w-6 rounded text-[#6E6B65] hover:text-[#141413] cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          onClick={() => setDeleteChapterTarget({ id: ch.id, title: ch.title })}
                          aria-label={`Supprimer ${ch.title}`}
                          className="h-6 w-6 rounded text-[#D9383A] hover:bg-[#FEECEE] cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </Button>
                      </div>
                    </div>

                    <div className="space-y-1.5 pl-1">
                      {ch.lessons.map((l) => {
                        const active = l.id === selectedLessonId;
                        return (
                          <button
                            key={l.id}
                            type="button"
                            onClick={() => syncFormFromLesson(l)}
                            className={`w-full px-2.5 py-2 rounded-xl border text-left flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer ${
                              active
                                ? 'bg-[#FFEFE8] border-[#FF5218] font-bold text-[#141413]'
                                : 'bg-white border-transparent hover:bg-[#FAF8F5] text-[#3D3B37]'
                            }`}
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <span className="px-1.5 py-0.5 rounded bg-[#F1EFEA] text-[10px] font-semibold text-[#6E6B65] shrink-0">
                                {l.type}
                              </span>
                              <span className="truncate">{l.title}</span>
                            </span>
                            {l.previewRank === 1 && (
                              <span className="text-[10px] font-bold text-[#1D9A56] shrink-0">
                                Public
                              </span>
                            )}
                            {(l.previewRank === 2 || l.previewRank === 3) && (
                              <span className="text-[10px] font-bold text-[#1D9A56] shrink-0">
                                Gratuit
                              </span>
                            )}
                          </button>
                        );
                      })}
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => {
                          setAddLessonChapterId(ch.id);
                          setNewLessonType('Vidéo');
                          setNewLessonDuration('12:00');
                          setNewLessonRank('null');
                        }}
                        className="w-full h-8 rounded-xl border-dashed border-[#D8D4CC] text-xs font-semibold text-[#6E6B65] hover:border-[#141413] hover:bg-white cursor-pointer"
                      >
                        + Leçon ou quiz
                      </Button>
                    </div>
                  </div>
                ))
              )}

              <Button
                type="button"
                variant="outline"
                onClick={() => setChapterModalOpen(true)}
                className="w-full h-9 rounded-xl border-dashed border-[#D8D4CC] text-xs font-bold text-[#141413] hover:border-[#141413] hover:bg-white cursor-pointer"
              >
                + Chapitre
              </Button>
            </CardContent>
          </Card>
        </aside>

        {/* Center Lesson Content Editor */}
        <section className="lg:col-span-6 space-y-5">
          {!selectedLesson ? (
            <Card className="rounded-2xl border border-[#E8E5DE] ring-0 py-0 shadow-none">
              <CardContent className="p-8 text-center space-y-3">
                <p className="text-sm font-bold text-[#141413]">
                  Aucune leçon sélectionnée dans ce chapitre
                </p>
                <p className="text-xs text-[#6E6B65]">
                  Ajoute une leçon vidéo, texte ou quiz depuis la colonne Structure à gauche, ou clique sur Enregistrer pour sauvegarder les réglages du cours.
                </p>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => void handleSave()}
                  className="px-4 h-9 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
                >
                  Enregistrer les réglages du cours
                </Button>
              </CardContent>
            </Card>
          ) : (
            <>
              <Card className="rounded-2xl border border-[#E8E5DE] ring-0 py-0 shadow-none">
                <CardContent className="p-6 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-xl font-extrabold text-[#141413] truncate">
                      {lessonTitle || 'Sans titre'}
                    </h2>
                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setDeleteLessonConfirm(true)}
                        className="px-3 h-9 rounded-xl border-[#E8E5DE] text-[#D9383A] hover:bg-[#FEECEE] text-xs font-bold cursor-pointer"
                      >
                        Supprimer
                      </Button>
                      <Button
                        type="button"
                        onClick={() => void handleSave()}
                        className="px-4 h-9 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
                      >
                        Enregistrer
                      </Button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <Label htmlFor="ed-title" className="text-xs font-semibold text-[#6E6B65]">
                        Titre de la leçon
                      </Label>
                      <Input
                        id="ed-title"
                        type="text"
                        value={lessonTitle}
                        onChange={(e) => setLessonTitle(e.target.value)}
                        className="h-10 px-3 rounded-xl border-[#D8D4CC] text-xs font-medium"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="ed-type" className="text-xs font-semibold text-[#6E6B65]">
                        Type
                      </Label>
                      <Select
                        value={lessonType}
                        onValueChange={(value) => {
                          if (value === 'Vidéo' || value === 'Texte' || value === 'Quiz') {
                            setLessonType(value);
                          }
                        }}
                      >
                        <SelectTrigger
                          id="ed-type"
                          className="w-full !h-10 px-3 rounded-xl border-[#D8D4CC] bg-white text-xs"
                        >
                          <SelectValue>{lessonType}</SelectValue>
                        </SelectTrigger>
                        <SelectContent className="rounded-xl border-[#E8E5DE] bg-white">
                          <SelectItem value="Vidéo" className="text-xs">
                            Vidéo
                          </SelectItem>
                          <SelectItem value="Texte" className="text-xs">
                            Texte
                          </SelectItem>
                          <SelectItem value="Quiz" className="text-xs">
                            Quiz
                          </SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="ed-vis" className="text-xs font-semibold text-[#6E6B65]">
                        Visibilité
                      </Label>
                      <Select
                        value={previewRank}
                        onValueChange={(value) => {
                          if (value !== null) setPreviewRank(value);
                        }}
                      >
                        <SelectTrigger
                          id="ed-vis"
                          className="w-full !h-10 px-3 rounded-xl border-[#D8D4CC] bg-white text-xs"
                        >
                          <SelectValue>{PREVIEW_LABELS[previewRank] ?? 'Premium ou achat'}</SelectValue>
                        </SelectTrigger>
                        <SelectContent className="rounded-xl border-[#E8E5DE] bg-white">
                          <SelectItem value="1" className="text-xs">
                            Aperçu public (sans compte)
                          </SelectItem>
                          <SelectItem value="2" className="text-xs">
                            Aperçu gratuit (compte)
                          </SelectItem>
                          <SelectItem value="null" className="text-xs">
                            Premium ou achat
                          </SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <Label htmlFor="ed-dur" className="text-xs font-semibold text-[#6E6B65]">
                        Durée / format
                      </Label>
                      <Input
                        id="ed-dur"
                        type="text"
                        value={lessonDuration}
                        onChange={(e) => setLessonDuration(e.target.value)}
                        placeholder="16:20"
                        className="h-10 px-3 rounded-xl border-[#D8D4CC] text-xs font-mono"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="ed-xp" className="text-xs font-semibold text-[#6E6B65]">
                        XP à la fin
                      </Label>
                      <Input
                        id="ed-xp"
                        type="number"
                        value={xpReward}
                        onChange={(e) => setXpReward(Number(e.target.value))}
                        className="h-10 px-3 rounded-xl border-[#D8D4CC] text-xs font-mono"
                      />
                    </div>
                    {lessonType === 'Quiz' && (
                      <div className="space-y-2 sm:col-span-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <Label htmlFor="ed-quiz" className="text-xs font-semibold text-[#6E6B65]">
                            Quiz associé (uniquement ceux de cette formation)
                          </Label>
                          <div className="flex items-center gap-2">
                            {lessonQuizId && (
                              <Link
                                href={`/admin/gestion?tab=quiz&quizId=${encodeURIComponent(lessonQuizId)}`}
                                className="text-[11px] font-bold text-[#6E6B65] hover:text-[#141413] underline underline-offset-4"
                              >
                                Éditer les questions
                              </Link>
                            )}
                            <Button
                              type="button"
                              variant="outline"
                              size="xs"
                              onClick={openAiQuizModal}
                              className="h-7 px-2.5 rounded-lg border-[#FF5218]/40 bg-[#FFEFE8] text-[#D94312] hover:bg-[#FFE3D6] text-[11px] font-bold gap-1 cursor-pointer"
                            >
                              <Sparkles className="w-3 h-3" />
                              <span>Créer / Générer avec l&apos;IA</span>
                            </Button>
                          </div>
                        </div>
                        <Select
                          value={lessonQuizId}
                          onValueChange={(v) => {
                            if (v !== null) setLessonQuizId(v);
                          }}
                        >
                          <SelectTrigger
                            id="ed-quiz"
                            className="w-full !h-10 px-3 rounded-xl border-[#D8D4CC] bg-white text-xs"
                          >
                            <SelectValue>
                              {courseQuizzes.find((q) => q.id === lessonQuizId)?.title ??
                                (courseQuizzes.length === 0
                                  ? 'Aucun quiz créé pour ce cours'
                                  : 'Choisir un quiz du cours')}
                            </SelectValue>
                          </SelectTrigger>
                          <SelectContent className="rounded-xl border-[#E8E5DE] bg-white">
                            {courseQuizzes.length === 0 ? (
                              <div className="p-2 text-xs text-[#6E6B65]">
                                Aucun quiz lié à ce cours. Clique sur « Créer / Générer avec l&apos;IA ».
                              </div>
                            ) : (
                              courseQuizzes.map((q) => (
                                <SelectItem key={q.id} value={q.id} className="text-xs">
                                  {q.title} ·{' '}
                                  {q.isFinalTest
                                    ? 'Test final'
                                    : q.chapterTitle ?? 'Chapitre'}
                                </SelectItem>
                              ))
                            )}
                          </SelectContent>
                        </Select>
                      </div>
                    )}
                  </div>

                  {/* Video Asset Box */}
                  {lessonType === 'Vidéo' && (
                    <div className="rounded-xl border border-[#E8E5DE] p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-10 h-10 rounded-xl bg-[#141413] text-[#FF5218] flex items-center justify-center shrink-0">
                            <Play className="w-4 h-4 fill-current" />
                          </span>
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-[#141413] truncate">
                              {lessonVideoFileName || 'Aucune vidéo configurée'}
                            </p>
                            <p className="text-[11px] text-[#1D9A56]">
                              {lessonVideoUrl
                                ? `${lessonVideoSourceType === 'upload' ? 'Fichier importé' : 'Lien vidéo URL'} · ${lessonDuration}`
                                : `Aperçu studio · ${lessonDuration}`}
                            </p>
                          </div>
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setVideoDraftUrl(lessonVideoUrl);
                            setVideoDraftSourceType(lessonVideoSourceType);
                            setVideoDraftName(lessonVideoFileName);
                            setVideoDraftDuration(lessonDuration);
                            setVideoModalOpen(true);
                          }}
                          className="px-3.5 h-9 rounded-xl border-[#D8D4CC] text-xs font-bold cursor-pointer"
                        >
                          {lessonVideoUrl ? 'Modifier la vidéo' : 'Ajouter une vidéo'}
                        </Button>
                      </div>

                      {lessonVideoUrl && (
                        <VideoPlayer
                          videoUrl={lessonVideoUrl}
                          title={lessonTitle || 'Aperçu leçon'}
                          duration={lessonDuration}
                          compact
                        />
                      )}
                    </div>
                  )}

                  {lessonType === 'Texte' && (
                    <div className="p-3.5 rounded-xl bg-[#FAF8F5] border border-[#E8E5DE] flex items-start gap-3">
                      <span className="w-8 h-8 rounded-lg bg-[#FFEFE8] text-[#FF5218] flex items-center justify-center shrink-0">
                        <FileText className="w-4 h-4" />
                      </span>
                      <div className="space-y-0.5">
                        <p className="text-xs font-bold text-[#141413]">
                          Leçon écrite (sans vidéo)
                        </p>
                        <p className="text-[11px] text-[#6E6B65]">
                          Rédige l&apos;introduction dans le résumé, puis structure le cours complet
                          ci-dessous avec des sections et autant de blocs de code que nécessaire.
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Rich Text & Code */}
                  <div className="space-y-3">
                    <Label htmlFor="ed-sum" className="text-xs font-semibold text-[#6E6B65]">
                      {lessonType === 'Texte'
                        ? 'Introduction / Résumé de la leçon'
                        : 'Résumé de la leçon'}
                    </Label>
                    <Textarea
                      id="ed-sum"
                      rows={3}
                      value={lessonSummary}
                      onChange={(e) => setLessonSummary(e.target.value)}
                      className="w-full p-3.5 rounded-xl border-[#D8D4CC] text-sm text-[#141413]"
                    />

                    <LessonContentEditor
                      value={lessonContentMarkdown}
                      onChange={setLessonContentMarkdown}
                      isTextLesson={lessonType === 'Texte'}
                      defaultLanguage={lessonCodeLanguage}
                    />

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="space-y-1">
                        <Label htmlFor="ed-lang" className="text-xs font-semibold text-[#6E6B65]">
                          Langage du bloc de code
                        </Label>
                        <Input
                          id="ed-lang"
                          type="text"
                          value={lessonCodeLanguage}
                          onChange={(e) => setLessonCodeLanguage(e.target.value)}
                          placeholder="JSX, TypeScript, SQL..."
                          className="h-9 px-3 rounded-xl border-[#D8D4CC] text-xs font-mono"
                        />
                      </div>
                      <div className="sm:col-span-2 space-y-1">
                        <Label htmlFor="ed-take" className="text-xs font-semibold text-[#6E6B65]">
                          À retenir (encadré)
                        </Label>
                        <Input
                          id="ed-take"
                          type="text"
                          value={lessonKeyTakeaway}
                          onChange={(e) => setLessonKeyTakeaway(e.target.value)}
                          placeholder="Point clé à mémoriser..."
                          className="h-9 px-3 rounded-xl border-[#D8D4CC] text-xs"
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <Label htmlFor="ed-code" className="text-xs font-semibold text-[#6E6B65]">
                        Bloc de code ({lessonCodeLanguage || 'Code'})
                      </Label>
                      <Textarea
                        id="ed-code"
                        rows={3}
                        value={lessonCodeSnippet}
                        onChange={(e) => setLessonCodeSnippet(e.target.value)}
                        placeholder="Ex. const [count, setCount] = useState(0);"
                        className="w-full p-3.5 rounded-xl bg-[#141413] text-white border-[#262522] font-mono text-xs placeholder:text-[#6E6B65]"
                      />
                    </div>

                    {/* Exercice pratique (Bac à sable HTML/CSS/Tailwind/JS) */}
                    <div className="pt-3 border-t border-[#E8E5DE] space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <p className="text-xs font-bold text-[#141413]">
                            Exercice pratique (Bac à sable HTML / CSS / Tailwind / JS)
                          </p>
                          <p className="text-[11px] text-[#6E6B65]">
                            Si une consigne est renseignée, l&apos;élève aura automatiquement un
                            éditeur interactif + aperçu en direct sous la leçon.
                          </p>
                        </div>
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="ed-ex-prompt" className="text-xs font-semibold text-[#6E6B65]">
                          Consigne de l&apos;exercice
                        </Label>
                        <Textarea
                          id="ed-ex-prompt"
                          rows={2}
                          value={lessonExercisePrompt}
                          onChange={(e) => setLessonExercisePrompt(e.target.value)}
                          placeholder="Ex. Crée une carte profil centrée avec Tailwind CSS contenant un titre, une description et un bouton..."
                          className="w-full p-3 rounded-xl border-[#D8D4CC] text-xs text-[#141413]"
                        />
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <Label htmlFor="ed-ex-hint" className="text-xs font-semibold text-[#6E6B65]">
                            Indice (optionnel)
                          </Label>
                          <Input
                            id="ed-ex-hint"
                            type="text"
                            value={lessonExerciseHint}
                            onChange={(e) => setLessonExerciseHint(e.target.value)}
                            placeholder="Ex. Utilise flex, rounded-2xl et p-6..."
                            className="h-9 px-3 rounded-xl border-[#D8D4CC] text-xs"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor="ed-ex-sol" className="text-xs font-semibold text-[#6E6B65]">
                            Code de correction
                          </Label>
                          <Textarea
                            id="ed-ex-sol"
                            rows={2}
                            value={lessonExerciseSolution}
                            onChange={(e) => setLessonExerciseSolution(e.target.value)}
                            placeholder="Code de la solution affichée quand l'élève clique sur Voir la correction"
                            className="w-full p-2.5 rounded-xl bg-[#141413] text-white border-[#262522] font-mono text-xs placeholder:text-[#6E6B65]"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Supports PDF, ZIP & Code Card */}
              <Card className="rounded-2xl border border-[#E8E5DE] ring-0 py-0 shadow-none">
                <CardContent className="p-6 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-base font-extrabold text-[#141413]">
                      Supports PDF, archives (.zip) &amp; code source
                    </h3>
                    <span className="text-xs text-[#6E6B65] tabular-nums">
                      {(selectedLesson.resources ?? []).length} fichier(s)
                    </span>
                  </div>

                  {(selectedLesson.resources ?? []).length === 0 ? (
                    <p className="text-xs text-[#6E6B65] py-2">
                      Aucun support attaché à cette leçon.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {(selectedLesson.resources ?? []).map((res) => (
                        <div
                          key={res.id}
                          className="rounded-xl border border-[#E8E5DE] px-4 py-3 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <FileText className="w-4 h-4 text-[#6E6B65] shrink-0" />
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-[#141413] truncate">
                                {res.title}
                              </p>
                              <p className="text-[11px] font-mono text-[#6E6B65] truncate">
                                {res.fileName} · {res.size}
                                {res.fileUrl
                                  ? ` · ${res.sourceType === 'upload' ? 'Fichier importé' : 'URL externe'}`
                                  : ' · Fiche générée'}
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
                              onClick={() => handleDeleteResource(res.id)}
                              className="px-3 h-7 rounded-lg border-[#D8D4CC] text-xs font-bold cursor-pointer"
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
                    onClick={() => setResourceModalOpen(true)}
                    className="px-4 h-9 rounded-xl border-[#D8D4CC] text-xs font-bold cursor-pointer gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Ajouter un PDF, ZIP ou code source</span>
                  </Button>
                </CardContent>
              </Card>
            </>
          )}
        </section>

        {/* Right Course Settings & Checklist */}
        <aside className="lg:col-span-3 space-y-5">
          <Card className="rounded-2xl border border-[#E8E5DE] ring-0 py-0 shadow-none">
            <CardContent className="p-5 space-y-3.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#6E6B65]">
                RÉGLAGES DU COURS
              </p>

              <div className="space-y-1">
                <Label htmlFor="set-title" className="text-xs font-semibold text-[#141413]">
                  Titre du cours
                </Label>
                <Input
                  id="set-title"
                  type="text"
                  value={courseTitle}
                  onChange={(e) => setCourseTitle(e.target.value)}
                  className="h-9 px-3 rounded-xl border-[#D8D4CC] text-xs font-semibold"
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="set-sub" className="text-xs font-semibold text-[#141413]">
                  Sous-titre
                </Label>
                <Textarea
                  id="set-sub"
                  rows={2}
                  value={courseSubtitle}
                  onChange={(e) => setCourseSubtitle(e.target.value)}
                  className="p-2.5 rounded-xl border-[#D8D4CC] text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="set-dom" className="text-xs font-semibold text-[#141413]">
                  Domaine
                </Label>
                <Select
                  value={domain}
                  onValueChange={(value) => {
                    if (value !== null) {
                      setDomain(value);
                      const matchedTechs =
                        state.categories.find((c) => c.domain === value)?.technologies ?? [];
                      if (matchedTechs.length > 0 && !matchedTechs.includes(technology)) {
                        setTechnology(matchedTechs[0]);
                      }
                    }
                  }}
                >
                  <SelectTrigger
                    id="set-dom"
                    className="w-full !h-9 px-3 rounded-xl border-[#D8D4CC] bg-white text-xs"
                  >
                    <SelectValue>{domain}</SelectValue>
                  </SelectTrigger>
                  <SelectContent className="rounded-xl border-[#E8E5DE] bg-white">
                    {domainOptions.map((dom) => (
                      <SelectItem key={dom} value={dom} className="text-xs">
                        {dom}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label htmlFor="set-tech" className="text-xs font-semibold text-[#141413]">
                  Technologie
                </Label>
                <Select
                  value={technology}
                  onValueChange={(value) => {
                    if (value !== null) setTechnology(value);
                  }}
                >
                  <SelectTrigger
                    id="set-tech"
                    className="w-full !h-9 px-3 rounded-xl border-[#D8D4CC] bg-white text-xs"
                  >
                    <SelectValue>{technology}</SelectValue>
                  </SelectTrigger>
                  <SelectContent className="rounded-xl border-[#E8E5DE] bg-white">
                    {techOptions.map((t) => (
                      <SelectItem key={t} value={t} className="text-xs">
                        {t}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <Label htmlFor="set-lvl" className="text-xs font-semibold text-[#141413]">
                    Niveau
                  </Label>
                  <Select
                    value={level}
                    onValueChange={(value) => {
                      if (value === 'Débutant' || value === 'Intermédiaire' || value === 'Avancé') {
                        setLevel(value);
                      }
                    }}
                  >
                    <SelectTrigger
                      id="set-lvl"
                      className="w-full !h-9 px-2.5 rounded-xl border-[#D8D4CC] bg-white text-xs"
                    >
                      <SelectValue>{level}</SelectValue>
                    </SelectTrigger>
                    <SelectContent className="rounded-xl border-[#E8E5DE] bg-white">
                      <SelectItem value="Débutant" className="text-xs">Débutant</SelectItem>
                      <SelectItem value="Intermédiaire" className="text-xs">Intermédiaire</SelectItem>
                      <SelectItem value="Avancé" className="text-xs">Avancé</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label htmlFor="set-fmt" className="text-xs font-semibold text-[#141413]">
                    Format
                  </Label>
                  <Select
                    value={format}
                    onValueChange={(value) => {
                      if (value === 'Vidéo' || value === 'Texte') setFormat(value);
                    }}
                  >
                    <SelectTrigger
                      id="set-fmt"
                      className="w-full !h-9 px-2.5 rounded-xl border-[#D8D4CC] bg-white text-xs"
                    >
                      <SelectValue>{format}</SelectValue>
                    </SelectTrigger>
                    <SelectContent className="rounded-xl border-[#E8E5DE] bg-white">
                      <SelectItem value="Vidéo" className="text-xs">Vidéo</SelectItem>
                      <SelectItem value="Texte" className="text-xs">Texte</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-1">
                <Label htmlFor="set-tags" className="text-xs font-semibold text-[#141413]">
                  Tags
                </Label>
                <Input
                  id="set-tags"
                  type="text"
                  value={tags}
                  onChange={(e) => setTags(e.target.value)}
                  className="h-9 px-3 rounded-xl border-[#D8D4CC] text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="set-pre" className="text-xs font-semibold text-[#141413]">
                  Prérequis
                </Label>
                <Input
                  id="set-pre"
                  type="text"
                  value={prerequisites}
                  onChange={(e) => setPrerequisites(e.target.value)}
                  className="h-9 px-3 rounded-xl border-[#D8D4CC] text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="set-price" className="text-xs font-semibold text-[#141413]">
                  Prix d&apos;achat à vie (FCFA)
                </Label>
                <Input
                  id="set-price"
                  type="number"
                  value={lifetimePrice}
                  onChange={(e) => setLifetimePrice(e.target.value)}
                  placeholder="Selon le nombre d'heures"
                  className="h-9 px-3 rounded-xl border-[#D8D4CC] text-xs font-mono"
                />
                <p className="text-[11px] text-[#6E6B65] mt-1.5 leading-relaxed">
                  Durée estimée : {course.totalDuration}. Inclus dans Premium.
                </p>
              </div>

              <Button
                type="button"
                onClick={() => void handleSave()}
                className="w-full h-9 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
              >
                Enregistrer les réglages
              </Button>
            </CardContent>
          </Card>

          <Card className="rounded-2xl border border-[#E8E5DE] ring-0 py-0 shadow-none">
            <CardContent className="p-5 space-y-3">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#6E6B65]">
                AVANT DE PUBLIER
              </p>
              <ul className="space-y-2 text-xs">
                <li className={`flex items-center gap-2 ${hasPublicPreview ? 'text-[#1D9A56]' : 'text-[#D9383A]'}`}>
                  {hasPublicPreview ? <Check className="w-3.5 h-3.5" /> : <X className="w-3.5 h-3.5" />}
                  <span>Au moins 1 leçon en aperçu public</span>
                </li>
                <li className={`flex items-center gap-2 ${hasQuiz ? 'text-[#1D9A56]' : 'text-[#B45309]'}`}>
                  {hasQuiz ? <Check className="w-3.5 h-3.5" /> : <X className="w-3.5 h-3.5" />}
                  <span>Quiz de validation configuré</span>
                </li>
                <li className={`flex items-center gap-2 ${hasPrice ? 'text-[#1D9A56]' : 'text-[#D9383A]'}`}>
                  {hasPrice ? <Check className="w-3.5 h-3.5" /> : <X className="w-3.5 h-3.5" />}
                  <span>Prix d&apos;achat à vie saisi</span>
                </li>
              </ul>
            </CardContent>
          </Card>
        </aside>
      </div>

      {/* Add Chapter Dialog */}
      <Dialog open={chapterModalOpen} onOpenChange={setChapterModalOpen}>
        <DialogContent className="sm:max-w-md rounded-2xl border border-[#E8E5DE] bg-white p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-extrabold text-[#141413]">
              Nouveau chapitre
            </DialogTitle>
            <DialogDescription className="text-xs text-[#6E6B65]">
              Ajoute une nouvelle section au programme de ce cours.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAddChapter} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="ch-new-title" className="text-xs font-semibold text-[#141413]">
                Titre du chapitre
              </Label>
              <Input
                id="ch-new-title"
                type="text"
                required
                value={newChapterTitle}
                onChange={(e) => setNewChapterTitle(e.target.value)}
                placeholder="Ex. Déploiement en production"
                className="h-10 px-3 rounded-xl border-[#D8D4CC] text-sm"
              />
            </div>
            <DialogFooter className="bg-transparent border-t-0 p-0 m-0 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setChapterModalOpen(false)}
                className="rounded-xl border-[#D8D4CC] text-xs font-bold cursor-pointer"
              >
                Annuler
              </Button>
              <Button
                type="submit"
                className="rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
              >
                Ajouter le chapitre
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Rename Chapter Dialog */}
      <Dialog
        open={Boolean(renameChapterTarget)}
        onOpenChange={(o) => !o && setRenameChapterTarget(null)}
      >
        <DialogContent className="sm:max-w-md rounded-2xl border border-[#E8E5DE] bg-white p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-extrabold text-[#141413]">
              Renommer le chapitre
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleRenameChapter} className="space-y-4">
            <Input
              type="text"
              required
              value={renameChapterTarget?.title ?? ''}
              onChange={(e) =>
                setRenameChapterTarget((prev) =>
                  prev ? { ...prev, title: e.target.value } : null
                )
              }
              className="h-10 px-3 rounded-xl border-[#D8D4CC] text-sm"
            />
            <DialogFooter className="bg-transparent border-t-0 p-0 m-0 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setRenameChapterTarget(null)}
                className="rounded-xl border-[#D8D4CC] text-xs font-bold cursor-pointer"
              >
                Annuler
              </Button>
              <Button
                type="submit"
                className="rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
              >
                Enregistrer
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Chapter Dialog */}
      <Dialog
        open={Boolean(deleteChapterTarget)}
        onOpenChange={(o) => !o && setDeleteChapterTarget(null)}
      >
        <DialogContent className="sm:max-w-md rounded-2xl border border-[#E8E5DE] bg-white p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-extrabold text-[#141413]">
              Supprimer ce chapitre ?
            </DialogTitle>
            <DialogDescription className="text-xs text-[#6E6B65]">
              Le chapitre « {deleteChapterTarget?.title} » et toutes ses leçons seront retirés.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="bg-transparent border-t-0 p-0 m-0 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeleteChapterTarget(null)}
              className="rounded-xl border-[#D8D4CC] text-xs font-bold cursor-pointer"
            >
              Annuler
            </Button>
            <Button
              type="button"
              onClick={handleDeleteChapter}
              className="rounded-xl bg-[#D9383A] hover:bg-[#b82b2d] text-white text-xs font-bold cursor-pointer"
            >
              Supprimer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add Lesson Dialog */}
      <Dialog
        open={Boolean(addLessonChapterId)}
        onOpenChange={(o) => !o && setAddLessonChapterId(null)}
      >
        <DialogContent className="sm:max-w-lg rounded-2xl border border-[#E8E5DE] bg-white p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-extrabold text-[#141413]">
              Ajouter une leçon ou un quiz
            </DialogTitle>
            <DialogDescription className="text-xs text-[#6E6B65]">
              L&apos;élément sera immédiatement modifiable dans le studio.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAddLesson} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="nl-title" className="text-xs font-semibold text-[#141413]">
                Titre
              </Label>
              <Input
                id="nl-title"
                type="text"
                required
                value={newLessonTitle}
                onChange={(e) => setNewLessonTitle(e.target.value)}
                placeholder="Ex. Gérer l'authentification JWT"
                className="h-10 px-3 rounded-xl border-[#D8D4CC] text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="nl-type" className="text-xs font-semibold text-[#141413]">
                  Type
                </Label>
                <Select
                  value={newLessonType}
                  onValueChange={(v) => {
                    if (v === 'Vidéo' || v === 'Texte' || v === 'Quiz') {
                      setNewLessonType(v);
                      if (v === 'Quiz') setNewLessonDuration('5 q.');
                    }
                  }}
                >
                  <SelectTrigger id="nl-type" className="w-full !h-10 px-3 rounded-xl border-[#D8D4CC] bg-white text-xs">
                    <SelectValue>{newLessonType}</SelectValue>
                  </SelectTrigger>
                  <SelectContent className="rounded-xl border-[#E8E5DE] bg-white">
                    <SelectItem value="Vidéo" className="text-xs">Vidéo</SelectItem>
                    <SelectItem value="Texte" className="text-xs">Texte</SelectItem>
                    <SelectItem value="Quiz" className="text-xs">Quiz</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="nl-dur" className="text-xs font-semibold text-[#141413]">
                  Durée
                </Label>
                <Input
                  id="nl-dur"
                  type="text"
                  value={newLessonDuration}
                  onChange={(e) => setNewLessonDuration(e.target.value)}
                  className="h-10 px-3 rounded-xl border-[#D8D4CC] text-xs font-mono"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="nl-rank" className="text-xs font-semibold text-[#141413]">
                  Visibilité
                </Label>
                <Select
                  value={newLessonRank}
                  onValueChange={(v) => {
                    if (v !== null) setNewLessonRank(v);
                  }}
                >
                  <SelectTrigger id="nl-rank" className="w-full !h-10 px-3 rounded-xl border-[#D8D4CC] bg-white text-xs">
                    <SelectValue>{PREVIEW_LABELS[newLessonRank] ?? 'Premium'}</SelectValue>
                  </SelectTrigger>
                  <SelectContent className="rounded-xl border-[#E8E5DE] bg-white">
                    <SelectItem value="1" className="text-xs">Aperçu public</SelectItem>
                    <SelectItem value="2" className="text-xs">Aperçu gratuit</SelectItem>
                    <SelectItem value="null" className="text-xs">Premium</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="nl-sum" className="text-xs font-semibold text-[#141413]">
                Résumé introductif
              </Label>
              <Textarea
                id="nl-sum"
                rows={2}
                value={newLessonSummary}
                onChange={(e) => setNewLessonSummary(e.target.value)}
                placeholder="Ce que l'apprenant va découvrir..."
                className="p-3 rounded-xl border-[#D8D4CC] text-xs"
              />
            </div>

            {newLessonType === 'Vidéo' && (
              <div className="space-y-2 rounded-xl border border-[#E8E5DE] p-3.5 bg-white">
                <p className="text-xs font-bold text-[#141413]">
                  Source vidéo (optionnel)
                </p>
                <VideoSourceInput
                  videoUrl={newLessonVideoUrl}
                  fileName={newLessonVideoFileName}
                  sourceType={newLessonVideoSourceType}
                  duration={newLessonDuration}
                  showPreview={false}
                  onChange={(next) => {
                    setNewLessonVideoUrl(next.videoUrl);
                    setNewLessonVideoFileName(next.fileName);
                    setNewLessonVideoSourceType(next.sourceType);
                    if (next.detectedDuration) {
                      setNewLessonDuration(next.detectedDuration);
                    }
                  }}
                  onDurationChange={(dur) => {
                    setNewLessonDuration(dur);
                  }}
                />
              </div>
            )}

            {newLessonType === 'Quiz' && (
              <div className="space-y-2 rounded-xl border border-[#E8E5DE] p-3.5 bg-[#FAF8F5]">
                <Label htmlFor="nl-quiz" className="text-xs font-semibold text-[#141413]">
                  Quiz associé (formation en cours)
                </Label>
                <Select
                  value={newLessonQuizId}
                  onValueChange={(v) => {
                    if (v !== null) setNewLessonQuizId(v);
                  }}
                >
                  <SelectTrigger id="nl-quiz" className="w-full !h-9 px-3 rounded-xl border-[#D8D4CC] bg-white text-xs">
                    <SelectValue>
                      {courseQuizzes.find((q) => q.id === newLessonQuizId)?.title ??
                        'Aucun quiz existant (à générer ensuite)'}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent className="rounded-xl border-[#E8E5DE] bg-white">
                    {courseQuizzes.map((q) => (
                      <SelectItem key={q.id} value={q.id} className="text-xs">
                        {q.title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-[11px] text-[#6E6B65]">
                  Après création, utilise « Créer / Générer avec l&apos;IA » pour peupler le quiz à partir de ce chapitre.
                </p>
              </div>
            )}

            <DialogFooter className="bg-transparent border-t-0 p-0 m-0 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setAddLessonChapterId(null)}
                className="rounded-xl border-[#D8D4CC] text-xs font-bold cursor-pointer"
              >
                Annuler
              </Button>
              <Button
                type="submit"
                className="rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
              >
                Ajouter
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Lesson Dialog */}
      <Dialog open={deleteLessonConfirm} onOpenChange={setDeleteLessonConfirm}>
        <DialogContent className="sm:max-w-md rounded-2xl border border-[#E8E5DE] bg-white p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-extrabold text-[#141413]">
              Supprimer cette leçon ?
            </DialogTitle>
            <DialogDescription className="text-xs text-[#6E6B65]">
              « {selectedLesson?.title} » sera retirée du chapitre.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="bg-transparent border-t-0 p-0 m-0 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeleteLessonConfirm(false)}
              className="rounded-xl border-[#D8D4CC] text-xs font-bold cursor-pointer"
            >
              Annuler
            </Button>
            <Button
              type="button"
              onClick={handleDeleteLesson}
              className="rounded-xl bg-[#D9383A] hover:bg-[#b82b2d] text-white text-xs font-bold cursor-pointer"
            >
              Supprimer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Replace / Upload Video Dialog */}
      <Dialog open={videoModalOpen} onOpenChange={setVideoModalOpen}>
        <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl border border-[#E8E5DE] bg-white p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-extrabold text-[#141413]">
              Configurer la vidéo de la leçon
            </DialogTitle>
            <DialogDescription className="text-xs text-[#6E6B65]">
              Importe un fichier vidéo (MP4, WebM, MOV) ou colle un lien URL (MP4, YouTube, Vimeo, Loom).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <VideoSourceInput
              videoUrl={videoDraftUrl}
              fileName={videoDraftName}
              sourceType={videoDraftSourceType}
              duration={videoDraftDuration || lessonDuration}
              previewTitle={lessonTitle || 'Aperçu de la leçon'}
              onChange={(next) => {
                setVideoDraftUrl(next.videoUrl);
                setVideoDraftSourceType(next.sourceType);
                if (next.fileName) {
                  setVideoDraftName(next.fileName);
                }
                if (next.detectedDuration) {
                  setVideoDraftDuration(next.detectedDuration);
                }
              }}
              onDurationChange={(dur) => {
                setVideoDraftDuration(dur);
              }}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="vid-name" className="text-xs font-semibold text-[#141413]">
                  Libellé du fichier
                </Label>
                <Input
                  id="vid-name"
                  type="text"
                  value={videoDraftName}
                  onChange={(e) => setVideoDraftName(e.target.value)}
                  placeholder="video-lecon.mp4"
                  className="h-10 px-3 rounded-xl border-[#D8D4CC] text-xs font-mono"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="vid-dur" className="text-xs font-semibold text-[#141413]">
                  Durée affichée
                </Label>
                <Input
                  id="vid-dur"
                  type="text"
                  value={videoDraftDuration}
                  onChange={(e) => setVideoDraftDuration(e.target.value)}
                  placeholder="14:30"
                  className="h-10 px-3 rounded-xl border-[#D8D4CC] text-xs font-mono"
                />
              </div>
            </div>
            <DialogFooter className="bg-transparent border-t-0 p-0 m-0 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setVideoModalOpen(false)}
                className="rounded-xl border-[#D8D4CC] text-xs font-bold cursor-pointer"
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
                  const nextFileName = videoDraftName.trim() || lessonVideoFileName;
                  const nextDuration = videoDraftDuration.trim() || lessonDuration;
                  setLessonVideoUrl(trimmedDraftUrl);
                  setLessonVideoSourceType(videoDraftSourceType);
                  setLessonVideoFileName(nextFileName);
                  setLessonDuration(nextDuration);
                  const saved = await handleSave({
                    lessonVideoUrl: trimmedDraftUrl,
                    lessonVideoSourceType: videoDraftSourceType,
                    lessonVideoFileName: nextFileName,
                    lessonDuration: nextDuration,
                  });
                  if (saved) {
                    setVideoModalOpen(false);
                  }
                }}
                className="rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
              >
                Appliquer et enregistrer
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

      {/* Add PDF/ZIP/Code Resource Dialog */}
      <Dialog open={resourceModalOpen} onOpenChange={setResourceModalOpen}>
        <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl border border-[#E8E5DE] bg-white p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-extrabold text-[#141413]">
              Ajouter un support (PDF, archive .zip ou code source)
            </DialogTitle>
            <DialogDescription className="text-xs text-[#6E6B65]">
              Importe un fichier ou colle un lien URL. Il sera téléchargeable dans l&apos;onglet Ressources de cette leçon.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAddResource} className="space-y-4">
            <ResourceSourceInput
              fileUrl={resFileUrl}
              fileName={resFileName}
              sourceType={resSourceType}
              onChange={(next) => {
                setResFileUrl(next.fileUrl);
                setResSourceType(next.sourceType);
                if (next.fileName) {
                  setResFileName(next.fileName);
                }
                setResType(next.type);
                if (next.sizeLabel) {
                  setResSize(next.sizeLabel);
                }
                if (next.suggestedTitle && !resTitle.trim()) {
                  setResTitle(next.suggestedTitle);
                }
              }}
            />

            <div className="space-y-1.5">
              <Label htmlFor="res-title" className="text-xs font-semibold text-[#141413]">
                Titre affiché
              </Label>
              <Input
                id="res-title"
                type="text"
                required
                value={resTitle}
                onChange={(e) => setResTitle(e.target.value)}
                placeholder="Ex. Fiche mémo Hooks React ou starter.zip"
                className="h-10 px-3 rounded-xl border-[#D8D4CC] text-xs"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="res-file" className="text-xs font-semibold text-[#141413]">
                Nom du fichier
              </Label>
              <Input
                id="res-file"
                type="text"
                required
                value={resFileName}
                onChange={(e) => setResFileName(e.target.value)}
                placeholder="Ex. fiche-hooks-react.pdf"
                className="h-10 px-3 rounded-xl border-[#D8D4CC] text-xs font-mono"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="res-type" className="text-xs font-semibold text-[#141413]">
                  Format
                </Label>
                <Select
                  value={resType}
                  onValueChange={(v) => {
                    if (v === 'pdf' || v === 'zip' || v === 'code') setResType(v);
                  }}
                >
                  <SelectTrigger id="res-type" className="w-full !h-10 px-3 rounded-xl border-[#D8D4CC] bg-white text-xs">
                    <SelectValue>
                      {resType === 'pdf'
                        ? 'PDF'
                        : resType === 'zip'
                          ? 'ZIP (archive)'
                          : 'Code source'}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent className="rounded-xl border-[#E8E5DE] bg-white">
                    <SelectItem value="pdf" className="text-xs">PDF</SelectItem>
                    <SelectItem value="zip" className="text-xs">ZIP (archive)</SelectItem>
                    <SelectItem value="code" className="text-xs">Code source</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="res-size" className="text-xs font-semibold text-[#141413]">
                  Taille
                </Label>
                <Input
                  id="res-size"
                  type="text"
                  value={resSize}
                  onChange={(e) => setResSize(e.target.value)}
                  placeholder="420 Ko"
                  className="h-10 px-3 rounded-xl border-[#D8D4CC] text-xs font-mono"
                />
              </div>
            </div>
            <DialogFooter className="bg-transparent border-t-0 p-0 m-0 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setResourceModalOpen(false)}
                className="rounded-xl border-[#D8D4CC] text-xs font-bold cursor-pointer"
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
      {/* Studio AI Quiz Generator Dialog */}
      <Dialog open={aiQuizModalOpen} onOpenChange={setAiQuizModalOpen}>
        <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-[#E8E5DE] bg-white p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-extrabold text-[#141413] flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#FF5218]" />
              <span>Créer ou générer un quiz pour ce cours</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-[#6E6B65]">
              L&apos;IA rédige des QCM basés uniquement sur les leçons, extraits de code et points clés de « {course.title} ».
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveAiQuiz} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="aiq-title" className="text-xs font-semibold text-[#141413]">
                  Titre du quiz
                </Label>
                <Input
                  id="aiq-title"
                  type="text"
                  required
                  value={aiQuizTitle}
                  onChange={(e) => setAiQuizTitle(e.target.value)}
                  placeholder="Ex. Quiz · État et hooks"
                  className="h-10 px-3 rounded-xl border-[#D8D4CC] text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="aiq-ch" className="text-xs font-semibold text-[#141413]">
                  Section / Chapitre ciblé
                </Label>
                <Select
                  value={aiQuizChapterId}
                  onValueChange={(v) => {
                    if (v !== null) {
                      setAiQuizChapterId(v);
                      const ch = course.chapters.find((c) => c.id === v);
                      setAiQuizTitle(
                        ch ? `Quiz · ${ch.title}` : `Test final · ${course.technology}`
                      );
                    }
                  }}
                >
                  <SelectTrigger id="aiq-ch" className="w-full !h-10 px-3 rounded-xl border-[#D8D4CC] bg-white text-xs">
                    <SelectValue>
                      {aiQuizChapterId === '__all__'
                        ? 'Tous les chapitres (Test final)'
                        : course.chapters.find((c) => c.id === aiQuizChapterId)?.title ?? 'Chapitre'}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent className="rounded-xl border-[#E8E5DE] bg-white">
                    {course.chapters.map((ch) => (
                      <SelectItem key={ch.id} value={ch.id} className="text-xs">
                        {String(ch.order).padStart(2, '0')} · {ch.title}
                      </SelectItem>
                    ))}
                    <SelectItem value="__all__" className="text-xs font-bold">
                      Tous les chapitres (Test final)
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              <div className="space-y-1.5">
                <Label htmlFor="aiq-count" className="text-xs font-semibold text-[#141413]">
                  Questions à générer
                </Label>
                <Select
                  value={aiQuizCount}
                  onValueChange={(v) => {
                    if (v !== null) setAiQuizCount(v);
                  }}
                >
                  <SelectTrigger id="aiq-count" className="w-full !h-10 px-3 rounded-xl border-[#D8D4CC] bg-white text-xs">
                    <SelectValue>{aiQuizCount} questions</SelectValue>
                  </SelectTrigger>
                  <SelectContent className="rounded-xl border-[#E8E5DE] bg-white">
                    {['2', '3', '4', '5', '6'].map((n) => (
                      <SelectItem key={n} value={n} className="text-xs">
                        {n} questions
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="aiq-focus" className="text-xs font-semibold text-[#141413]">
                  Focus pédagogique (optionnel)
                </Label>
                <div className="flex gap-2">
                  <Input
                    id="aiq-focus"
                    type="text"
                    value={aiQuizFocus}
                    onChange={(e) => setAiQuizFocus(e.target.value)}
                    placeholder="Ex. Pièges fréquents sur les props ou les hooks..."
                    className="h-10 px-3 rounded-xl border-[#D8D4CC] text-xs flex-1"
                  />
                  <Button
                    type="button"
                    disabled={aiQuizLoading}
                    onClick={handleGenerateAiQuiz}
                    className="h-10 px-4 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold gap-1.5 shrink-0 cursor-pointer"
                  >
                    {aiQuizLoading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    <span>{aiQuizLoading ? 'Génération…' : 'Générer (IA)'}</span>
                  </Button>
                </div>
              </div>
            </div>

            {aiQuizDraft.length > 0 && (
              <div className="space-y-2.5 max-h-[300px] overflow-y-auto pr-1">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#6E6B65]">
                  APERÇU AVANT ENREGISTREMENT ({aiQuizDraft.length})
                </p>
                {aiQuizDraft.map((q, idx) => (
                  <div
                    key={q.id}
                    className="p-3.5 rounded-xl border border-[#E8E5DE] bg-[#FAF8F5] space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-bold text-[#141413]">
                        {idx + 1}. {q.prompt}
                      </p>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        onClick={() =>
                          setAiQuizDraft((prev) => prev.filter((item) => item.id !== q.id))
                        }
                        aria-label="Retirer cette question"
                        className="h-6 w-6 text-[#D9383A] hover:bg-[#FEECEE] shrink-0 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </Button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {q.choices.map((ch) => {
                        const isRight = q.correctChoiceIds.includes(ch.id);
                        return (
                          <div
                            key={ch.id}
                            className={`px-2.5 py-1.5 rounded-lg text-[11px] border ${
                              isRight
                                ? 'bg-[#EAF7EF] border-[#28A766] text-[#14532D] font-bold'
                                : 'bg-white border-[#E8E5DE] text-[#5C5953]'
                            }`}
                          >
                            {ch.label}. {ch.text}
                          </div>
                        );
                      })}
                    </div>
                    {q.hint && (
                      <p className="text-[11px] text-[#6E6B65]">
                        <strong className="text-[#141413]">Indice :</strong> {q.hint}
                      </p>
                    )}
                    <p className="text-[11px] text-[#3D3B37]">
                      <strong className="text-[#141413]">Explication :</strong> {q.explanation}
                    </p>
                    <label className="flex items-center gap-2 pt-1 text-xs font-bold text-[#141413] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(q.verified)}
                        onChange={(e) =>
                          void handleToggleDraftQuestionVerified(q.id, e.target.checked)
                        }
                        className="w-4 h-4 accent-[#1D9A56]"
                      />
                      <span>
                        {q.verified
                          ? 'Question vérifiée et approuvée'
                          : 'Vérifiée (obligatoire avant publication)'}
                      </span>
                    </label>
                  </div>
                ))}
              </div>
            )}

            <DialogFooter className="bg-transparent border-t-0 p-0 m-0 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setAiQuizModalOpen(false)}
                className="rounded-xl border-[#D8D4CC] text-xs font-bold cursor-pointer"
              >
                Annuler
              </Button>
              <Button
                type="submit"
                disabled={
                  aiQuizSaving ||
                  (aiQuizDraft.length > 0 && aiQuizDraft.every((q) => !q.verified))
                }
                className="rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
              >
                {aiQuizSaving
                  ? 'Publication…'
                  : aiQuizDraft.length > 0
                    ? `Publier (${aiQuizDraft.filter((q) => q.verified).length}/${aiQuizDraft.length} vérifiée(s))`
                    : 'Créer un quiz vide'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
