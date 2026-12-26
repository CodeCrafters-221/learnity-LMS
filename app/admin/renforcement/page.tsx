'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import {
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Edit,
  Eye,
  GripVertical,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  Video,
} from 'lucide-react';
import { AdminShell } from '@/components/layout/AdminShell';
import { PdfCourseImportModal } from '@/components/admin/PdfCourseImportModal';
import { VideoSourceInput } from '@/components/admin/VideoSourceInput';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { useAppState } from '@/components/providers/AppProvider';
import {
  computeSessionPhase,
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
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';

const DEFAULT_SEMESTERS: Array<{ semCode: 'S1' | 'S2' | 'S3' | 'S4' | 'S5'; level: 'L1' | 'L2' | 'L3' }> = [
  { semCode: 'S1', level: 'L1' },
  { semCode: 'S2', level: 'L1' },
  { semCode: 'S3', level: 'L2' },
  { semCode: 'S4', level: 'L2' },
  { semCode: 'S5', level: 'L3' },
];

const SEMESTER_OPTIONS = DEFAULT_SEMESTERS.map((s) => `IDA · ${s.semCode} · ${s.level}`).reverse();

const DEFAULT_ACADEMIC_YEARS = (() => {
  const startYear = new Date().getFullYear();
  return Array.from({ length: 7 }, (_, i) => {
    const y = startYear - 1 + i;
    return `${y}-${y + 1}`;
  });
})();

function normalizeAcademicYear(raw: string): string | null {
  const trimmed = raw.trim().replace(/\s+/g, '');
  const rangeMatch = trimmed.match(/^(\d{4})[-/](\d{4})$/);
  if (rangeMatch) {
    return `${rangeMatch[1]}-${rangeMatch[2]}`;
  }
  const singleMatch = trimmed.match(/^(\d{4})$/);
  if (singleMatch) {
    const y = Number(singleMatch[1]);
    return `${y}-${y + 1}`;
  }
  return null;
}

function suggestUeCode(semLabel: string, ues: UeDirectoryItem[]): string {
  const filCode = (semLabel.split('·')[0] ?? 'IDA').trim().toUpperCase();
  const semMatch = semLabel.match(/S([1-6])/);
  const semDigit = semMatch?.[1] ?? '1';
  const prefix = filCode === 'IDA' ? 'INF' : filCode;
  const existing = new Set(ues.map((u) => u.code.toUpperCase()));
  for (let i = 1; i <= 99; i++) {
    const candidate = `${prefix}${semDigit}${String(i).padStart(2, '0')}`;
    if (!existing.has(candidate)) return candidate;
  }
  return `${prefix}${semDigit}99`;
}

function ueBelongsToFiliere(ue: UeDirectoryItem, fil: FiliereItem): boolean {
  const ueFil = (ue.filiere ?? '').trim().toLowerCase();
  const filCode = fil.code.trim().toLowerCase();
  const filName = fil.name.trim().toLowerCase();
  if (!ueFil) return filCode === 'ida';
  if (ueFil === filCode || ueFil === filName) return true;
  if (ueFil.includes(`(${filCode})`)) return true;
  if (filName && ueFil.includes(filName)) return true;
  return false;
}

function getFiliereSemesters(fil: FiliereItem) {
  const parsed: Array<{ semCode: 'S1' | 'S2' | 'S3' | 'S4' | 'S5'; level: 'L1' | 'L2' | 'L3' }> = [];
  for (const raw of fil.semesters ?? []) {
    const semMatch = raw.match(/S([1-5])/);
    if (!semMatch) continue;
    const semCode = `S${semMatch[1]}` as 'S1' | 'S2' | 'S3' | 'S4' | 'S5';
    const lvlMatch = raw.match(/L([1-3])/);
    const level = (
      lvlMatch
        ? `L${lvlMatch[1]}`
        : semCode === 'S1' || semCode === 'S2'
          ? 'L1'
          : semCode === 'S3' || semCode === 'S4'
            ? 'L2'
            : 'L3'
    ) as 'L1' | 'L2' | 'L3';
    if (!parsed.some((p) => p.semCode === semCode)) {
      parsed.push({ semCode, level });
    }
  }
  const byCode = new Map(DEFAULT_SEMESTERS.map((s) => [s.semCode, s]));
  for (const p of parsed) {
    byCode.set(p.semCode, p);
  }
  return Array.from(byCode.values()).sort((a, b) => a.semCode.localeCompare(b.semCode));
}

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
        <span className="font-mono font-bold text-[#141413] shrink-0">{ue.code}</span>
        <span className="text-[#4A4843] truncate">{ue.title}</span>
        {ue.semester ? (
          <span className="text-[10px] text-[#6E6B65] shrink-0">({ue.semester})</span>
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
            <h1 className="text-3xl font-extrabold tracking-tight text-[#141413]">
              Renforcement UNCHK
            </h1>
            <p className="text-xs text-[#6E6B65] mt-1">
              Suis les étapes dans l&apos;ordre : crée tes UE, puis ajoute leurs cours en un clic.
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <Button
              type="button"
              variant="outline"
              onClick={() => setAddFiliereOpen(true)}
              className="px-4 h-10 rounded-xl border-[#D8D4CC] bg-white hover:border-[#141413] text-xs font-bold text-[#141413] cursor-pointer"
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
                    : 'bg-[#FAF8F5] border-[#E8E5DE] hover:border-[#BDB8AF]'
                }`}
              >
                <span
                  className={`w-6 h-6 rounded-full text-[11px] font-extrabold flex items-center justify-center shrink-0 ${
                    active ? 'bg-[#FF5218] text-white' : 'bg-[#EFECE6] text-[#141413]'
                  }`}
                >
                  {item.step}
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-bold text-[#141413] truncate">
                    {item.title}
                  </span>
                  <span className="block text-[11px] text-[#6E6B65] truncate">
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
          <TabsList className="flex sm:inline-flex justify-start w-full sm:w-fit !h-auto items-center gap-1 p-1 rounded-xl bg-[#EFECE6] overflow-x-auto no-scrollbar">
            <TabsTrigger
              value="referentiel"
              className="px-4 py-2 sm:py-1.5 rounded-lg text-xs font-semibold text-[#6E6B65] data-active:bg-white data-active:text-[#141413] data-active:shadow-xs cursor-pointer whitespace-nowrap shrink-0"
            >
              Référentiel
            </TabsTrigger>
            <TabsTrigger
              value="contenus"
              className="px-4 py-2 sm:py-1.5 rounded-lg text-xs font-semibold text-[#6E6B65] data-active:bg-white data-active:text-[#141413] data-active:shadow-xs cursor-pointer whitespace-nowrap shrink-0"
            >
              Contenus par UE
            </TabsTrigger>
            <TabsTrigger
              value="questions"
              className="px-4 py-2 sm:py-1.5 rounded-lg text-xs font-semibold text-[#6E6B65] data-active:bg-white data-active:text-[#141413] data-active:shadow-xs cursor-pointer whitespace-nowrap shrink-0"
            >
              Questions d&apos;examen
            </TabsTrigger>
            <TabsTrigger
              value="lives"
              className="px-4 py-2 sm:py-1.5 rounded-lg text-xs font-semibold text-[#6E6B65] data-active:bg-white data-active:text-[#141413] data-active:shadow-xs cursor-pointer whitespace-nowrap shrink-0"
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
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Hierarchical Tree */}
              <Card className="lg:col-span-8 rounded-2xl border border-[#E8E5DE] ring-0 py-0 shadow-none divide-y divide-[#F1EFEA] overflow-hidden">
                <div className="px-5 py-4 flex flex-wrap items-center justify-between gap-2 bg-[#FAF8F5]">
                  <div className="flex items-center gap-2 text-sm font-extrabold text-[#141413]">
                    <GripVertical className="w-4 h-4 text-[#BDB8AF]" />
                    <span>UNCHK — Université numérique Cheikh Hamidou Kane</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const nextF: Record<string, boolean> = {};
                        const nextS: Record<string, boolean> = {};
                        for (const f of filieres) {
                          nextF[f.id] = true;
                          for (const s of getFiliereSemesters(f)) {
                            nextS[`${f.id}-${s.semCode}`] = true;
                          }
                        }
                        setExpandedFilieres(nextF);
                        setExpandedSemesters(nextS);
                      }}
                      className="text-[11px] font-bold text-[#6E6B65] hover:text-[#141413] cursor-pointer"
                    >
                      Tout déplier
                    </button>
                    <span className="text-[#D8D4CC]">·</span>
                    <button
                      type="button"
                      onClick={() => {
                        const nextF: Record<string, boolean> = {};
                        for (const f of filieres) nextF[f.id] = false;
                        setExpandedFilieres(nextF);
                        setExpandedSemesters({});
                      }}
                      className="text-[11px] font-bold text-[#6E6B65] hover:text-[#141413] cursor-pointer"
                    >
                      Tout replier
                    </button>
                    <Badge className="px-2.5 py-0.5 rounded bg-[#FCE068] text-[#141413] text-[10px] font-bold h-auto">
                      {filieres.length} filière(s)
                    </Badge>
                  </div>
                </div>

                {/* Filières dynamiques (repliables) */}
                {filieres.map((fil) => {
                  const filUeCount = ues.filter((u) => ueBelongsToFiliere(u, fil)).length;
                  const isFilOpen = Boolean(expandedFilieres[fil.id]);
                  const toggleFil = () =>
                    setExpandedFilieres((prev) => ({ ...prev, [fil.id]: !prev[fil.id] }));

                  return (
                  <div key={fil.id} className="divide-y divide-[#F1EFEA]">
                    <div className="px-5 sm:px-7 py-3.5 flex items-center justify-between gap-2 hover:bg-[#FAF8F5]/80 transition-colors">
                      <button
                        type="button"
                        onClick={toggleFil}
                        aria-expanded={isFilOpen}
                        className="flex items-center gap-2 text-sm font-bold text-[#141413] min-w-0 text-left flex-1 cursor-pointer"
                      >
                        {isFilOpen ? (
                          <ChevronDown className="w-4 h-4 text-[#6E6B65] shrink-0" />
                        ) : (
                          <ChevronRight className="w-4 h-4 text-[#6E6B65] shrink-0" />
                        )}
                        <span className="truncate">
                          {fil.name.includes(`(${fil.code})`)
                            ? fil.name
                            : `${fil.name} (${fil.code})`}
                        </span>
                        <Badge
                          variant="secondary"
                          className="px-2 py-0.5 rounded bg-[#F1EFEA] text-[#6E6B65] text-[10px] font-bold h-auto shrink-0"
                        >
                          {filUeCount} UE
                        </Badge>
                      </button>
                      <div className="flex items-center gap-3 shrink-0">
                        <Badge
                          variant="secondary"
                          className={`px-2 py-0.5 rounded text-[10px] font-bold h-auto ${
                            fil.status === 'Ouverte'
                              ? 'bg-[#EAF7EF] text-[#1D9A56]'
                              : 'bg-[#F1EFEA] text-[#6E6B65]'
                          }`}
                        >
                          {fil.status}
                        </Badge>
                        <Button
                          type="button"
                          variant="link"
                          onClick={() => setEditFiliere({ ...fil })}
                          className="h-auto p-0 text-xs font-bold text-[#D94312] cursor-pointer"
                        >
                          Modifier
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          onClick={() => void handleDeleteFiliere(fil.id, fil.name)}
                          aria-label={`Supprimer ${fil.name}`}
                          className="h-7 w-7 rounded-lg text-[#D9383A] hover:bg-[#FEECEE] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </div>

                    {isFilOpen && getFiliereSemesters(fil).map(({ semCode, level: lvl }) => {
                      const semUes = ues.filter(
                        (u) => u.semester === semCode && ueBelongsToFiliere(u, fil)
                      );
                      const semKey = `${fil.id}-${semCode}`;
                      const isSemOpen =
                        expandedSemesters[semKey] !== undefined
                          ? expandedSemesters[semKey]
                          : semUes.length > 0;
                      const semLabel = `${fil.code} · ${semCode} · ${lvl}`;
                      return (
                        <div key={semKey} className="divide-y divide-[#F1EFEA]">
                          <div className="px-7 sm:px-11 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs bg-[#FAF8F5]/70 hover:bg-[#F5F2EC] transition-colors">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedSemesters((prev) => ({
                                  ...prev,
                                  [semKey]: !isSemOpen,
                                }))
                              }
                              aria-expanded={isSemOpen}
                              className="flex items-center gap-2 font-bold text-[#141413] cursor-pointer"
                            >
                              {isSemOpen ? (
                                <ChevronDown className="w-3.5 h-3.5 text-[#6E6B65]" />
                              ) : (
                                <ChevronRight className="w-3.5 h-3.5 text-[#6E6B65]" />
                              )}
                              {semCode} · {lvl}
                            </button>
                            <div className="flex items-center gap-2">
                              <Badge
                                variant="secondary"
                                className={`px-2 py-0.5 rounded font-bold text-[10px] h-auto ${
                                  semUes.length > 0
                                    ? 'bg-[#FFEFE8] text-[#D94312]'
                                    : 'bg-[#F1EFEA] text-[#6E6B65]'
                                }`}
                              >
                                {semUes.length > 0 ? `${semUes.length} UE` : '0 UE'}
                              </Badge>
                              <button
                                type="button"
                                onClick={() => {
                                  setSemester(semLabel);
                                  setCode(suggestUeCode(semLabel, ues));
                                  setExpandedFilieres((prev) => ({ ...prev, [fil.id]: true }));
                                  setExpandedSemesters((prev) => ({ ...prev, [semKey]: true }));
                                  setTimeout(() => document.getElementById('ue-title-input')?.focus(), 50);
                                }}
                                className="text-[11px] font-bold text-[#FF5218] hover:underline cursor-pointer"
                              >
                                + UE ici
                              </button>
                            </div>
                          </div>
                          {isSemOpen && semUes.map((ue) => {
                            const linkedCourse = courseByUeCode.get(ue.code.toUpperCase());
                            return (
                              <div
                                key={`${fil.id}-${ue.code}`}
                                className="px-10 sm:px-14 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                              >
                                <span className="flex items-center gap-2 text-[#141413] font-medium min-w-0">
                                  <GripVertical className="w-3.5 h-3.5 text-[#BDB8AF] shrink-0" />
                                  <span className="truncate">
                                    <strong className="font-mono">{ue.code}</strong> · {ue.title}
                                  </span>
                                </span>
                                <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto max-w-full">
                                  <span className="text-[11px] font-mono text-[#6E6B65]">
                                    {ue.credits} cr.
                                  </span>
                                  <Badge
                                    variant="secondary"
                                    className={`px-2 py-0.5 rounded text-[10px] font-bold h-auto ${
                                      ue.status === 'Publiée'
                                        ? 'bg-[#EAF7EF] text-[#1D9A56]'
                                        : 'bg-[#F1EFEA] text-[#6E6B65]'
                                    }`}
                                  >
                                    {ue.status}
                                  </Badge>
                                  {linkedCourse ? (
                                    <Link
                                      href={`/admin/cours/${linkedCourse.id}`}
                                      className="px-2.5 py-1 rounded-lg bg-[#141413] hover:bg-[#2A2926] text-white text-[11px] font-bold"
                                    >
                                      Ouvrir le cours ({linkedCourse.lessonCount})
                                    </Link>
                                  ) : (
                                    <Button
                                      type="button"
                                      size="xs"
                                      onClick={() => openCreateCourseForUe(ue)}
                                      className="h-6 px-2.5 rounded-lg bg-[#FF5218] hover:bg-[#E0430F] text-white text-[11px] font-bold cursor-pointer"
                                    >
                                      + Créer le cours
                                    </Button>
                                  )}
                                  <Button
                                    type="button"
                                    variant="link"
                                    onClick={() => setEditUe({ ...ue })}
                                    className="h-auto p-0 text-xs font-bold text-[#D94312] cursor-pointer"
                                  >
                                    Modifier
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon-xs"
                                    onClick={() => void handleDeleteUe(ue.code, ue.title)}
                                    aria-label={`Supprimer ${ue.code}`}
                                    className="h-7 w-7 rounded-lg text-[#D9383A] hover:bg-[#FEECEE] cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </Button>
                                  <Link
                                    href={`/renforcement/ue/${ue.code}`}
                                    className="text-xs font-semibold text-[#141413] hover:text-[#FF5218]"
                                  >
                                    Voir ↗
                                  </Link>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      );
                    })}
                    {isFilOpen && fil.code.toUpperCase() === 'IDA' && (
                      <div className="px-11 py-3 flex items-center justify-between text-xs text-[#6E6B65]">
                        <span className="flex items-center gap-2">
                          <GripVertical className="w-3.5 h-3.5 text-[#BDB8AF]" />
                          S6 · L3 — projet tuteuré, sans examen écrit
                        </span>
                        <Badge
                          variant="secondary"
                          className="px-2 py-0.5 rounded bg-[#F1EFEA] text-[#6E6B65] text-[10px] font-bold h-auto"
                        >
                          Non couvert
                        </Badge>
                      </div>
                    )}
                  </div>
                  );
                })}
              </Card>

              {/* Right Nouvelle UE Form */}
              <Card className="lg:col-span-4 rounded-2xl border border-[#E8E5DE] ring-0 py-0 shadow-none">
                <CardContent className="p-6">
                  <form onSubmit={handleCreateUe} className="space-y-4">
                    <div>
                      <h2 className="text-base font-extrabold text-[#141413]">Nouvelle UE</h2>
                      <p className="text-[11px] text-[#6E6B65] mt-0.5">
                        Crée la matière ici, puis clique sur <strong className="text-[#141413]">+ Créer le cours</strong> à côté d&apos;elle pour ajouter vidéos et PDF.
                      </p>
                    </div>

                    <div className="space-y-1">
                      <Label htmlFor="ue-sem" className="text-xs font-semibold text-[#141413]">
                        Semestre
                      </Label>
                      <Select
                        value={activeSemester}
                        onValueChange={(value) => {
                          if (value !== null) {
                            setSemester(value);
                            setCode(suggestUeCode(value, ues));
                          }
                        }}
                      >
                        <SelectTrigger
                          id="ue-sem"
                          className="w-full !h-10 px-3 rounded-xl border-[#D8D4CC] bg-white text-xs"
                        >
                          <SelectValue>{activeSemester}</SelectValue>
                        </SelectTrigger>
                        <SelectContent className="rounded-xl border-[#E8E5DE] bg-white">
                          {semesterOptions.map((sem) => (
                            <SelectItem key={sem} value={sem} className="text-xs">
                              {sem}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1">
                      <Label htmlFor="ue-code" className="text-xs font-semibold text-[#141413]">
                        Code
                      </Label>
                      <Input
                        id="ue-code"
                        type="text"
                        required
                        value={code}
                        onChange={(e) => setCode(e.target.value)}
                        className="h-10 px-3 rounded-xl border-[#D8D4CC] text-xs font-mono"
                      />
                    </div>

                    <div className="space-y-1">
                      <Label
                        htmlFor="ue-title-input"
                        className="text-xs font-semibold text-[#141413]"
                      >
                        Intitulé
                      </Label>
                      <Input
                        id="ue-title-input"
                        type="text"
                        required
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        placeholder="Intitulé de l'UE"
                        className="h-10 px-3 rounded-xl border-[#D8D4CC] text-xs"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <Label htmlFor="ue-year" className="text-xs font-semibold text-[#141413]">
                          Année académique
                        </Label>
                        <button
                          type="button"
                          onClick={() => setAddingYear((prev) => !prev)}
                          className="text-[11px] font-bold text-[#FF5218] hover:underline cursor-pointer"
                        >
                          {addingYear ? 'Annuler' : '+ Ajouter une année'}
                        </button>
                      </div>
                      <Select
                        value={academicYear}
                        onValueChange={(value) => {
                          if (value !== null) setAcademicYear(value);
                        }}
                      >
                        <SelectTrigger
                          id="ue-year"
                          className="w-full !h-10 px-3 rounded-xl border-[#D8D4CC] bg-white text-xs"
                        >
                          <SelectValue>{academicYear}</SelectValue>
                        </SelectTrigger>
                        <SelectContent className="rounded-xl border-[#E8E5DE] bg-white">
                          {yearOptions.map((yr) => (
                            <SelectItem key={yr} value={yr} className="text-xs">
                              {yr}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {addingYear && (
                        <div className="flex items-center gap-2 pt-1">
                          <Input
                            type="text"
                            value={newYearInput}
                            onChange={(e) => setNewYearInput(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleAddCustomYear();
                              }
                            }}
                            placeholder="Ex. 2032 ou 2032-2033"
                            className="h-9 px-3 rounded-xl border-[#D8D4CC] text-xs font-mono"
                          />
                          <Button
                            type="button"
                            size="xs"
                            onClick={handleAddCustomYear}
                            className="h-9 px-3 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold shrink-0 cursor-pointer"
                          >
                            OK
                          </Button>
                        </div>
                      )}
                    </div>

                    <Button
                      type="submit"
                      className="w-full h-10 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
                    >
                      Créer l&apos;UE
                    </Button>
                  </form>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* TAB 2: Contenus par UE */}
          <TabsContent value="contenus" className="mt-0 space-y-4">
            <Card className="rounded-2xl border border-[#E8E5DE] ring-0 py-0 shadow-none">
              <CardContent className="p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-extrabold text-[#141413]">
                      Contenus de renforcement par UE ({renforcementCourses.length})
                    </h2>
                    <p className="text-xs text-[#6E6B65]">
                      Cours complets UNCHK avec vidéos, chapitres, exercices corrigés et quiz d&apos;évaluation.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <PdfCourseImportModal
                      kind="reinforcement"
                      ueOptions={ues}
                      triggerLabel="Importer un PDF"
                      triggerClassName="px-3.5 h-9 rounded-xl border-[#141413] bg-white hover:bg-[#FAF8F5] text-[#141413] text-xs font-bold gap-1.5 cursor-pointer"
                    />
                    <Button
                      type="button"
                      onClick={() => {
                        if (ues.length > 0) {
                          setNewCourseUe(ues[0].code);
                          setNewCourseSemester(ues[0].semester);
                        }
                        setAddCourseOpen(true);
                      }}
                      className="px-3.5 h-9 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold gap-1.5 cursor-pointer shadow-xs"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Nouveau cours de renforcement</span>
                    </Button>
                  </div>
                </div>

                {renforcementCourses.length === 0 ? (
                  <div className="p-8 text-center rounded-xl border border-dashed border-[#D8D4CC] bg-[#FAF8F5] space-y-2">
                    <p className="text-sm font-bold text-[#141413]">Aucun cours de renforcement configuré</p>
                    <p className="text-xs text-[#6E6B65]">
                      Crée un premier cours pour une UE du référentiel pour y ajouter des chapitres et des vidéos.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-[#F1EFEA]">
                    {renforcementCourses.map((rc) => {
                      const ueFcCount = (state?.flashcards ?? []).filter(
                        (fc) => fc.ueCode === rc.ueCode
                      ).length;
                      return (
                      <div key={rc.id} className="py-4 flex flex-wrap items-center justify-between gap-4">
                        <div className="space-y-1.5 min-w-0 max-w-xl">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-[#FFF4EE] text-[#FF5218] border border-[#F3D7B6]">
                              {rc.ueCode}
                            </span>
                            <Badge variant="outline" className="text-[10px] font-bold text-[#6E6B65]">
                              {rc.semester} · {rc.level}
                            </Badge>
                            <Badge variant="outline" className="text-[10px] font-bold text-[#6E6B65]">
                              {rc.technology}
                            </Badge>
                            <button
                              type="button"
                              onClick={() => void handleToggleCourseStatus(rc.id)}
                              title="Cliquer pour changer le statut"
                              className="cursor-pointer"
                            >
                              <Badge
                                variant="secondary"
                                className={`px-2 py-0.5 rounded text-[10px] font-bold h-auto transition-colors ${
                                  rc.status === 'Publié'
                                    ? 'bg-[#EAF7EF] text-[#1D9A56] hover:bg-[#D4EFE0]'
                                    : 'bg-[#F1EFEA] text-[#6E6B65] hover:bg-[#E8E5DE]'
                                }`}
                              >
                                {rc.status}
                              </Badge>
                            </button>
                          </div>
                          <h3 className="text-sm font-extrabold text-[#141413]">
                            {rc.title}
                          </h3>
                          <p className="text-xs text-[#6E6B65] line-clamp-1">
                            {rc.subtitle}
                          </p>
                          <p className="text-[11px] text-[#8C887E]">
                            {rc.chapters.length} chapitres · {rc.lessonCount} leçons · {rc.quizCount} quiz · {ueFcCount} flashcard{ueFcCount > 1 ? 's' : ''} · Durée totale : {rc.totalDuration}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto max-w-full">
                          <Button
                            type="button"
                            variant="outline"
                            size="xs"
                            onClick={() => openAiFlashcardsModal(rc.id, rc.ueCode)}
                            className="px-2.5 h-8 rounded-lg border-[#F3D7B6] bg-[#FFF4EE] text-xs font-bold text-[#FF5218] hover:bg-[#FFE8DC] cursor-pointer"
                          >
                            <Sparkles className="w-3.5 h-3.5 mr-1" />
                            Générer IA
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="xs"
                            onClick={() => {
                              if (rc.ueCode) setFcUe(rc.ueCode);
                              setAddFcOpen(true);
                            }}
                            className="px-2.5 h-8 rounded-lg border-[#D8D4CC] text-xs font-bold text-[#141413] hover:border-[#FF5218] hover:text-[#FF5218] cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5 mr-1" />
                            Flashcard ({ueFcCount})
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="xs"
                            onClick={() => setEditCourse({ ...rc })}
                            className="px-2.5 h-8 rounded-lg border-[#D8D4CC] text-xs font-bold text-[#141413] hover:border-[#141413] cursor-pointer"
                          >
                            <Edit className="w-3.5 h-3.5 mr-1" />
                            Paramètres
                          </Button>
                          <Button
                            nativeButton={false}
                            size="xs"
                            render={
                              <Link
                                href={`/admin/cours/${rc.id}`}
                                className="px-3 h-8 rounded-lg bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold"
                              />
                            }
                          >
                            Éditer chapitres &amp; PDF
                          </Button>
                          <Link
                            href={`/renforcement/ue/${rc.ueCode}`}
                            target="_blank"
                            className="text-xs font-bold text-[#D94312] hover:underline px-1"
                          >
                            Voir ↗
                          </Link>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            onClick={() => void handleDeleteCourse(rc.id, rc.title)}
                            aria-label={`Supprimer ${rc.title}`}
                            className="h-8 w-8 rounded-lg text-[#D9383A] hover:bg-[#FEECEE] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 3: Questions d'examen & Flashcards */}
          <TabsContent value="questions" className="mt-0 space-y-6">
            <Card className="rounded-2xl border border-[#E8E5DE] ring-0 py-0 shadow-none">
              <CardContent className="p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-extrabold text-[#141413]">
                      Questions probables d&apos;examen ({filteredPqs.length})
                    </h2>
                    <p className="text-xs text-[#6E6B65]">
                      Sujets récurrents et corrigés modèles affichés dans la prépa examen UNCHK.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
                    <Select
                      value={pqFilterUe}
                      onValueChange={(v) => {
                        if (v !== null) setPqFilterUe(v);
                      }}
                    >
                      <SelectTrigger className="w-full sm:w-52 sm:max-w-[260px] !h-10 sm:!h-9 px-3 rounded-xl border-[#D8D4CC] bg-white text-xs">
                        <SelectValue className="truncate">
                          {pqFilterUe === 'Tous' ? 'Toutes UE' : formatUeLabel(pqFilterUe)}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent
                        align="start"
                        alignItemWithTrigger={false}
                        className="w-auto min-w-72 max-w-[min(92vw,420px)] rounded-xl border-[#E8E5DE] bg-white"
                      >
                        <SelectItem value="Tous" className="text-xs">Toutes UE</SelectItem>
                        {ueCodes.map((c) => (
                          <SelectItem key={c} value={c} className="text-xs">
                            {renderUeOption(c)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    <Button
                      type="button"
                      onClick={() => setAddPqOpen(true)}
                      className="w-full sm:w-auto px-3.5 h-10 sm:h-9 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Question probable</span>
                    </Button>
                  </div>
                </div>

                <div className="space-y-3">
                  {filteredPqs.map((pq) => (
                    <div
                      key={pq.id}
                      className="p-4 rounded-xl border border-[#E8E5DE] flex items-start justify-between gap-4"
                    >
                      <div className="space-y-1">
                        <p className="text-[11px] font-medium text-[#6E6B65]">
                          <span className="font-mono font-bold text-[#FF5218]">{pq.ueCode}</span>
                          {ueByCode.get(pq.ueCode)?.title ? (
                            <span> · {ueByCode.get(pq.ueCode)?.title}</span>
                          ) : null}
                        </p>
                        <p className="text-sm font-bold text-[#141413]">{pq.question}</p>
                        <p className="text-xs text-[#6E6B65] leading-relaxed">{pq.modelAnswer}</p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          onClick={() => setEditPq({ ...pq })}
                          aria-label="Modifier cette question"
                          className="h-8 w-8 rounded-lg text-[#141413] hover:bg-[#F1EFEA] cursor-pointer"
                        >
                          <Edit className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          onClick={() => handleDeleteProbableQuestion(pq.id)}
                          aria-label="Supprimer cette question"
                          className="h-8 w-8 rounded-lg text-[#D9383A] hover:bg-[#FEECEE] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Card className="rounded-2xl border border-[#E8E5DE] ring-0 py-0 shadow-none">
              <CardContent className="p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-extrabold text-[#141413]">
                      Flashcards de révision ({filteredFcs.length})
                    </h2>
                    <p className="text-xs text-[#6E6B65]">
                      Cartes recto / verso pour la mémorisation rapide avant partiels.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                    <Select
                      value={fcFilterUe}
                      onValueChange={(v) => {
                        if (v !== null) setFcFilterUe(v);
                      }}
                    >
                      <SelectTrigger className="w-full sm:w-52 sm:max-w-[260px] !h-10 sm:!h-9 px-3 rounded-xl border-[#D8D4CC] bg-white text-xs">
                        <SelectValue className="truncate">
                          {fcFilterUe === 'Tous' ? 'Toutes UE' : formatUeLabel(fcFilterUe)}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent
                        align="start"
                        alignItemWithTrigger={false}
                        className="w-auto min-w-72 max-w-[min(92vw,420px)] rounded-xl border-[#E8E5DE] bg-white"
                      >
                        <SelectItem value="Tous" className="text-xs">Toutes UE</SelectItem>
                        {ueCodes.map((c) => (
                          <SelectItem key={c} value={c} className="text-xs">
                            {renderUeOption(c)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() =>
                        openAiFlashcardsModal(
                          undefined,
                          fcFilterUe !== 'Tous' ? fcFilterUe : undefined
                        )
                      }
                      className="px-3.5 h-9 rounded-xl border-[#F3D7B6] bg-[#FFF4EE] hover:bg-[#FFE8DC] text-[#FF5218] text-xs font-bold gap-1.5 cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Générer par IA</span>
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        if (fcFilterUe !== 'Tous') setFcUe(fcFilterUe);
                        setAddFcOpen(true);
                      }}
                      className="px-3.5 h-9 rounded-xl border-[#D8D4CC] text-xs font-bold gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Nouvelle flashcard</span>
                    </Button>
                  </div>
                </div>

                {filteredFcs.length === 0 ? (
                  <p className="text-xs text-[#6E6B65] py-4 text-center border border-dashed border-[#E8E5DE] rounded-xl bg-[#FAF8F5]">
                    Aucune flashcard pour ce filtre.
                  </p>
                ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {filteredFcs.map((fc) => (
                    <div
                      key={fc.id}
                      className="p-4 rounded-xl border border-[#E8E5DE] bg-[#FAF8F5] flex items-start justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge
                            variant="secondary"
                            className="bg-white text-[#141413] font-mono text-[10px] font-bold px-2 py-0.5 rounded h-auto"
                          >
                            {fc.ueCode}
                          </Badge>
                          {ueByCode.get(fc.ueCode)?.title ? (
                            <span className="text-[11px] text-[#6E6B65] truncate max-w-[220px]">
                              {ueByCode.get(fc.ueCode)?.title}
                            </span>
                          ) : null}
                        </div>
                        <p className="text-xs font-bold text-[#141413] pt-1">{fc.front}</p>
                        <p className="text-xs text-[#6E6B65]">{fc.back}</p>
                        {fc.hint && (
                          <p className="text-[11px] text-[#B45309] italic pt-0.5">
                            Indice : {fc.hint}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          onClick={() => setEditFc({ ...fc })}
                          aria-label="Modifier flashcard"
                          className="h-7 w-7 rounded-lg text-[#141413] hover:bg-[#E8E5DE] cursor-pointer"
                        >
                          <Edit className="w-3 h-3" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          onClick={() => handleDeleteFlashcard(fc.id)}
                          aria-label="Supprimer flashcard"
                          className="h-7 w-7 rounded-lg text-[#D9383A] hover:bg-[#FEECEE] shrink-0 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 4: Séances live Google Meet */}
          <TabsContent value="lives" className="mt-0">
            <Card className="rounded-2xl border border-[#E8E5DE] ring-0 py-0 shadow-none">
              <CardContent className="p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-extrabold text-[#141413]">
                      Séances Google Meet ({(state?.liveSessions ?? []).length})
                    </h2>
                    <p className="text-xs text-[#6E6B65]">
                      Planifie les directs hebdomadaires par UE et publie le lien replay après la séance.
                    </p>
                  </div>
                  <Button
                    type="button"
                    onClick={() => setAddLiveOpen(true)}
                    className="px-4 h-9 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold gap-1.5 cursor-pointer"
                  >
                    <Video className="w-3.5 h-3.5" />
                    <span>Planifier une séance</span>
                  </Button>
                </div>

                {gcalStatus && (
                  <div
                    className={`p-3.5 rounded-xl border flex flex-wrap items-center justify-between gap-3 text-xs ${
                      gcalStatus.configured
                        ? 'border-[#CBE9D6] bg-[#F3FBF6] text-[#17693B]'
                        : 'border-[#F3DFD3] bg-[#FFF8F4] text-[#8B4327]'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <Calendar className="w-4 h-4 shrink-0" />
                      {gcalStatus.configured ? (
                        <span>
                          <strong>Google Calendar connecté</strong> · les nouveaux lives génèrent automatiquement un lien Google Meet.
                        </span>
                      ) : (
                        <span>
                          <strong>Sync Google Calendar inactive</strong> · variables manquantes :{' '}
                          <span className="font-mono">{gcalStatus.missingEnvVars.join(', ')}</span>. Mode lien manuel actif.
                        </span>
                      )}
                    </div>
                    {!gcalStatus.configured && gcalStatus.hasClientCredentials && (
                      <Button
                        nativeButton={false}
                        render={
                          <a
                            href="/api/admin/google-calendar?action=connect"
                            className="px-3 h-8 rounded-lg bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold inline-flex items-center"
                          />
                        }
                      >
                        Connecter Google Calendar
                      </Button>
                    )}
                  </div>
                )}

                <div className="space-y-3">
                  {(state?.liveSessions ?? []).map((s) => {
                    const phase = computeSessionPhase(s);
                    return (
                    <div
                      key={s.id}
                      className="p-4 rounded-xl border border-[#E8E5DE] flex flex-wrap items-center justify-between gap-4"
                    >
                      <div className="space-y-1 min-w-0">
                        <p className="text-sm font-bold text-[#141413]">
                          <span className="font-mono text-[#FF5218]">{s.ueCode}</span> · {s.title}
                        </p>
                        <p className="text-xs text-[#6E6B65] truncate">
                          {s.dateLabel} · {s.timeLabel}
                          {s.durationMinutes ? ` (${s.durationMinutes} min)` : ''} · {s.meetUrl}
                        </p>
                        {s.replayUrl && (
                          <p className="text-[11px] font-mono text-[#1D9A56] truncate">
                            Replay : {s.replayUrl}
                            {s.replayDuration ? ` (${s.replayDuration})` : ''}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-2 w-full lg:w-auto max-w-full flex-wrap">
                        {s.syncSource === 'google_calendar' && (
                          <Badge
                            variant="secondary"
                            className="px-2 py-1 rounded text-[11px] font-bold h-auto bg-[#EEF4FF] text-[#1D4ED8]"
                          >
                            Calendar sync
                          </Badge>
                        )}
                        <Badge
                          variant="secondary"
                          className={`px-2.5 py-1 rounded text-[11px] font-bold h-auto ${
                            phase === 'replay'
                              ? 'bg-[#EAF7EF] text-[#1D9A56]'
                              : phase === 'live'
                              ? 'bg-[#FEECEE] text-[#D9383A]'
                              : phase === 'awaiting_replay'
                              ? 'bg-[#F3F1EC] text-[#6E6B65]'
                              : 'bg-[#FFEFE8] text-[#D94312]'
                          }`}
                        >
                          {phase === 'replay'
                            ? 'Replay ajouté'
                            : phase === 'live'
                            ? 'En direct'
                            : phase === 'awaiting_replay'
                            ? 'Replay en attente'
                            : 'Planifiée'}
                        </Badge>
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          onClick={() => openEditLive(s)}
                          className="px-3 h-8 rounded-lg border-[#D8D4CC] text-xs font-bold cursor-pointer"
                        >
                          Modifier / Replay
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          onClick={() => handleDeleteLive(s.id)}
                          aria-label={`Supprimer ${s.title}`}
                          className="h-8 w-8 rounded-lg text-[#D9383A] hover:bg-[#FEECEE] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </div>
                    );
                  })}
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>

      {/* Add Filière Dialog */}
      <Dialog open={addFiliereOpen} onOpenChange={setAddFiliereOpen}>
        <DialogContent className="sm:max-w-md rounded-2xl border border-[#E8E5DE] bg-white p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-extrabold text-[#141413]">
              Ajouter une filière UNCHK
            </DialogTitle>
            <DialogDescription className="text-xs text-[#6E6B65]">
              Les filières ouvertes apparaissent sur le sélecteur public et le tableau de bord.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAddFiliere} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="fil-code" className="text-xs font-semibold text-[#141413]">
                Code court
              </Label>
              <Input
                id="fil-code"
                type="text"
                required
                value={filCode}
                onChange={(e) => setFilCode(e.target.value)}
                placeholder="Ex. MIC, AGN, CD"
                className="h-10 px-3 rounded-xl border-[#D8D4CC] text-xs font-mono uppercase"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="fil-name" className="text-xs font-semibold text-[#141413]">
                Nom complet
              </Label>
              <Input
                id="fil-name"
                type="text"
                required
                value={filName}
                onChange={(e) => setFilName(e.target.value)}
                placeholder="Ex. Multimédia, Internet et Communication"
                className="h-10 px-3 rounded-xl border-[#D8D4CC] text-sm"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="fil-status" className="text-xs font-semibold text-[#141413]">
                Statut d&apos;ouverture
              </Label>
              <Select
                value={filStatus}
                onValueChange={(v) => {
                  if (v === 'Ouverte' || v === 'Bientôt') setFilStatus(v);
                }}
              >
                <SelectTrigger id="fil-status" className="w-full !h-10 px-3 rounded-xl border-[#D8D4CC] bg-white text-xs">
                  <SelectValue>{filStatus}</SelectValue>
                </SelectTrigger>
                <SelectContent className="rounded-xl border-[#E8E5DE] bg-white">
                  <SelectItem value="Ouverte" className="text-xs">Ouverte</SelectItem>
                  <SelectItem value="Bientôt" className="text-xs">Bientôt</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <DialogFooter className="bg-transparent border-t-0 p-0 m-0 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setAddFiliereOpen(false)}
                className="rounded-xl border-[#D8D4CC] text-xs font-bold cursor-pointer"
              >
                Annuler
              </Button>
              <Button
                type="submit"
                className="rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
              >
                Ajouter la filière
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Filière Dialog */}
      <Dialog open={Boolean(editFiliere)} onOpenChange={(o) => !o && setEditFiliere(null)}>
        <DialogContent className="sm:max-w-md rounded-2xl border border-[#E8E5DE] bg-white p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-extrabold text-[#141413]">
              Modifier la filière ({editFiliere?.code})
            </DialogTitle>
          </DialogHeader>
          {editFiliere && (
            <form onSubmit={handleUpdateFiliere} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="ef-name" className="text-xs font-semibold text-[#141413]">
                  Nom de la filière
                </Label>
                <Input
                  id="ef-name"
                  type="text"
                  required
                  value={editFiliere.name}
                  onChange={(e) => setEditFiliere({ ...editFiliere, name: e.target.value })}
                  className="h-10 px-3 rounded-xl border-[#D8D4CC] text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ef-status" className="text-xs font-semibold text-[#141413]">
                  Statut
                </Label>
                <Select
                  value={editFiliere.status}
                  onValueChange={(v) => {
                    if (v === 'Ouverte' || v === 'Bientôt') {
                      setEditFiliere({ ...editFiliere, status: v });
                    }
                  }}
                >
                  <SelectTrigger id="ef-status" className="w-full !h-10 px-3 rounded-xl border-[#D8D4CC] bg-white text-xs">
                    <SelectValue>{editFiliere.status}</SelectValue>
                  </SelectTrigger>
                  <SelectContent className="rounded-xl border-[#E8E5DE] bg-white">
                    <SelectItem value="Ouverte" className="text-xs">Ouverte</SelectItem>
                    <SelectItem value="Bientôt" className="text-xs">Bientôt</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <DialogFooter className="bg-transparent border-t-0 p-0 m-0 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditFiliere(null)}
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
          )}
        </DialogContent>
      </Dialog>

      {/* Edit UE Dialog */}
      <Dialog open={Boolean(editUe)} onOpenChange={(o) => !o && setEditUe(null)}>
        <DialogContent className="sm:max-w-md rounded-2xl border border-[#E8E5DE] bg-white p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-extrabold text-[#141413]">
              Modifier l&apos;UE {editUe?.code}
            </DialogTitle>
          </DialogHeader>
          {editUe && (
            <form onSubmit={handleUpdateUe} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="eue-title" className="text-xs font-semibold text-[#141413]">
                  Intitulé
                </Label>
                <Input
                  id="eue-title"
                  type="text"
                  required
                  value={editUe.title}
                  onChange={(e) => setEditUe({ ...editUe, title: e.target.value })}
                  className="h-10 px-3 rounded-xl border-[#D8D4CC] text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="eue-credits" className="text-xs font-semibold text-[#141413]">
                    Crédits ECTS
                  </Label>
                  <Input
                    id="eue-credits"
                    type="number"
                    min={1}
                    value={editUe.credits}
                    onChange={(e) => setEditUe({ ...editUe, credits: Number(e.target.value) || 5 })}
                    className="h-10 px-3 rounded-xl border-[#D8D4CC] text-xs font-mono"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="eue-status" className="text-xs font-semibold text-[#141413]">
                    Statut
                  </Label>
                  <Select
                    value={editUe.status}
                    onValueChange={(v) => {
                      if (v === 'Publiée' || v === 'Brouillon') {
                        setEditUe({ ...editUe, status: v });
                      }
                    }}
                  >
                    <SelectTrigger id="eue-status" className="w-full !h-10 px-3 rounded-xl border-[#D8D4CC] bg-white text-xs">
                      <SelectValue>{editUe.status}</SelectValue>
                    </SelectTrigger>
                    <SelectContent className="rounded-xl border-[#E8E5DE] bg-white">
                      <SelectItem value="Publiée" className="text-xs">Publiée</SelectItem>
                      <SelectItem value="Brouillon" className="text-xs">Brouillon</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="flex items-center gap-2.5 pt-1">
                <Checkbox
                  id="eue-prep"
                  checked={editUe.examPrepReady}
                  onCheckedChange={(checked) =>
                    setEditUe({ ...editUe, examPrepReady: Boolean(checked) })
                  }
                />
                <Label htmlFor="eue-prep" className="text-xs font-medium text-[#141413] cursor-pointer">
                  Prépa examen &amp; sujets blancs prêts
                </Label>
              </div>
              <DialogFooter className="bg-transparent border-t-0 p-0 m-0 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditUe(null)}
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
          )}
        </DialogContent>
      </Dialog>

      {/* Add Probable Question Dialog */}
      <Dialog open={addPqOpen} onOpenChange={setAddPqOpen}>
        <DialogContent className="sm:max-w-lg rounded-2xl border border-[#E8E5DE] bg-white p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-extrabold text-[#141413]">
              Ajouter une question probable d&apos;examen
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleAddProbableQuestion} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="pq-ue" className="text-xs font-semibold text-[#141413]">
                UE ciblée
              </Label>
              <Select
                value={pqUe}
                onValueChange={(v) => {
                  if (v !== null) setPqUe(v);
                }}
              >
                <SelectTrigger id="pq-ue" className="w-full !h-10 px-3 rounded-xl border-[#D8D4CC] bg-white text-xs">
                  <SelectValue className="truncate">{formatUeLabel(pqUe)}</SelectValue>
                </SelectTrigger>
                <SelectContent
                  align="start"
                  alignItemWithTrigger={false}
                  className="w-auto min-w-72 max-w-[min(92vw,420px)] rounded-xl border-[#E8E5DE] bg-white"
                >
                  {ueCodes.map((c) => (
                    <SelectItem key={c} value={c} className="text-xs">
                      {renderUeOption(c)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pq-q" className="text-xs font-semibold text-[#141413]">
                Question d&apos;examen
              </Label>
              <Textarea
                id="pq-q"
                rows={2}
                required
                value={pqQuestion}
                onChange={(e) => setPqQuestion(e.target.value)}
                placeholder="Ex. Expliquer le modèle OSI et le rôle du protocole TCP."
                className="p-3 rounded-xl border-[#D8D4CC] text-xs"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pq-a" className="text-xs font-semibold text-[#141413]">
                Réponse modèle / barème
              </Label>
              <Textarea
                id="pq-a"
                rows={3}
                required
                value={pqAnswer}
                onChange={(e) => setPqAnswer(e.target.value)}
                placeholder="Points attendus par le correcteur..."
                className="p-3 rounded-xl border-[#D8D4CC] text-xs"
              />
            </div>
            <DialogFooter className="bg-transparent border-t-0 p-0 m-0 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setAddPqOpen(false)}
                className="rounded-xl border-[#D8D4CC] text-xs font-bold cursor-pointer"
              >
                Annuler
              </Button>
              <Button
                type="submit"
                className="rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
              >
                Ajouter la question
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Add Flashcard Dialog */}
      <Dialog open={addFcOpen} onOpenChange={setAddFcOpen}>
        <DialogContent className="sm:max-w-md rounded-2xl border border-[#E8E5DE] bg-white p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-extrabold text-[#141413]">
              Nouvelle flashcard UNCHK
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleAddFlashcard} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="fc-ue" className="text-xs font-semibold text-[#141413]">
                UE
              </Label>
              <Select
                value={fcUe}
                onValueChange={(v) => {
                  if (v !== null) setFcUe(v);
                }}
              >
                <SelectTrigger id="fc-ue" className="w-full !h-10 px-3 rounded-xl border-[#D8D4CC] bg-white text-xs">
                  <SelectValue className="truncate">{formatUeLabel(fcUe)}</SelectValue>
                </SelectTrigger>
                <SelectContent
                  align="start"
                  alignItemWithTrigger={false}
                  className="w-auto min-w-72 max-w-[min(92vw,420px)] rounded-xl border-[#E8E5DE] bg-white"
                >
                  {ueCodes.map((c) => (
                    <SelectItem key={c} value={c} className="text-xs">
                      {renderUeOption(c)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="fc-front" className="text-xs font-semibold text-[#141413]">
                Recto (question courte)
              </Label>
              <Input
                id="fc-front"
                type="text"
                required
                value={fcFront}
                onChange={(e) => setFcFront(e.target.value)}
                className="h-10 px-3 rounded-xl border-[#D8D4CC] text-xs"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="fc-back" className="text-xs font-semibold text-[#141413]">
                Verso (réponse clé)
              </Label>
              <Textarea
                id="fc-back"
                rows={2}
                required
                value={fcBack}
                onChange={(e) => setFcBack(e.target.value)}
                className="p-3 rounded-xl border-[#D8D4CC] text-xs"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="fc-hint" className="text-xs font-semibold text-[#141413]">
                Indice (facultatif)
              </Label>
              <Input
                id="fc-hint"
                type="text"
                value={fcHint}
                onChange={(e) => setFcHint(e.target.value)}
                placeholder="Ex. Pense à la différence entre création et lecture…"
                className="h-10 px-3 rounded-xl border-[#D8D4CC] text-xs"
              />
            </div>
            <DialogFooter className="bg-transparent border-t-0 p-0 m-0 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setAddFcOpen(false)}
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

      {/* Add Live Session Dialog */}
      <Dialog open={addLiveOpen} onOpenChange={setAddLiveOpen}>
        <DialogContent className="sm:max-w-lg rounded-2xl border border-[#E8E5DE] bg-white p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-extrabold text-[#141413]">
              Planifier une séance Google Meet
            </DialogTitle>
            <DialogDescription className="text-xs text-[#6E6B65]">
              {gcalStatus?.configured
                ? 'Le lien Google Meet peut être généré automatiquement dans ton Google Calendar.'
                : 'Renseigne la date, l’heure (GMT) et un lien HTTPS Google Meet valide.'}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAddLive} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-[1fr_132px] gap-3">
              <div className="space-y-1.5 min-w-0">
                <Label htmlFor="live-ue" className="text-xs font-semibold text-[#141413]">UE</Label>
                <Select
                  value={liveUe}
                  onValueChange={(v) => {
                    if (v !== null) setLiveUe(v);
                  }}
                >
                  <SelectTrigger id="live-ue" className="w-full !h-10 px-3 rounded-xl border-[#D8D4CC] bg-white text-xs">
                    <SelectValue className="truncate">{formatUeLabel(liveUe)}</SelectValue>
                  </SelectTrigger>
                  <SelectContent
                    align="start"
                    alignItemWithTrigger={false}
                    className="w-auto min-w-72 max-w-[min(92vw,420px)] rounded-xl border-[#E8E5DE] bg-white"
                  >
                    {ueCodes.map((c) => (
                      <SelectItem key={c} value={c} className="text-xs">
                        {renderUeOption(c)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="live-duration" className="text-xs font-semibold text-[#141413]">Durée (minutes)</Label>
                <Select
                  value={liveDuration}
                  onValueChange={(v) => {
                    if (v !== null) setLiveDuration(v);
                  }}
                >
                  <SelectTrigger id="live-duration" className="w-full !h-10 px-3 rounded-xl border-[#D8D4CC] bg-white text-xs">
                    <SelectValue>{liveDuration} min</SelectValue>
                  </SelectTrigger>
                  <SelectContent className="rounded-xl border-[#E8E5DE] bg-white">
                    {['45', '60', '75', '90', '120'].map((m) => (
                      <SelectItem key={m} value={m} className="text-xs">{m} min</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="live-date" className="text-xs font-semibold text-[#141413]">Date</Label>
                <Input
                  id="live-date"
                  type="date"
                  required
                  value={liveDateInput}
                  onChange={(e) => setLiveDateInput(e.target.value)}
                  className="h-10 px-3 rounded-xl border-[#D8D4CC] text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="live-time" className="text-xs font-semibold text-[#141413]">Heure (GMT)</Label>
                <Input
                  id="live-time"
                  type="time"
                  required
                  value={liveTimeInput}
                  onChange={(e) => setLiveTimeInput(e.target.value)}
                  className="h-10 px-3 rounded-xl border-[#D8D4CC] text-xs"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="live-title" className="text-xs font-semibold text-[#141413]">
                Thème de la séance
              </Label>
              <Input
                id="live-title"
                type="text"
                required
                value={liveTitle}
                onChange={(e) => setLiveTitle(e.target.value)}
                placeholder="Ex. Correction sujet blanc INF351"
                className="h-10 px-3 rounded-xl border-[#D8D4CC] text-sm"
              />
            </div>
            {gcalStatus?.configured && (
              <label className="flex items-center gap-2.5 p-3 rounded-xl border border-[#E8E5DE] bg-[#FAF8F5] cursor-pointer">
                <Checkbox
                  checked={liveAutoMeet}
                  onCheckedChange={(checked) => setLiveAutoMeet(Boolean(checked))}
                />
                <span className="text-xs font-semibold text-[#141413]">
                  Générer automatiquement le lien Google Meet via Google Calendar
                </span>
              </label>
            )}
            {(!liveAutoMeet || !gcalStatus?.configured) && (
              <div className="space-y-1.5">
                <Label htmlFor="live-url" className="text-xs font-semibold text-[#141413]">
                  Lien Google Meet (manuel)
                </Label>
                <Input
                  id="live-url"
                  type="url"
                  required
                  value={liveMeetUrl}
                  onChange={(e) => setLiveMeetUrl(e.target.value)}
                  placeholder="https://meet.google.com/xxx-xxxx-xxx"
                  className="h-10 px-3 rounded-xl border-[#D8D4CC] text-xs font-mono"
                />
              </div>
            )}
            <DialogFooter className="bg-transparent border-t-0 p-0 m-0 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setAddLiveOpen(false)}
                className="rounded-xl border-[#D8D4CC] text-xs font-bold cursor-pointer"
              >
                Annuler
              </Button>
              <Button
                type="submit"
                disabled={liveSubmitting}
                className="rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold cursor-pointer"
              >
                {liveSubmitting && <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />}
                Planifier la séance
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit / Replay Live Session Dialog */}
      <Dialog open={Boolean(editLive)} onOpenChange={(o) => !o && setEditLive(null)}>
        <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl border border-[#E8E5DE] bg-white p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-extrabold text-[#141413]">
              Modifier séance &amp; vidéo Replay ({editLive ? formatUeLabel(editLive.ueCode) : ''})
            </DialogTitle>
          </DialogHeader>
          {editLive && (
            <form onSubmit={handleUpdateLive} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="el-title" className="text-xs font-semibold text-[#141413]">Titre</Label>
                <Input
                  id="el-title"
                  type="text"
                  required
                  value={editLive.title}
                  onChange={(e) => setEditLive({ ...editLive, title: e.target.value })}
                  className="h-10 px-3 rounded-xl border-[#D8D4CC] text-sm"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="el-date-iso" className="text-xs font-semibold text-[#141413]">Date</Label>
                  <Input
                    id="el-date-iso"
                    type="date"
                    value={editLiveDate}
                    onChange={(e) => setEditLiveDate(e.target.value)}
                    className="h-10 px-3 rounded-xl border-[#D8D4CC] text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="el-time-iso" className="text-xs font-semibold text-[#141413]">Heure (GMT)</Label>
                  <Input
                    id="el-time-iso"
                    type="time"
                    value={editLiveTime}
                    onChange={(e) => setEditLiveTime(e.target.value)}
                    className="h-10 px-3 rounded-xl border-[#D8D4CC] text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="el-dur" className="text-xs font-semibold text-[#141413]">Durée</Label>
                  <Select
                    value={editLiveDuration}
                    onValueChange={(v) => {
                      if (v !== null) setEditLiveDuration(v);
                    }}
                  >
                    <SelectTrigger id="el-dur" className="w-full !h-10 px-3 rounded-xl border-[#D8D4CC] bg-white text-xs">
                      <SelectValue>{editLiveDuration} min</SelectValue>
                    </SelectTrigger>
                    <SelectContent className="rounded-xl border-[#E8E5DE] bg-white">
                      {['45', '60', '75', '90', '120'].map((m) => (
                        <SelectItem key={m} value={m} className="text-xs">{m} min</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="el-status" className="text-xs font-semibold text-[#141413]">Statut</Label>
                  <Select
                    value={editLive.status}
                    onValueChange={(v) => {
                      if (v === 'upcoming' || v === 'replay') setEditLive({ ...editLive, status: v });
                    }}
                  >
                    <SelectTrigger id="el-status" className="w-full !h-10 px-3 rounded-xl border-[#D8D4CC] bg-white text-xs">
                      <SelectValue>
                        {editLive.status === 'replay' ? 'Replay ajouté' : 'Planifiée'}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent className="rounded-xl border-[#E8E5DE] bg-white">
                      <SelectItem value="upcoming" className="text-xs">Planifiée</SelectItem>
                      <SelectItem value="replay" className="text-xs">Replay ajouté</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="el-rpdur" className="text-xs font-semibold text-[#141413]">Durée du replay</Label>
                  <Input
                    id="el-rpdur"
                    type="text"
                    value={editLive.replayDuration ?? ''}
                    onChange={(e) => setEditLive({ ...editLive, replayDuration: e.target.value })}
                    placeholder="Ex. 1h 15"
                    className="h-10 px-3 rounded-xl border-[#D8D4CC] text-xs"
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="el-meet" className="text-xs font-semibold text-[#141413]">
                  Lien Google Meet
                </Label>
                <Input
                  id="el-meet"
                  type="url"
                  value={editLive.meetUrl}
                  onChange={(e) => setEditLive({ ...editLive, meetUrl: e.target.value })}
                  className="h-10 px-3 rounded-xl border-[#D8D4CC] text-xs font-mono"
                />
              </div>
              <div className="space-y-2 rounded-xl border border-[#E8E5DE] p-3.5 bg-white">
                <Label className="text-xs font-semibold text-[#141413]">
                  Vidéo Replay (YouTube non répertorié, Google Drive, ou upload MP4/WebM)
                </Label>
                <p className="text-[11px] text-[#6E6B65]">
                  Pour Google Drive, pense à partager le fichier en « Tous les utilisateurs disposant du lien ».
                </p>
                <VideoSourceInput
                  videoUrl={editLive.replayUrl ?? ''}
                  fileName={editLive.replayUrl ? `${editLive.ueCode}-replay` : ''}
                  sourceType={
                    editLive.replayUrl?.startsWith('/api/videos/') ? 'upload' : 'url'
                  }
                  previewTitle={`Replay · ${editLive.title}`}
                  onChange={(next) =>
                    setEditLive({
                      ...editLive,
                      replayUrl: next.videoUrl,
                      status: next.videoUrl ? 'replay' : editLive.status,
                    })
                  }
                />
              </div>
              <DialogFooter className="bg-transparent border-t-0 p-0 m-0 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditLive(null)}
                  className="rounded-xl border-[#D8D4CC] text-xs font-bold cursor-pointer"
                >
                  Annuler
                </Button>
                <Button
                  type="submit"
                  disabled={editLiveSubmitting}
                  className="rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
                >
                  {editLiveSubmitting && <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />}
                  Enregistrer
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Add Reinforcement Course Dialog */}
      <Dialog open={addCourseOpen} onOpenChange={setAddCourseOpen}>
        <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl border border-[#E8E5DE] bg-white p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-extrabold text-[#141413]">
              Nouveau cours de renforcement UNCHK
            </DialogTitle>
            <DialogDescription className="text-xs text-[#6E6B65]">
              Crée un contenu complet pour une unité d&apos;enseignement avec chapitres, vidéos et ressources.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateRenforcementCourse} className="space-y-4 pt-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="rc-ue" className="text-xs font-semibold text-[#141413]">
                  Code de l&apos;UE
                </Label>
                {ues.length > 0 ? (
                  <Select
                    value={newCourseUe}
                    onValueChange={(val) => {
                      if (val) {
                        setNewCourseUe(val);
                        const match = ues.find((u) => u.code === val);
                        if (match) {
                          setNewCourseSemester(match.semester);
                          if (!newCourseTitle) setNewCourseTitle(match.title);
                        }
                      }
                    }}
                  >
                    <SelectTrigger id="rc-ue" className="w-full !h-10 px-3 rounded-xl border-[#D8D4CC] bg-white text-xs">
                      <SelectValue className="truncate">{formatUeLabel(newCourseUe)}</SelectValue>
                    </SelectTrigger>
                    <SelectContent
                      align="start"
                      alignItemWithTrigger={false}
                      className="w-auto min-w-72 max-w-[min(92vw,420px)] rounded-xl border-[#E8E5DE] bg-white"
                    >
                      {ues.map((u) => (
                        <SelectItem key={u.code} value={u.code} className="text-xs">
                          {renderUeOption(u.code)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <Input
                    id="rc-ue"
                    required
                    value={newCourseUe}
                    onChange={(e) => setNewCourseUe(e.target.value.toUpperCase())}
                    placeholder="INF351"
                    className="h-10 px-3 rounded-xl border-[#D8D4CC] text-xs font-mono"
                  />
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="rc-sem" className="text-xs font-semibold text-[#141413]">
                  Semestre
                </Label>
                <Select
                  value={newCourseSemester}
                  onValueChange={(v) => v && setNewCourseSemester(v)}
                >
                  <SelectTrigger id="rc-sem" className="w-full !h-10 px-3 rounded-xl border-[#D8D4CC] bg-white text-xs">
                    <SelectValue>{newCourseSemester}</SelectValue>
                  </SelectTrigger>
                  <SelectContent className="rounded-xl border-[#E8E5DE] bg-white">
                    {['S1', 'S2', 'S3', 'S4', 'S5'].map((s) => (
                      <SelectItem key={s} value={s} className="text-xs">
                        Semestre {s}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="rc-title" className="text-xs font-semibold text-[#141413]">
                Intitulé du cours
              </Label>
              <Input
                id="rc-title"
                required
                value={newCourseTitle}
                onChange={(e) => setNewCourseTitle(e.target.value)}
                placeholder="Ex. Programmation web avancée"
                className="h-10 px-3 rounded-xl border-[#D8D4CC] text-sm font-bold"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="rc-sub" className="text-xs font-semibold text-[#141413]">
                Sous-titre / Résumé
              </Label>
              <Input
                id="rc-sub"
                value={newCourseSubtitle}
                onChange={(e) => setNewCourseSubtitle(e.target.value)}
                placeholder="Ex. Architecture client-serveur, API REST Node.js/Express..."
                className="h-10 px-3 rounded-xl border-[#D8D4CC] text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="rc-lvl" className="text-xs font-semibold text-[#141413]">
                  Niveau
                </Label>
                <Select
                  value={newCourseLevel}
                  onValueChange={(v) => v && setNewCourseLevel(v as any)}
                >
                  <SelectTrigger id="rc-lvl" className="w-full !h-10 px-3 rounded-xl border-[#D8D4CC] bg-white text-xs">
                    <SelectValue>{newCourseLevel}</SelectValue>
                  </SelectTrigger>
                  <SelectContent className="rounded-xl border-[#E8E5DE] bg-white">
                    {['Débutant', 'Intermédiaire', 'Avancé'].map((lvl) => (
                      <SelectItem key={lvl} value={lvl} className="text-xs">
                        {lvl}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="rc-status" className="text-xs font-semibold text-[#141413]">
                  Statut initial
                </Label>
                <Select
                  value={newCourseStatus}
                  onValueChange={(v) => v && setNewCourseStatus(v as any)}
                >
                  <SelectTrigger id="rc-status" className="w-full !h-10 px-3 rounded-xl border-[#D8D4CC] bg-white text-xs">
                    <SelectValue>{newCourseStatus}</SelectValue>
                  </SelectTrigger>
                  <SelectContent className="rounded-xl border-[#E8E5DE] bg-white">
                    <SelectItem value="Publié" className="text-xs">Publié</SelectItem>
                    <SelectItem value="Brouillon" className="text-xs">Brouillon</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Video configuration with automatic duration detection */}
            <div className="space-y-3 rounded-xl border border-[#E8E5DE] p-4 bg-[#FAF8F5]">
              <div className="space-y-1">
                <p className="text-xs font-bold text-[#141413] flex items-center gap-1.5">
                  <Video className="w-4 h-4 text-[#FF5218]" />
                  <span>Vidéo d&apos;introduction (optionnelle)</span>
                </p>
                <p className="text-[11px] text-[#6E6B65]">
                  Téléverse un fichier vidéo ou colle un lien URL. La durée (heures / minutes) sera calculée et remplie automatiquement.
                </p>
              </div>

              <VideoSourceInput
                videoUrl={newCourseVideoUrl}
                fileName={newCourseVideoName}
                sourceType={newCourseSourceType}
                duration={newCourseDuration}
                previewTitle={newCourseTitle || 'Vidéo introductive'}
                onChange={(next) => {
                  setNewCourseVideoUrl(next.videoUrl);
                  setNewCourseVideoName(next.fileName);
                  setNewCourseSourceType(next.sourceType);
                  if (next.detectedDuration) {
                    setNewCourseDuration(next.detectedDuration);
                  }
                }}
                onDurationChange={(dur) => {
                  setNewCourseDuration(dur);
                }}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div className="space-y-1">
                  <Label htmlFor="rc-lesson-title" className="text-[11px] font-semibold text-[#141413]">
                    Titre de la première leçon
                  </Label>
                  <Input
                    id="rc-lesson-title"
                    value={newCourseLessonTitle}
                    onChange={(e) => setNewCourseLessonTitle(e.target.value)}
                    placeholder="Ex. Présentation générale du cours"
                    className="h-9 px-3 rounded-xl border-[#D8D4CC] bg-white text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="rc-dur" className="text-[11px] font-semibold text-[#141413] flex items-center justify-between">
                    <span>Durée de la vidéo</span>
                    <span className="text-[10px] text-[#1D9A56] font-normal flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      Auto-remplie
                    </span>
                  </Label>
                  <Input
                    id="rc-dur"
                    value={newCourseDuration}
                    onChange={(e) => setNewCourseDuration(e.target.value)}
                    placeholder="12:00 ou 1:15:30"
                    className="h-9 px-3 rounded-xl border-[#D8D4CC] bg-white text-xs font-mono font-bold"
                  />
                </div>
              </div>
            </div>

            <DialogFooter className="bg-transparent border-t-0 p-0 m-0 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setAddCourseOpen(false)}
                className="rounded-xl border-[#D8D4CC] text-xs font-bold cursor-pointer"
              >
                Annuler
              </Button>
              <Button
                type="submit"
                className="rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold cursor-pointer"
              >
                Créer le cours de renforcement
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Reinforcement Course Dialog */}
      <Dialog open={Boolean(editCourse)} onOpenChange={(o) => !o && setEditCourse(null)}>
        <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto rounded-2xl border border-[#E8E5DE] bg-white p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-extrabold text-[#141413]">
              Modifier paramètres du cours ({editCourse?.ueCode})
            </DialogTitle>
          </DialogHeader>
          {editCourse && (
            <form onSubmit={handleUpdateRenforcementCourse} className="space-y-4 pt-2">
              <div className="space-y-1.5">
                <Label htmlFor="ec-title" className="text-xs font-semibold text-[#141413]">
                  Titre du cours
                </Label>
                <Input
                  id="ec-title"
                  required
                  value={editCourse.title}
                  onChange={(e) => setEditCourse({ ...editCourse, title: e.target.value })}
                  className="h-10 px-3 rounded-xl border-[#D8D4CC] text-sm font-bold"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="ec-sub" className="text-xs font-semibold text-[#141413]">
                  Sous-titre / Descriptif
                </Label>
                <Input
                  id="ec-sub"
                  value={editCourse.subtitle}
                  onChange={(e) => setEditCourse({ ...editCourse, subtitle: e.target.value })}
                  className="h-10 px-3 rounded-xl border-[#D8D4CC] text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="ec-ue" className="text-xs font-semibold text-[#141413]">
                    Code UE
                  </Label>
                  <Input
                    id="ec-ue"
                    value={editCourse.ueCode ?? ''}
                    onChange={(e) => setEditCourse({ ...editCourse, ueCode: e.target.value.toUpperCase() })}
                    className="h-10 px-3 rounded-xl border-[#D8D4CC] text-xs font-mono font-bold uppercase"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="ec-sem" className="text-xs font-semibold text-[#141413]">
                    Semestre
                  </Label>
                  <Select
                    value={editCourse.semester ?? 'S5'}
                    onValueChange={(v) => v && setEditCourse({ ...editCourse, semester: v })}
                  >
                    <SelectTrigger id="ec-sem" className="w-full !h-10 px-3 rounded-xl border-[#D8D4CC] bg-white text-xs">
                      <SelectValue>{editCourse.semester ?? 'S5'}</SelectValue>
                    </SelectTrigger>
                    <SelectContent className="rounded-xl border-[#E8E5DE] bg-white">
                      {['S1', 'S2', 'S3', 'S4', 'S5'].map((s) => (
                        <SelectItem key={s} value={s} className="text-xs">
                          Semestre {s}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="ec-lvl" className="text-xs font-semibold text-[#141413]">
                    Niveau
                  </Label>
                  <Select
                    value={editCourse.level}
                    onValueChange={(v) => v && setEditCourse({ ...editCourse, level: v as any })}
                  >
                    <SelectTrigger id="ec-lvl" className="w-full !h-10 px-3 rounded-xl border-[#D8D4CC] bg-white text-xs">
                      <SelectValue>{editCourse.level}</SelectValue>
                    </SelectTrigger>
                    <SelectContent className="rounded-xl border-[#E8E5DE] bg-white">
                      {['Débutant', 'Intermédiaire', 'Avancé'].map((lvl) => (
                        <SelectItem key={lvl} value={lvl} className="text-xs">
                          {lvl}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="ec-status" className="text-xs font-semibold text-[#141413]">
                    Statut
                  </Label>
                  <Select
                    value={editCourse.status}
                    onValueChange={(v) => v && setEditCourse({ ...editCourse, status: v as any })}
                  >
                    <SelectTrigger id="ec-status" className="w-full !h-10 px-3 rounded-xl border-[#D8D4CC] bg-white text-xs">
                      <SelectValue>{editCourse.status}</SelectValue>
                    </SelectTrigger>
                    <SelectContent className="rounded-xl border-[#E8E5DE] bg-white">
                      <SelectItem value="Publié" className="text-xs">Publié</SelectItem>
                      <SelectItem value="Brouillon" className="text-xs">Brouillon</SelectItem>
                      <SelectItem value="Archivé" className="text-xs">Archivé</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <DialogFooter className="bg-transparent border-t-0 p-0 m-0 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditCourse(null)}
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
          )}
        </DialogContent>
      </Dialog>

      {/* Edit Probable Question Dialog */}
      <Dialog open={Boolean(editPq)} onOpenChange={(o) => !o && setEditPq(null)}>
        <DialogContent className="sm:max-w-lg rounded-2xl border border-[#E8E5DE] bg-white p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-extrabold text-[#141413]">
              Modifier la question probable ({editPq ? formatUeLabel(editPq.ueCode) : ''})
            </DialogTitle>
          </DialogHeader>
          {editPq && (
            <form onSubmit={handleUpdateProbableQuestion} className="space-y-4 pt-2">
              <div className="space-y-1.5">
                <Label htmlFor="epq-ue" className="text-xs font-semibold text-[#141413]">UE</Label>
                {ueCodes.length > 0 ? (
                  <Select
                    value={editPq.ueCode}
                    onValueChange={(v) => {
                      if (v !== null) setEditPq({ ...editPq, ueCode: v });
                    }}
                  >
                    <SelectTrigger id="epq-ue" className="w-full !h-10 px-3 rounded-xl border-[#D8D4CC] bg-white text-xs">
                      <SelectValue className="truncate">{formatUeLabel(editPq.ueCode)}</SelectValue>
                    </SelectTrigger>
                    <SelectContent
                      align="start"
                      alignItemWithTrigger={false}
                      className="w-auto min-w-72 max-w-[min(92vw,420px)] rounded-xl border-[#E8E5DE] bg-white"
                    >
                      {ueCodes.map((c) => (
                        <SelectItem key={c} value={c} className="text-xs">
                          {renderUeOption(c)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <Input
                    id="epq-ue"
                    value={editPq.ueCode}
                    onChange={(e) => setEditPq({ ...editPq, ueCode: e.target.value.toUpperCase() })}
                    className="h-10 px-3 rounded-xl border-[#D8D4CC] text-xs font-mono uppercase"
                  />
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="epq-q" className="text-xs font-semibold text-[#141413]">Énoncé de la question</Label>
                <Textarea
                  id="epq-q"
                  rows={3}
                  required
                  value={editPq.question}
                  onChange={(e) => setEditPq({ ...editPq, question: e.target.value })}
                  className="p-3 rounded-xl border-[#D8D4CC] text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="epq-a" className="text-xs font-semibold text-[#141413]">Corrigé modèle</Label>
                <Textarea
                  id="epq-a"
                  rows={4}
                  required
                  value={editPq.modelAnswer}
                  onChange={(e) => setEditPq({ ...editPq, modelAnswer: e.target.value })}
                  className="p-3 rounded-xl border-[#D8D4CC] text-xs"
                />
              </div>
              <DialogFooter className="bg-transparent border-t-0 p-0 m-0 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditPq(null)}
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
          )}
        </DialogContent>
      </Dialog>

      {/* Edit Flashcard Dialog */}
      <Dialog open={Boolean(editFc)} onOpenChange={(o) => !o && setEditFc(null)}>
        <DialogContent className="sm:max-w-md rounded-2xl border border-[#E8E5DE] bg-white p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-extrabold text-[#141413]">
              Modifier la flashcard ({editFc ? formatUeLabel(editFc.ueCode) : ''})
            </DialogTitle>
          </DialogHeader>
          {editFc && (
            <form onSubmit={handleUpdateFlashcard} className="space-y-4 pt-2">
              <div className="space-y-1.5">
                <Label htmlFor="efc-ue" className="text-xs font-semibold text-[#141413]">UE</Label>
                {ueCodes.length > 0 ? (
                  <Select
                    value={editFc.ueCode}
                    onValueChange={(v) => {
                      if (v !== null) setEditFc({ ...editFc, ueCode: v });
                    }}
                  >
                    <SelectTrigger id="efc-ue" className="w-full !h-10 px-3 rounded-xl border-[#D8D4CC] bg-white text-xs">
                      <SelectValue className="truncate">{formatUeLabel(editFc.ueCode)}</SelectValue>
                    </SelectTrigger>
                    <SelectContent
                      align="start"
                      alignItemWithTrigger={false}
                      className="w-auto min-w-72 max-w-[min(92vw,420px)] rounded-xl border-[#E8E5DE] bg-white"
                    >
                      {ueCodes.map((c) => (
                        <SelectItem key={c} value={c} className="text-xs">
                          {renderUeOption(c)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <Input
                    id="efc-ue"
                    value={editFc.ueCode}
                    onChange={(e) => setEditFc({ ...editFc, ueCode: e.target.value.toUpperCase() })}
                    className="h-10 px-3 rounded-xl border-[#D8D4CC] text-xs font-mono uppercase"
                  />
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="efc-front" className="text-xs font-semibold text-[#141413]">Recto (Question / Notion)</Label>
                <Textarea
                  id="efc-front"
                  rows={2}
                  required
                  value={editFc.front}
                  onChange={(e) => setEditFc({ ...editFc, front: e.target.value })}
                  className="p-3 rounded-xl border-[#D8D4CC] text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="efc-back" className="text-xs font-semibold text-[#141413]">Verso (Réponse / Définition)</Label>
                <Textarea
                  id="efc-back"
                  rows={3}
                  required
                  value={editFc.back}
                  onChange={(e) => setEditFc({ ...editFc, back: e.target.value })}
                  className="p-3 rounded-xl border-[#D8D4CC] text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="efc-hint" className="text-xs font-semibold text-[#141413]">Indice (facultatif)</Label>
                <Input
                  id="efc-hint"
                  type="text"
                  value={editFc.hint ?? ''}
                  onChange={(e) => setEditFc({ ...editFc, hint: e.target.value })}
                  placeholder="Indice affiché avant de retourner la carte"
                  className="h-10 px-3 rounded-xl border-[#D8D4CC] text-xs"
                />
              </div>
              <DialogFooter className="bg-transparent border-t-0 p-0 m-0 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditFc(null)}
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
          )}
        </DialogContent>
      </Dialog>

      {/* AI Generate Flashcards Dialog */}
      <Dialog open={aiFcOpen} onOpenChange={(o) => !aiFcLoading && setAiFcOpen(o)}>
        <DialogContent className="sm:max-w-md rounded-2xl border border-[#E8E5DE] bg-white p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-extrabold text-[#141413] flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-[#FF5218]" />
              Générer des flashcards par IA
            </DialogTitle>
          </DialogHeader>
          {(() => {
            const selectedAiCourse = renforcementCourses.find((c) => c.id === aiFcCourseId);
            return (
              <form onSubmit={handleGenerateAiFlashcards} className="space-y-4 pt-1">
                <div className="space-y-1.5">
                  <Label htmlFor="aifc-course" className="text-xs font-semibold text-[#141413]">
                    Cours / UE source
                  </Label>
                  <Select
                    value={aiFcCourseId}
                    onValueChange={(v) => {
                      if (v !== null) {
                        setAiFcCourseId(v);
                        const match = renforcementCourses.find((c) => c.id === v);
                        if (match?.ueCode) setAiFcUeCode(match.ueCode);
                        setAiFcChapterId('__all__');
                      }
                    }}
                  >
                    <SelectTrigger id="aifc-course" className="w-full !h-10 px-3 rounded-xl border-[#D8D4CC] bg-white text-xs">
                      <SelectValue>
                        {selectedAiCourse
                          ? `${selectedAiCourse.ueCode} — ${selectedAiCourse.title}`
                          : 'Choisir un cours'}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent className="rounded-xl border-[#E8E5DE] bg-white">
                      {renforcementCourses.map((rc) => (
                        <SelectItem key={rc.id} value={rc.id} className="text-xs">
                          {rc.ueCode} — {rc.title}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="aifc-chapter" className="text-xs font-semibold text-[#141413]">
                      Périmètre
                    </Label>
                    <Select
                      value={aiFcChapterId}
                      onValueChange={(v) => {
                        if (v !== null) setAiFcChapterId(v);
                      }}
                    >
                      <SelectTrigger id="aifc-chapter" className="w-full !h-10 px-3 rounded-xl border-[#D8D4CC] bg-white text-xs">
                        <SelectValue>
                          {aiFcChapterId === '__all__'
                            ? 'Tout le cours'
                            : selectedAiCourse?.chapters.find((c) => c.id === aiFcChapterId)?.title ?? 'Chapitre'}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent className="rounded-xl border-[#E8E5DE] bg-white">
                        <SelectItem value="__all__" className="text-xs">Tout le cours</SelectItem>
                        {(selectedAiCourse?.chapters ?? []).map((ch) => (
                          <SelectItem key={ch.id} value={ch.id} className="text-xs">
                            Ch. {ch.order} · {ch.title}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="aifc-count" className="text-xs font-semibold text-[#141413]">
                      Nombre de cartes
                    </Label>
                    <Select
                      value={aiFcCount}
                      onValueChange={(v) => {
                        if (v !== null) setAiFcCount(v);
                      }}
                    >
                      <SelectTrigger id="aifc-count" className="w-full !h-10 px-3 rounded-xl border-[#D8D4CC] bg-white text-xs">
                        <SelectValue>{aiFcCount} cartes</SelectValue>
                      </SelectTrigger>
                      <SelectContent className="rounded-xl border-[#E8E5DE] bg-white">
                        {['3', '5', '6', '8', '10', '12'].map((n) => (
                          <SelectItem key={n} value={n} className="text-xs">
                            {n} cartes
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="aifc-focus" className="text-xs font-semibold text-[#141413]">
                    Consigne spécifique (facultatif)
                  </Label>
                  <Textarea
                    id="aifc-focus"
                    rows={2}
                    value={aiFcFocus}
                    onChange={(e) => setAiFcFocus(e.target.value)}
                    placeholder="Ex. Insiste sur les requêtes HTTP, les codes d’erreur et le JWT…"
                    className="p-3 rounded-xl border-[#D8D4CC] text-xs"
                  />
                </div>

                <DialogFooter className="bg-transparent border-t-0 p-0 m-0 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={aiFcLoading}
                    onClick={() => setAiFcOpen(false)}
                    className="rounded-xl border-[#D8D4CC] text-xs font-bold cursor-pointer"
                  >
                    Annuler
                  </Button>
                  <Button
                    type="submit"
                    disabled={aiFcLoading || !aiFcCourseId}
                    className="rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold gap-1.5 cursor-pointer"
                  >
                    {aiFcLoading ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Génération…
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-3.5 h-3.5" />
                        Générer et ajouter
                      </>
                    )}
                  </Button>
                </DialogFooter>
              </form>
            );
          })()}
        </DialogContent>
      </Dialog>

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
