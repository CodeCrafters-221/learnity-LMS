'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import dynamic from 'next/dynamic';
import { AdminShell } from '@/components/layout/AdminShell';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';

const tabFallback = () => (
  <div className="rounded-2xl border border-border bg-card p-8 text-center text-xs text-muted-foreground animate-pulse">
    Chargement de l&apos;onglet…
  </div>
);

const ReferentielTab = dynamic(
  () => import('@/components/admin/renforcement/ReferentielTab').then((m) => m.ReferentielTab),
  { ssr: false, loading: tabFallback }
);
const ContenusTab = dynamic(
  () => import('@/components/admin/renforcement/ContenusTab').then((m) => m.ContenusTab),
  { ssr: false, loading: tabFallback }
);
const QuestionsTab = dynamic(
  () => import('@/components/admin/renforcement/QuestionsTab').then((m) => m.QuestionsTab),
  { ssr: false, loading: tabFallback }
);
const LivesTab = dynamic(
  () => import('@/components/admin/renforcement/LivesTab').then((m) => m.LivesTab),
  { ssr: false, loading: tabFallback }
);
const ReferentielModals = dynamic(
  () => import('@/components/admin/renforcement/ReferentielModals').then((m) => m.ReferentielModals),
  { ssr: false }
);
const CoursesModals = dynamic(
  () => import('@/components/admin/renforcement/CoursesModals').then((m) => m.CoursesModals),
  { ssr: false }
);
const QuestionsModals = dynamic(
  () => import('@/components/admin/renforcement/QuestionsModals').then((m) => m.QuestionsModals),
  { ssr: false }
);
const LivesModals = dynamic(
  () => import('@/components/admin/renforcement/LivesModals').then((m) => m.LivesModals),
  { ssr: false }
);
import { useAppState } from '@/components/providers/AppProvider';
import {
  formatSessionDateLabel,
  formatSessionTimeLabel,
  splitIsoToFormInputs,
} from '@/lib/core/live-sessions';
import type {
  Course,
  CourseStatus,
  FiliereItem,
  Flashcard,
  LiveSession,
  ProbableQuestion,
  UeDirectoryItem,
} from '@/lib/core/types';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  DEFAULT_ACADEMIC_YEARS,
  SEMESTER_OPTIONS,
  getFiliereSemesters,
  normalizeAcademicYear,
  suggestUeCode,
} from '@/components/admin/renforcement/helpers';

export default function AdminRenforcementPage() {
  const { state, setStateDirect } = useAppState();
  const [tab, setTab] = useState<'referentiel' | 'contenus' | 'questions' | 'lives'>('referentiel');

  // New UE inline form
  const [semester, setSemester] = useState('IDA · S5 · L3');
  const [code, setCode] = useState('INF355');
  const [title, setTitle] = useState('');
  const [academicYear, setAcademicYear] = useState(`${new Date().getFullYear()}-${new Date().getFullYear() + 1}`);
  const [customYears, setCustomYears] = useState<string[]>([]);
  const [addingYear, setAddingYear] = useState(false);
  const [newYearInput, setNewYearInput] = useState('');
  const [notice, setNotice] = useState('');

  // Soft confirmation modal state (replaces native window.confirm)
  const [confirmState, setConfirmState] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    onConfirm: () => Promise<void>;
  } | null>(null);
  const [confirmLoading, setConfirmLoading] = useState(false);
  const [lastCreatedUe, setLastCreatedUe] = useState<{ code: string; title: string; semester: string } | null>(null);
  const [expandedFilieres, setExpandedFilieres] = useState<Record<string, boolean>>({});
  const [expandedSemesters, setExpandedSemesters] = useState<Record<string, boolean>>({});

  // Filière modals
  const [addFiliereOpen, setAddFiliereOpen] = useState(false);
  const [filName, setFilName] = useState('');
  const [filCode, setFilCode] = useState('');
  const [filStatus, setFilStatus] = useState<'Ouverte' | 'Bientôt'>('Bientôt');

  const [editFiliere, setEditFiliere] = useState<FiliereItem | null>(null);

  // UE edit modal
  const [editUe, setEditUe] = useState<UeDirectoryItem | null>(null);

  // Renforcement courses states
  const [addCourseOpen, setAddCourseOpen] = useState(false);
  const [newCourseUe, setNewCourseUe] = useState('INF351');
  const [newCourseTitle, setNewCourseTitle] = useState('');
  const [newCourseSubtitle, setNewCourseSubtitle] = useState('');
  const [newCourseSemester, setNewCourseSemester] = useState('S5');
  const [newCourseLevel, setNewCourseLevel] = useState<'Débutant' | 'Intermédiaire' | 'Avancé'>('Intermédiaire');
  const [newCourseStatus, setNewCourseStatus] = useState<CourseStatus>('Publié');
  const [newCourseLessonTitle, setNewCourseLessonTitle] = useState('');
  const [newCourseVideoUrl, setNewCourseVideoUrl] = useState('');
  const [newCourseVideoName, setNewCourseVideoName] = useState('');
  const [newCourseDuration, setNewCourseDuration] = useState('12:00');
  const [newCourseSourceType, setNewCourseSourceType] = useState<'upload' | 'url'>('upload');

  const [editCourse, setEditCourse] = useState<Course | null>(null);

  // Exam questions & flashcards modals
  const [pqFilterUe, setPqFilterUe] = useState('Tous');
  const [addPqOpen, setAddPqOpen] = useState(false);
  const [editPq, setEditPq] = useState<ProbableQuestion | null>(null);
  const [pqUe, setPqUe] = useState('INF351');
  const [pqQuestion, setPqQuestion] = useState('');
  const [pqAnswer, setPqAnswer] = useState('');

  const [fcFilterUe, setFcFilterUe] = useState('Tous');
  const [addFcOpen, setAddFcOpen] = useState(false);
  const [editFc, setEditFc] = useState<Flashcard | null>(null);
  const [fcUe, setFcUe] = useState('INF351');
  const [fcFront, setFcFront] = useState('');
  const [fcBack, setFcBack] = useState('');
  const [fcHint, setFcHint] = useState('');

  // AI flashcard generation modal
  const [aiFcOpen, setAiFcOpen] = useState(false);
  const [aiFcCourseId, setAiFcCourseId] = useState('');
  const [aiFcUeCode, setAiFcUeCode] = useState('');
  const [aiFcChapterId, setAiFcChapterId] = useState('__all__');
  const [aiFcCount, setAiFcCount] = useState('6');
  const [aiFcFocus, setAiFcFocus] = useState('');
  const [aiFcLoading, setAiFcLoading] = useState(false);

  // Live session modals
  const [addLiveOpen, setAddLiveOpen] = useState(false);
  const [liveUe, setLiveUe] = useState('INF351');
  const [liveTitle, setLiveTitle] = useState('');
  const [liveDateInput, setLiveDateInput] = useState(() => {
    const d = new Date(Date.now() + 86_400_000);
    return d.toISOString().slice(0, 10);
  });
  const [liveTimeInput, setLiveTimeInput] = useState('20:00');
  const [liveDuration, setLiveDuration] = useState('60');
  const [liveAutoMeet, setLiveAutoMeet] = useState(true);
  const [liveMeetUrl, setLiveMeetUrl] = useState('');
  const [liveSubmitting, setLiveSubmitting] = useState(false);
  const [gcalStatus, setGcalStatus] = useState<{
    configured: boolean;
    hasClientCredentials: boolean;
    missingEnvVars: string[];
  } | null>(null);

  const [editLive, setEditLive] = useState<LiveSession | null>(null);
  const [editLiveDate, setEditLiveDate] = useState('');
  const [editLiveTime, setEditLiveTime] = useState('20:00');
  const [editLiveDuration, setEditLiveDuration] = useState('60');
  const [editLiveSubmitting, setEditLiveSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    fetch('/api/admin/google-calendar')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setGcalStatus({
          configured: Boolean(data.configured),
          hasClientCredentials: Boolean(data.hasClientCredentials),
          missingEnvVars: Array.isArray(data.missingEnvVars) ? data.missingEnvVars : [],
        });
        if (!data.configured) setLiveAutoMeet(false);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const openEditLive = (session: LiveSession) => {
    const parts = splitIsoToFormInputs(session.startsAt);
    setEditLiveDate(parts.date);
    setEditLiveTime(parts.time);
    setEditLiveDuration(String(session.durationMinutes ?? 60));
    setEditLive({ ...session });
  };

  const ues = state?.ueDirectory ?? [];
  const filieres = state?.filieres ?? [];
  const semesterOptions =
    filieres.length > 0
      ? filieres.flatMap((fil) =>
          getFiliereSemesters(fil)
            .slice()
            .reverse()
            .map((s) => `${fil.code} · ${s.semCode} · ${s.level}`)
        )
      : SEMESTER_OPTIONS;
  const activeSemester = semesterOptions.includes(semester)
    ? semester
    : semesterOptions[0] ?? 'IDA · S5 · L3';
  const yearOptions = Array.from(
    new Set([
      ...DEFAULT_ACADEMIC_YEARS,
      ...ues.map((u) => u.academicYear).filter(Boolean),
      ...customYears,
      academicYear,
    ])
  ).sort();
  const handleAddCustomYear = () => {
    const normalized = normalizeAcademicYear(newYearInput);
    if (!normalized) {
      toast.error('Indique une année (ex. 2032 ou 2032-2033).');
      return;
    }
    setCustomYears((prev) => (prev.includes(normalized) ? prev : [...prev, normalized]));
    setAcademicYear(normalized);
    setNewYearInput('');
    setAddingYear(false);
    toast.success(`Année académique ${normalized} ajoutée.`);
  };
  const ueCodes = Array.from(new Set(ues.map((u) => u.code)));
  const ueByCode = new Map(ues.map((u) => [u.code, u]));
  const formatUeLabel = (ueCode: string) => {
    const ue = ueByCode.get(ueCode);
    if (!ue) return ueCode;
    return `${ue.code} · ${ue.title}`;
  };
  const renderUeOption = (ueCode: string) => {
    const ue = ueByCode.get(ueCode);
    if (!ue) return ueCode;
    return (
      <span className="flex items-center gap-2 min-w-0">
        <span className="font-mono font-bold text-foreground shrink-0">{ue.code}</span>
        <span className="text-[#4A4843] truncate">{ue.title}</span>
        {ue.semester ? (
          <span className="text-[10px] text-muted-foreground shrink-0">({ue.semester})</span>
        ) : null}
      </span>
    );
  };
  const renforcementCourses = state?.renforcementCourses ?? [];
  const courseByUeCode = new Map(
    renforcementCourses
      .filter((c) => Boolean(c.ueCode))
      .map((c) => [c.ueCode!.toUpperCase(), c])
  );
  const openCreateCourseForUe = (ue: { code: string; title: string; semester: string }) => {
    setNewCourseUe(ue.code);
    setNewCourseSemester(ue.semester);
    setNewCourseTitle(ue.title);
    setNewCourseSubtitle(`Cours complet et préparation aux examens pour l'UE ${ue.code}.`);
    setNewCourseLessonTitle(`Introduction à ${ue.title}`);
    setAddCourseOpen(true);
  };
  const filteredPqs = (state?.probableQuestions ?? []).filter((pq) =>
    pqFilterUe === 'Tous' ? true : pq.ueCode === pqFilterUe
  );
  const filteredFcs = (state?.flashcards ?? []).filter((fc) =>
    fcFilterUe === 'Tous' ? true : fc.ueCode === fcFilterUe
  );

  const handleCreateUe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim() || !title.trim()) return;
    const selectedFilCode = activeSemester.split('·')[0]?.trim().toUpperCase();
    const selectedFil = filieres.find((f) => f.code.toUpperCase() === selectedFilCode);
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'add_ue',
        semester: activeSemester,
        filiere: selectedFil?.name ?? undefined,
        code,
        title,
        academicYear,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setStateDirect(data.state);
      const createdCode = code.trim().toUpperCase();
      const createdTitle = title.trim();
      const semMatch = activeSemester.match(/S[1-6]/);
      const createdSem = semMatch?.[0] ?? 'S5';
      const msg = `UE ${createdCode} créée dans le référentiel.`;
      setLastCreatedUe({ code: createdCode, title: createdTitle, semester: createdSem });
      if (selectedFil) {
        setExpandedFilieres((prev) => ({ ...prev, [selectedFil.id]: true }));
        setExpandedSemesters((prev) => ({ ...prev, [`${selectedFil.id}-${createdSem}`]: true }));
      }
      setTitle('');
      setCode(suggestUeCode(activeSemester, data.state?.ueDirectory ?? ues));
      setNotice(msg);
      toast.success(msg);
    } else {
      toast.error('Impossible de créer cette UE.');
    }
  };

  const handleAddFiliere = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!filName.trim() || !filCode.trim()) return;
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'add_filiere',
        name: filName.trim(),
        code: filCode.trim().toUpperCase(),
        status: filStatus,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setStateDirect(data.state);
      toast.success(`Filière ${filCode.toUpperCase()} ajoutée.`);
      setFilName('');
      setFilCode('');
      setAddFiliereOpen(false);
    } else {
      toast.error('Impossible d’ajouter la filière.');
    }
  };

  const handleUpdateFiliere = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editFiliere) return;
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'update_filiere',
        filiereId: editFiliere.id,
        name: editFiliere.name,
        status: editFiliere.status,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setStateDirect(data.state);
      setEditFiliere(null);
      toast.success('Filière mise à jour.');
    } else {
      toast.error('Impossible de mettre à jour la filière.');
    }
  };

  const handleDeleteFiliere = (filiereId: string, name: string) => {
    setConfirmState({
      title: `Supprimer la filière « ${name} » ?`,
      description: 'Cette action retirera la filière du référentiel de renforcement.',
      confirmLabel: 'Supprimer',
      onConfirm: async () => {
        const res = await fetch('/api/admin', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'delete_filiere', filiereId }),
        });
        if (res.ok) {
          const data = await res.json();
          setStateDirect(data.state);
          toast.success('Filière supprimée.');
        } else {
          toast.error('Impossible de supprimer cette filière.');
        }
      },
    });
  };

  const handleUpdateUe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editUe) return;
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'update_ue',
        code: editUe.code,
        title: editUe.title,
        credits: editUe.credits,
        status: editUe.status,
        examPrepReady: editUe.examPrepReady,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setStateDirect(data.state);
      setEditUe(null);
      toast.success(`UE ${editUe.code} mise à jour.`);
    } else {
      toast.error('Impossible de mettre à jour cette UE.');
    }
  };

  const handleDeleteUe = (ueCode: string, ueTitle: string) => {
    setConfirmState({
      title: `Supprimer l’UE ${ueCode} ?`,
      description: `« ${ueTitle} » sera retirée du référentiel.`,
      confirmLabel: 'Supprimer',
      onConfirm: async () => {
        const res = await fetch('/api/admin', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'delete_ue', code: ueCode }),
        });
        if (res.ok) {
          const data = await res.json();
          setStateDirect(data.state);
          toast.success(`UE ${ueCode} supprimée.`);
        } else {
          toast.error("Impossible de supprimer cette UE.");
        }
      },
    });
  };

  const handleCreateRenforcementCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCourseTitle.trim() || !newCourseUe.trim()) {
      toast.error("Veuillez renseigner le code UE et le titre du cours.");
      return;
    }

    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'create_renforcement_course',
        title: newCourseTitle.trim(),
        ueCode: newCourseUe.trim().toUpperCase(),
        semester: newCourseSemester,
        level: newCourseLevel,
        subtitle: newCourseSubtitle.trim(),
        status: newCourseStatus,
        lessonTitle: newCourseLessonTitle.trim() || `Introduction à l'UE ${newCourseUe}`,
        videoUrl: newCourseVideoUrl.trim(),
        duration: newCourseDuration.trim() || '12:00',
      }),
    });

    if (res.ok) {
      const data = await res.json();
      setStateDirect(data.state);
      toast.success(`Cours de renforcement "${newCourseUe}" créé avec succès !`);
      setNewCourseTitle('');
      setNewCourseSubtitle('');
      setNewCourseLessonTitle('');
      setNewCourseVideoUrl('');
      setNewCourseVideoName('');
      setNewCourseDuration('12:00');
      setAddCourseOpen(false);
    } else {
      const err = await res.json().catch(() => null);
      toast.error(err?.error ?? 'Impossible de créer le cours de renforcement.');
    }
  };

  const handleUpdateRenforcementCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editCourse) return;

    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'update_course_settings',
        courseId: editCourse.id,
        title: editCourse.title,
        subtitle: editCourse.subtitle,
        ueCode: editCourse.ueCode,
        semester: editCourse.semester,
        level: editCourse.level,
        status: editCourse.status,
      }),
    });

    if (res.ok) {
      const data = await res.json();
      setStateDirect(data.state);
      setEditCourse(null);
      toast.success('Contenu de renforcement mis à jour.');
    } else {
      toast.error('Impossible de modifier ce cours.');
    }
  };

  const handleToggleCourseStatus = async (courseId: string) => {
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'toggle_course_status', courseId }),
    });
    if (res.ok) {
      const data = await res.json();
      setStateDirect(data.state);
      toast.success('Statut du cours mis à jour.');
    } else {
      toast.error('Impossible de changer le statut.');
    }
  };

  const handleDeleteCourse = (courseId: string, courseTitle: string) => {
    setConfirmState({
      title: 'Supprimer ce cours de renforcement ?',
      description: `Le cours « ${courseTitle} » sera supprimé définitivement.`,
      confirmLabel: 'Supprimer',
      onConfirm: async () => {
        const res = await fetch('/api/admin', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'delete_course', courseId }),
        });
        if (res.ok) {
          const data = await res.json();
          setStateDirect(data.state);
          toast.success('Cours de renforcement supprimé.');
        } else {
          toast.error('Impossible de supprimer ce cours.');
        }
      },
    });
  };

  const handleAddProbableQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pqQuestion.trim() || !pqAnswer.trim()) return;
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'add_probable_question',
        ueCode: pqUe,
        question: pqQuestion.trim(),
        modelAnswer: pqAnswer.trim(),
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setStateDirect(data.state);
      setPqQuestion('');
      setPqAnswer('');
      setAddPqOpen(false);
      toast.success('Question probable ajoutée.');
    } else {
      toast.error("Impossible d'ajouter cette question.");
    }
  };

  const handleDeleteProbableQuestion = async (id: string) => {
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete_probable_question', id }),
    });
    if (res.ok) {
      const data = await res.json();
      setStateDirect(data.state);
      toast.info('Question supprimée.');
    } else {
      toast.error('Impossible de supprimer cette question.');
    }
  };

  const handleUpdateProbableQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editPq) return;
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'update_probable_question',
        id: editPq.id,
        ueCode: editPq.ueCode,
        question: editPq.question,
        modelAnswer: editPq.modelAnswer,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setStateDirect(data.state);
      setEditPq(null);
      toast.success('Question probable mise à jour.');
    } else {
      toast.error('Impossible de modifier cette question.');
    }
  };

  const handleAddFlashcard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fcFront.trim() || !fcBack.trim()) return;
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'add_flashcard',
        ueCode: fcUe,
        front: fcFront.trim(),
        back: fcBack.trim(),
        hint: fcHint.trim(),
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setStateDirect(data.state);
      setFcFront('');
      setFcBack('');
      setFcHint('');
      setAddFcOpen(false);
      toast.success('Flashcard ajoutée.');
    } else {
      toast.error("Impossible d'ajouter cette flashcard.");
    }
  };

  const handleDeleteFlashcard = async (id: string) => {
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete_flashcard', id }),
    });
    if (res.ok) {
      const data = await res.json();
      setStateDirect(data.state);
      toast.info('Flashcard supprimée.');
    } else {
      toast.error('Impossible de supprimer cette flashcard.');
    }
  };

  const handleUpdateFlashcard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editFc) return;
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'update_flashcard',
        id: editFc.id,
        ueCode: editFc.ueCode,
        front: editFc.front,
        back: editFc.back,
        hint: editFc.hint ?? '',
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setStateDirect(data.state);
      setEditFc(null);
      toast.success('Flashcard mise à jour.');
    } else {
      toast.error('Impossible de modifier cette flashcard.');
    }
  };

  const openAiFlashcardsModal = (courseId?: string, ueCode?: string) => {
    const fallbackCourse =
      (courseId ? renforcementCourses.find((c) => c.id === courseId) : undefined) ??
      (ueCode ? renforcementCourses.find((c) => c.ueCode === ueCode) : undefined) ??
      renforcementCourses[0];
    setAiFcCourseId(fallbackCourse?.id ?? '');
    setAiFcUeCode(ueCode || fallbackCourse?.ueCode || ueCodes[0] || '');
    setAiFcChapterId('__all__');
    setAiFcCount('6');
    setAiFcFocus('');
    setAiFcOpen(true);
  };

  const handleGenerateAiFlashcards = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiFcCourseId || !aiFcUeCode) {
      toast.error('Sélectionne une UE avec un cours de renforcement.');
      return;
    }
    setAiFcLoading(true);
    try {
      const res = await fetch('/api/admin/ai-flashcards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          courseId: aiFcCourseId,
          ueCode: aiFcUeCode,
          chapterId: aiFcChapterId,
          count: Number(aiFcCount) || 6,
          focus: aiFcFocus.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? "Impossible de générer les flashcards.");
        return;
      }
      if (data.state) setStateDirect(data.state);
      setFcFilterUe(aiFcUeCode);
      setAiFcOpen(false);
      toast.success(`${data.count} flashcards générées pour ${aiFcUeCode} !`);
    } catch {
      toast.error('Erreur réseau lors de la génération IA.');
    } finally {
      setAiFcLoading(false);
    }
  };

  const handleAddLive = async (e: React.FormEvent) => {
    e.preventDefault();
    const startsAtIso =
      liveDateInput && liveTimeInput ? `${liveDateInput}T${liveTimeInput}:00Z` : undefined;
    setLiveSubmitting(true);
    try {
      const res = await fetch('/api/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'add_live_session',
          ueCode: liveUe,
          title: liveTitle.trim(),
          startsAt: startsAtIso,
          durationMinutes: Number(liveDuration) || 60,
          dateLabel: startsAtIso ? formatSessionDateLabel(startsAtIso) : '',
          timeLabel: startsAtIso ? formatSessionTimeLabel(startsAtIso) : '',
          autoCreateMeet: liveAutoMeet && Boolean(gcalStatus?.configured),
          meetUrl: liveMeetUrl.trim(),
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setStateDirect(data.state);
        setLiveTitle('');
        setLiveMeetUrl('');
        setAddLiveOpen(false);
        if (data.warning) {
          toast.warning(data.warning);
        } else if (data.session?.syncSource === 'google_calendar') {
          toast.success('Séance créée et lien Google Meet généré automatiquement.');
        } else {
          toast.success('Séance Google Meet planifiée.');
        }
      } else {
        const err = await res.json().catch(() => null);
        toast.error(err?.error ?? 'Vérifie le titre, la date et le lien HTTPS Google Meet.');
      }
    } finally {
      setLiveSubmitting(false);
    }
  };

  const handleUpdateLive = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editLive) return;
    const startsAtIso =
      editLiveDate && editLiveTime ? `${editLiveDate}T${editLiveTime}:00Z` : undefined;
    setEditLiveSubmitting(true);
    try {
      const res = await fetch('/api/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_live_session',
          id: editLive.id,
          title: editLive.title,
          startsAt: startsAtIso,
          durationMinutes: Number(editLiveDuration) || 60,
          dateLabel: editLive.dateLabel,
          timeLabel: editLive.timeLabel,
          meetUrl: editLive.meetUrl,
          replayUrl: editLive.replayUrl ?? '',
          replayDuration: editLive.replayDuration ?? '',
          status: editLive.status,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setStateDirect(data.state);
        setEditLive(null);
        if (data.warning) {
          toast.warning(data.warning);
        } else {
          toast.success('Séance live mise à jour.');
        }
      } else {
        const err = await res.json().catch(() => null);
        toast.error(err?.error ?? 'Lien URL invalide.');
      }
    } finally {
      setEditLiveSubmitting(false);
    }
  };

  const handleDeleteLive = async (id: string) => {
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete_live_session', id }),
    });
    if (res.ok) {
      const data = await res.json();
      setStateDirect(data.state);
      toast.info('Séance supprimée.');
    } else {
      toast.error('Impossible de supprimer cette séance.');
    }
  };

  return (
    <AdminShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight text-foreground">
              Renforcement UNCHK
            </h1>
            <p className="text-xs text-muted-foreground mt-1">
              Suis les étapes dans l&apos;ordre : crée tes UE, puis ajoute leurs cours en un clic.
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <Button
              type="button"
              variant="outline"
              onClick={() => setAddFiliereOpen(true)}
              className="px-4 h-10 rounded-xl border-input bg-white hover:border-[#141413] text-xs font-bold text-foreground cursor-pointer"
            >
              + Filière
            </Button>
            <Button
              type="button"
              onClick={() => {
                setTab('referentiel');
                setTimeout(() => document.getElementById('ue-title-input')?.focus(), 50);
              }}
              className="px-4 h-10 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
            >
              + Nouvelle UE
            </Button>
          </div>
        </div>

        {/* Guide rapide en 4 étapes */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {[
            {
              step: '1',
              key: 'referentiel' as const,
              title: 'Référentiel (Filière & UE)',
              desc: 'Liste des matières par semestre',
            },
            {
              step: '2',
              key: 'contenus' as const,
              title: 'Cours par UE',
              desc: 'Vidéos, chapitres & PDF',
            },
            {
              step: '3',
              key: 'questions' as const,
              title: 'Questions & Flashcards',
              desc: 'Prépa examen & génération IA',
            },
            {
              step: '4',
              key: 'lives' as const,
              title: 'Séances live',
              desc: 'Sessions Google Meet',
            },
          ].map((item) => {
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                className={`text-left px-3.5 py-2.5 rounded-xl border transition-colors cursor-pointer flex items-center gap-3 ${
                  active
                    ? 'bg-white border-[#141413] shadow-xs'
                    : 'bg-background border-border hover:border-[#BDB8AF]'
                }`}
              >
                <span
                  className={`w-6 h-6 rounded-full text-[11px] font-extrabold flex items-center justify-center shrink-0 ${
                    active ? 'bg-[#FF5218] text-white' : 'bg-muted text-[#141413]'
                  }`}
                >
                  {item.step}
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-bold text-foreground truncate">
                    {item.title}
                  </span>
                  <span className="block text-[11px] text-muted-foreground truncate">
                    {item.desc}
                  </span>
                </span>
              </button>
            );
          })}
        </div>

        <Tabs
          value={tab}
          onValueChange={(value) => {
            if (
              value === 'referentiel' ||
              value === 'contenus' ||
              value === 'questions' ||
              value === 'lives'
            ) {
              setTab(value);
            }
          }}
          className="flex flex-col w-full gap-6"
        >
          <TabsList className="flex sm:inline-flex justify-start w-full sm:w-fit !h-auto items-center gap-1 p-1 rounded-xl bg-muted overflow-x-auto no-scrollbar">
            <TabsTrigger
              value="referentiel"
              className="px-4 py-2 sm:py-1.5 rounded-lg text-xs font-semibold text-muted-foreground data-active:bg-white data-active:text-[#141413] data-active:shadow-xs cursor-pointer whitespace-nowrap shrink-0"
            >
              Référentiel
            </TabsTrigger>
            <TabsTrigger
              value="contenus"
              className="px-4 py-2 sm:py-1.5 rounded-lg text-xs font-semibold text-muted-foreground data-active:bg-white data-active:text-[#141413] data-active:shadow-xs cursor-pointer whitespace-nowrap shrink-0"
            >
              Contenus par UE
            </TabsTrigger>
            <TabsTrigger
              value="questions"
              className="px-4 py-2 sm:py-1.5 rounded-lg text-xs font-semibold text-muted-foreground data-active:bg-white data-active:text-[#141413] data-active:shadow-xs cursor-pointer whitespace-nowrap shrink-0"
            >
              Questions d&apos;examen
            </TabsTrigger>
            <TabsTrigger
              value="lives"
              className="px-4 py-2 sm:py-1.5 rounded-lg text-xs font-semibold text-muted-foreground data-active:bg-white data-active:text-[#141413] data-active:shadow-xs cursor-pointer whitespace-nowrap shrink-0"
            >
              Séances live
            </TabsTrigger>
          </TabsList>

          {notice && (
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs font-bold text-[#1D9A56] bg-[#EAF7EF] px-4 py-2.5 rounded-xl">
              <span>{notice}</span>
              {lastCreatedUe && !courseByUeCode.has(lastCreatedUe.code) && (
                <Button
                  type="button"
                  size="xs"
                  onClick={() => openCreateCourseForUe(lastCreatedUe)}
                  className="h-7 px-3 rounded-lg bg-[#FF5218] hover:bg-[#E0430F] text-white text-[11px] font-bold cursor-pointer"
                >
                  + Ajouter le cours de {lastCreatedUe.code}
                </Button>
              )}
            </div>
          )}

          {/* TAB 1: Référentiel */}
          <TabsContent value="referentiel" className="mt-0">
            <ReferentielTab
              filieres={filieres}
              ues={ues}
              courseByUeCode={courseByUeCode}
              expandedFilieres={expandedFilieres}
              setExpandedFilieres={setExpandedFilieres}
              expandedSemesters={expandedSemesters}
              setExpandedSemesters={setExpandedSemesters}
              activeSemester={activeSemester}
              semesterOptions={semesterOptions}
              setSemester={setSemester}
              code={code}
              setCode={setCode}
              title={title}
              setTitle={setTitle}
              academicYear={academicYear}
              setAcademicYear={setAcademicYear}
              yearOptions={yearOptions}
              addingYear={addingYear}
              setAddingYear={setAddingYear}
              newYearInput={newYearInput}
              setNewYearInput={setNewYearInput}
              onAddCustomYear={handleAddCustomYear}
              onCreateUe={handleCreateUe}
              onEditFiliere={setEditFiliere}
              onDeleteFiliere={handleDeleteFiliere}
              onEditUe={setEditUe}
              onDeleteUe={handleDeleteUe}
              onOpenCreateCourseForUe={openCreateCourseForUe}
            />
          </TabsContent>

          {/* TAB 2: Contenus par UE */}
          <TabsContent value="contenus" className="mt-0 space-y-4">
            <ContenusTab
              renforcementCourses={renforcementCourses}
              ues={ues}
              flashcards={state?.flashcards ?? []}
              onOpenNewCourse={() => {
                if (ues.length > 0) {
                  setNewCourseUe(ues[0].code);
                  setNewCourseSemester(ues[0].semester);
                }
                setAddCourseOpen(true);
              }}
              onToggleCourseStatus={handleToggleCourseStatus}
              onOpenAiFlashcardsModal={openAiFlashcardsModal}
              onOpenAddFlashcard={(ueCode) => {
                if (ueCode) setFcUe(ueCode);
                setAddFcOpen(true);
              }}
              onEditCourse={setEditCourse}
              onDeleteCourse={handleDeleteCourse}
            />
          </TabsContent>

          {/* TAB 3: Questions d'examen & Flashcards */}
          <TabsContent value="questions" className="mt-0 space-y-6">
            <QuestionsTab
              filteredPqs={filteredPqs}
              filteredFcs={filteredFcs}
              ueCodes={ueCodes}
              ueByCode={ueByCode}
              pqFilterUe={pqFilterUe}
              setPqFilterUe={setPqFilterUe}
              fcFilterUe={fcFilterUe}
              setFcFilterUe={setFcFilterUe}
              formatUeLabel={formatUeLabel}
              renderUeOption={renderUeOption}
              onOpenAddPq={() => setAddPqOpen(true)}
              onEditPq={setEditPq}
              onDeletePq={handleDeleteProbableQuestion}
              onOpenAiFlashcardsModal={openAiFlashcardsModal}
              onOpenAddFlashcard={(ueCode) => {
                if (ueCode) setFcUe(ueCode);
                setAddFcOpen(true);
              }}
              onEditFc={setEditFc}
              onDeleteFc={handleDeleteFlashcard}
            />
          </TabsContent>

          {/* TAB 4: Séances live Google Meet */}
          <TabsContent value="lives" className="mt-0">
            <LivesTab
              liveSessions={state?.liveSessions ?? []}
              gcalStatus={gcalStatus}
              onOpenAddLive={() => setAddLiveOpen(true)}
              onOpenEditLive={openEditLive}
              onDeleteLive={handleDeleteLive}
            />
          </TabsContent>
        </Tabs>
      </div>

      {(addFiliereOpen || Boolean(editFiliere) || Boolean(editUe)) && (
        <ReferentielModals
          addFiliereOpen={addFiliereOpen}
          setAddFiliereOpen={setAddFiliereOpen}
          filName={filName}
          setFilName={setFilName}
          filCode={filCode}
          setFilCode={setFilCode}
          filStatus={filStatus}
          setFilStatus={setFilStatus}
          onAddFiliere={handleAddFiliere}
          editFiliere={editFiliere}
          setEditFiliere={setEditFiliere}
          onUpdateFiliere={handleUpdateFiliere}
          editUe={editUe}
          setEditUe={setEditUe}
          onUpdateUe={handleUpdateUe}
        />
      )}

      {(addCourseOpen || Boolean(editCourse)) && (
        <CoursesModals
          ues={ues}
          formatUeLabel={formatUeLabel}
          renderUeOption={renderUeOption}
          addCourseOpen={addCourseOpen}
          setAddCourseOpen={setAddCourseOpen}
          newCourseUe={newCourseUe}
          setNewCourseUe={setNewCourseUe}
          newCourseTitle={newCourseTitle}
          setNewCourseTitle={setNewCourseTitle}
          newCourseSubtitle={newCourseSubtitle}
          setNewCourseSubtitle={setNewCourseSubtitle}
          newCourseSemester={newCourseSemester}
          setNewCourseSemester={setNewCourseSemester}
          newCourseLevel={newCourseLevel}
          setNewCourseLevel={setNewCourseLevel}
          newCourseStatus={newCourseStatus}
          setNewCourseStatus={setNewCourseStatus}
          newCourseLessonTitle={newCourseLessonTitle}
          setNewCourseLessonTitle={setNewCourseLessonTitle}
          newCourseVideoUrl={newCourseVideoUrl}
          setNewCourseVideoUrl={setNewCourseVideoUrl}
          newCourseVideoName={newCourseVideoName}
          setNewCourseVideoName={setNewCourseVideoName}
          newCourseDuration={newCourseDuration}
          setNewCourseDuration={setNewCourseDuration}
          newCourseSourceType={newCourseSourceType}
          setNewCourseSourceType={setNewCourseSourceType}
          onCreateRenforcementCourse={handleCreateRenforcementCourse}
          editCourse={editCourse}
          setEditCourse={setEditCourse}
          onUpdateRenforcementCourse={handleUpdateRenforcementCourse}
        />
      )}

      {(addPqOpen || Boolean(editPq) || addFcOpen || Boolean(editFc) || aiFcOpen) && (
        <QuestionsModals
          ueCodes={ueCodes}
          renforcementCourses={renforcementCourses}
          formatUeLabel={formatUeLabel}
          renderUeOption={renderUeOption}
          addPqOpen={addPqOpen}
          setAddPqOpen={setAddPqOpen}
          pqUe={pqUe}
          setPqUe={setPqUe}
          pqQuestion={pqQuestion}
          setPqQuestion={setPqQuestion}
          pqAnswer={pqAnswer}
          setPqAnswer={setPqAnswer}
          onAddProbableQuestion={handleAddProbableQuestion}
          editPq={editPq}
          setEditPq={setEditPq}
          onUpdateProbableQuestion={handleUpdateProbableQuestion}
          addFcOpen={addFcOpen}
          setAddFcOpen={setAddFcOpen}
          fcUe={fcUe}
          setFcUe={setFcUe}
          fcFront={fcFront}
          setFcFront={setFcFront}
          fcBack={fcBack}
          setFcBack={setFcBack}
          fcHint={fcHint}
          setFcHint={setFcHint}
          onAddFlashcard={handleAddFlashcard}
          editFc={editFc}
          setEditFc={setEditFc}
          onUpdateFlashcard={handleUpdateFlashcard}
          aiFcOpen={aiFcOpen}
          setAiFcOpen={setAiFcOpen}
          aiFcCourseId={aiFcCourseId}
          setAiFcCourseId={setAiFcCourseId}
          setAiFcUeCode={setAiFcUeCode}
          aiFcChapterId={aiFcChapterId}
          setAiFcChapterId={setAiFcChapterId}
          aiFcCount={aiFcCount}
          setAiFcCount={setAiFcCount}
          aiFcFocus={aiFcFocus}
          setAiFcFocus={setAiFcFocus}
          aiFcLoading={aiFcLoading}
          onGenerateAiFlashcards={handleGenerateAiFlashcards}
        />
      )}

      {(addLiveOpen || Boolean(editLive)) && (
        <LivesModals
          ueCodes={ueCodes}
          formatUeLabel={formatUeLabel}
          renderUeOption={renderUeOption}
          gcalStatus={gcalStatus}
          addLiveOpen={addLiveOpen}
          setAddLiveOpen={setAddLiveOpen}
          liveUe={liveUe}
          setLiveUe={setLiveUe}
          liveTitle={liveTitle}
          setLiveTitle={setLiveTitle}
          liveDateInput={liveDateInput}
          setLiveDateInput={setLiveDateInput}
          liveTimeInput={liveTimeInput}
          setLiveTimeInput={setLiveTimeInput}
          liveDuration={liveDuration}
          setLiveDuration={setLiveDuration}
          liveAutoMeet={liveAutoMeet}
          setLiveAutoMeet={setLiveAutoMeet}
          liveMeetUrl={liveMeetUrl}
          setLiveMeetUrl={setLiveMeetUrl}
          liveSubmitting={liveSubmitting}
          onAddLive={handleAddLive}
          editLive={editLive}
          setEditLive={setEditLive}
          editLiveDate={editLiveDate}
          setEditLiveDate={setEditLiveDate}
          editLiveTime={editLiveTime}
          setEditLiveTime={setEditLiveTime}
          editLiveDuration={editLiveDuration}
          setEditLiveDuration={setEditLiveDuration}
          editLiveSubmitting={editLiveSubmitting}
          onUpdateLive={handleUpdateLive}
        />
      )}

      <ConfirmDialog
        open={confirmState !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmState(null);
        }}
        title={confirmState?.title ?? ''}
        description={confirmState?.description}
        confirmLabel={confirmState?.confirmLabel ?? 'Supprimer'}
        loading={confirmLoading}
        onConfirm={async () => {
          if (!confirmState) return;
          setConfirmLoading(true);
          try {
            await confirmState.onConfirm();
            setConfirmState(null);
          } finally {
            setConfirmLoading(false);
          }
        }}
      />
    </AdminShell>
  );
}
