'use client';

import { useCallback, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { toast } from 'sonner';
import {
  BookOpen,
  Check,
  ExternalLink,
  HelpCircle,
  Loader2,
  Settings,
} from 'lucide-react';
import { AdminShell } from '@/components/layout/AdminShell';
import { PdfCourseImportModal } from '@/components/admin/PdfCourseImportModal';
import {
  CourseStructureSidebar,
} from '@/components/admin/studio/CourseStructureSidebar';
import {
  LessonEditorPanel,
  type LessonDraftPayload,
  type SaveStatus,
} from '@/components/admin/studio/LessonEditorPanel';
import {
  CourseSettingsTab,
  type CourseSettingsPayload,
} from '@/components/admin/studio/CourseSettingsTab';
import { CourseQuizzesTab } from '@/components/admin/studio/CourseQuizzesTab';
import { type AppState, useAppState } from '@/components/providers/AppProvider';
import { isStaffRole } from '@/lib/core/rbac';
import type { Course, Lesson } from '@/lib/core/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

type StudioTab = 'programme' | 'quiz' | 'settings';

export default function AdminCourseEditorPage() {
  const params = useParams<{ id: string }>();
  const { state, loading, setStateDirect } = useAppState();

  if (loading && !state) {
    return <div className="p-8 text-sm text-muted-foreground">Chargement du studio…</div>;
  }

  if (state && !isStaffRole(state.user?.role)) {
    return <AdminShell>{null}</AdminShell>;
  }

  const allCourses = [...(state?.courses ?? []), ...(state?.renforcementCourses ?? [])];
  const course = allCourses.find((c) => c.id === params.id || c.slug === params.id);

  if (!course) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-6">
        <Card className="max-w-md w-full rounded-2xl border border-border ring-0 py-0 shadow-none">
          <CardContent className="p-8 text-center space-y-4">
            <h1 className="text-xl font-extrabold text-foreground">Formation introuvable</h1>
            <p className="text-xs text-muted-foreground">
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
    <AdminCourseStudio
      key={course.id}
      course={course}
      state={state!}
      setStateDirect={setStateDirect}
    />
  );
}

function AdminCourseStudio({
  course,
  state,
  setStateDirect,
}: {
  course: Course;
  state: AppState;
  setStateDirect: (next: AppState) => void;
}) {
  const allLessons = course.chapters.flatMap((ch) => ch.lessons);
  const courseQuizzes = state.quizzes.filter((q) => q.courseId === course.id);

  const [activeTab, setActiveTab] = useState<StudioTab>('programme');
  const [selectedLessonId, setSelectedLessonId] = useState<string>(allLessons[0]?.id ?? '');
  const [focusedQuizId, setFocusedQuizId] = useState<string | undefined>(undefined);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');

  const flushLessonRef = useRef<(() => Promise<void>) | null>(null);

  const selectedLesson =
    allLessons.find((l) => l.id === selectedLessonId) ?? allLessons[0] ?? null;

  const hasChecklistWarning =
    !allLessons.some((l) => l.previewRank === 1) || !(course.lifetimePriceFcfa > 0);

  const switchTab = async (nextTab: StudioTab) => {
    if (activeTab === 'programme' && nextTab !== 'programme') {
      await flushLessonRef.current?.();
    }
    setActiveTab(nextTab);
  };

  const handleSelectLesson = async (lesson: Lesson) => {
    if (lesson.id === selectedLesson?.id) return;
    await flushLessonRef.current?.();
    setSelectedLessonId(lesson.id);
    setSaveStatus('idle');
  };

  const handleToggleStatus = async () => {
    await flushLessonRef.current?.();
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

  const handleSaveLesson = useCallback(
    async (payload: LessonDraftPayload, silent = true): Promise<boolean> => {
      const res = await fetch('/api/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_course_settings',
          courseId: course.id,
          ...payload,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setStateDirect(data.state);
        if (!silent) toast.success('Leçon enregistrée.');
        return true;
      }
      const err = await res.json().catch(() => null);
      toast.error(err?.error ?? 'Impossible d’enregistrer la leçon.');
      return false;
    },
    [course.id, setStateDirect]
  );

  const handleSaveCourseSettings = async (
    payload: CourseSettingsPayload
  ): Promise<boolean> => {
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'update_course_settings',
        courseId: course.id,
        ...payload,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setStateDirect(data.state);
      toast.success('Paramètres du cours enregistrés.');
      return true;
    }
    const err = await res.json().catch(() => null);
    toast.error(err?.error ?? 'Impossible d’enregistrer les paramètres.');
    return false;
  };

  const handleAddChapter = async (title: string): Promise<string | null> => {
    await flushLessonRef.current?.();
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'add_chapter',
        courseId: course.id,
        title,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setStateDirect(data.state);
      toast.success('Chapitre ajouté.');
      return data.createdChapterId ?? null;
    }
    toast.error('Impossible d’ajouter le chapitre.');
    return null;
  };

  const handleRenameChapter = async (chapterId: string, title: string) => {
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'update_chapter',
        courseId: course.id,
        chapterId,
        title,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setStateDirect(data.state);
      toast.success('Chapitre renommé.');
    }
  };

  const handleDeleteChapter = async (chapterId: string) => {
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'delete_chapter',
        courseId: course.id,
        chapterId,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setStateDirect(data.state);
      toast.success('Chapitre supprimé.');
    }
  };

  const handleReorderChapter = async (chapterId: string, direction: 'up' | 'down') => {
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'reorder_chapters',
        courseId: course.id,
        chapterId,
        direction,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setStateDirect(data.state);
    }
  };

  const handleQuickAddLesson = async (
    chapterId: string,
    type: 'Vidéo' | 'Texte' | 'Quiz'
  ) => {
    await flushLessonRef.current?.();
    const chapter = course.chapters.find((c) => c.id === chapterId);
    const nextIndex = (chapter?.lessons.length ?? 0) + 1;
    const defaultTitle =
      type === 'Quiz'
        ? `Quiz ${nextIndex}`
        : type === 'Texte'
          ? `Leçon écrite ${nextIndex}`
          : `Leçon vidéo ${nextIndex}`;

    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'add_lesson',
        courseId: course.id,
        chapterId,
        title: defaultTitle,
        type,
        duration: type === 'Quiz' ? '5 q.' : '12:00',
        previewRank: 'null',
        summary: '',
        quizId: type === 'Quiz' ? courseQuizzes[0]?.id : undefined,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setStateDirect(data.state);
      if (data.createdLessonId) {
        setSelectedLessonId(data.createdLessonId);
        setSaveStatus('idle');
      }
      toast.success(`${type} ajouté au chapitre.`);
    } else {
      const err = await res.json().catch(() => null);
      toast.error(err?.error ?? 'Impossible d’ajouter la leçon.');
    }
  };

  const handleReorderLesson = async (
    chapterId: string,
    lessonId: string,
    direction: 'up' | 'down'
  ) => {
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'reorder_lessons',
        courseId: course.id,
        chapterId,
        lessonId,
        direction,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setStateDirect(data.state);
    }
  };

  const handleDeleteLesson = async (lessonId: string) => {
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'delete_lesson',
        courseId: course.id,
        lessonId,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      const nextState = data.state as AppState;
      setStateDirect(nextState);
      const updatedCourse = [
        ...(nextState.courses ?? []),
        ...(nextState.renforcementCourses ?? []),
      ].find((c) => c.id === course.id);
      const nextFirst = updatedCourse?.chapters.flatMap((ch) => ch.lessons)[0];
      setSelectedLessonId(nextFirst?.id ?? '');
      setSaveStatus('idle');
      toast.success('Leçon supprimée.');
    }
  };

  const handleAddResource = async (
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
  ): Promise<boolean> => {
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'add_lesson_resource',
        courseId: course.id,
        lessonId,
        ...resource,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setStateDirect(data.state);
      toast.success('Support ajouté à la leçon.');
      return true;
    }
    const err = await res.json().catch(() => null);
    toast.error(err?.error ?? 'Impossible d’ajouter ce support.');
    return false;
  };

  const handleDeleteResource = async (lessonId: string, resourceId: string) => {
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'delete_lesson_resource',
        courseId: course.id,
        lessonId,
        resourceId,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setStateDirect(data.state);
      toast.info('Support retiré.');
    }
  };

  return (
    <div className="min-h-screen bg-background flex flex-col">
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
            <h1 className="text-sm font-extrabold truncate">{course.title}</h1>
            <p className="text-[11px] text-[#9C978F] truncate flex items-center gap-2">
              <span>
                {course.chapters.length} chapitres · {allLessons.length} leçons
              </span>
              {saveStatus === 'saving' && (
                <span className="inline-flex items-center gap-1 text-[#FBBF24]">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  Enregistrement…
                </span>
              )}
              {saveStatus === 'saved' && (
                <span className="inline-flex items-center gap-1 text-[#34D399]">
                  <Check className="w-3 h-3" />
                  Enregistré
                </span>
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <PdfCourseImportModal
            kind={course.kind}
            defaultTargetCourseId={course.id}
            triggerLabel="Importer un tome PDF"
            triggerClassName="px-3 h-8 rounded-xl bg-[#262522] hover:bg-[#35332F] border-[#3B3934] text-white hover:text-white text-xs font-bold gap-1.5 cursor-pointer"
          />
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
              onClick={() => void handleToggleStatus()}
              className="px-4 h-9 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold whitespace-nowrap cursor-pointer"
            >
              {course.status === 'Publié' ? 'Repasser en brouillon' : 'Publier le cours'}
            </Button>
          )}
        </div>
      </header>

      {/* Studio Navigation Tabs */}
      <div className="bg-white border-b border-border">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 flex items-center gap-1 overflow-x-auto no-scrollbar">
          {[
            {
              id: 'programme' as const,
              label: 'Programme & Leçons',
              count: allLessons.length,
              icon: BookOpen,
            },
            {
              id: 'quiz' as const,
              label: 'Quiz du cours',
              count: courseQuizzes.length,
              icon: HelpCircle,
            },
            {
              id: 'settings' as const,
              label: 'Paramètres & Publication',
              warning: hasChecklistWarning,
              icon: Settings,
            },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => void switchTab(tab.id)}
                className={`relative px-4 py-3.5 text-xs font-bold flex items-center gap-2 whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'text-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${active ? 'text-[#FF5218]' : ''}`} />
                <span>{tab.label}</span>
                {tab.count !== undefined && (
                  <span className="px-1.5 py-0.5 rounded bg-muted text-[10px] font-bold text-muted-foreground tabular-nums">
                    {tab.count}
                  </span>
                )}
                {tab.warning && (
                  <span
                    className="w-2 h-2 rounded-full bg-[#FF5218]"
                    title="Vérifie la checklist avant publication"
                  />
                )}
                {active && (
                  <span className="absolute bottom-0 left-2 right-2 h-0.5 rounded-full bg-[#FF5218]" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Active Tab Content */}
      <main className="flex-1 max-w-[1280px] w-full mx-auto px-4 sm:px-6 py-6">
        {activeTab === 'programme' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <aside className="lg:col-span-4 xl:col-span-3">
              <CourseStructureSidebar
                course={course}
                selectedLessonId={selectedLesson?.id ?? ''}
                onSelectLesson={(l) => void handleSelectLesson(l)}
                onAddChapter={handleAddChapter}
                onRenameChapter={handleRenameChapter}
                onDeleteChapter={handleDeleteChapter}
                onReorderChapter={handleReorderChapter}
                onQuickAddLesson={handleQuickAddLesson}
                onReorderLesson={handleReorderLesson}
              />
            </aside>

            <section className="lg:col-span-8 xl:col-span-9">
              {!selectedLesson ? (
                <Card className="rounded-2xl border border-border ring-0 py-0 shadow-none">
                  <CardContent className="p-10 text-center space-y-2">
                    <p className="text-sm font-bold text-foreground">
                      Aucune leçon sélectionnée
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Clique sur « + Vidéo », « + Texte » ou « + Quiz » dans un chapitre à gauche pour démarrer.
                    </p>
                  </CardContent>
                </Card>
              ) : (
                <LessonEditorPanel
                  key={selectedLesson.id}
                  course={course}
                  lesson={selectedLesson}
                  courseQuizzes={courseQuizzes}
                  saveStatus={saveStatus}
                  onSaveStatusChange={setSaveStatus}
                  onSaveLesson={handleSaveLesson}
                  onDeleteLesson={handleDeleteLesson}
                  onAddResource={handleAddResource}
                  onDeleteResource={handleDeleteResource}
                  onOpenQuizTab={(qId) => {
                    setFocusedQuizId(qId);
                    void switchTab('quiz');
                  }}
                  flushRef={flushLessonRef}
                />
              )}
            </section>
          </div>
        )}

        {activeTab === 'quiz' && (
          <CourseQuizzesTab
            course={course}
            courseQuizzes={courseQuizzes}
            initialQuizId={focusedQuizId}
            onStateUpdate={setStateDirect}
          />
        )}

        {activeTab === 'settings' && (
          <CourseSettingsTab
            course={course}
            categories={state.categories}
            onSaveSettings={handleSaveCourseSettings}
            onToggleStatus={handleToggleStatus}
          />
        )}
      </main>
    </div>
  );
}
