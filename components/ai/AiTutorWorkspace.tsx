'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Archive,
  BookOpen,
  Check,
  Compass,
  Copy,
  Loader2,
  MessageSquarePlus,
  Send,
  Settings2,
  Sparkles,
} from 'lucide-react';
import { toast } from 'sonner';
import { AiRichResponse } from '@/components/ai/AiRichResponse';
import { LiveCoachButton } from '@/components/live-coach';
import { useAppState } from '@/components/providers/AppProvider';
import type {
  AiConversation,
  AiTutorMode,
  AiTutorTone,
} from '@/lib/core/ai-types';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';

const MODE_OPTIONS: { id: AiTutorMode; label: string; hint: string }[] = [
  { id: 'explain', label: 'Expliquer', hint: 'Décompose la notion pas à pas' },
  { id: 'simplify', label: 'Simplifier', hint: 'Analogies claires sans jargon' },
  { id: 'example', label: 'Exemples', hint: 'Cas concrets issus du cours' },
  { id: 'exercise', label: 'Mini-exercice', hint: 'Pratique guidée sans spoiler' },
  { id: 'socratic', label: 'Méthode socratique', hint: 'Questions qui font réfléchir' },
];

const STARTER_PROMPTS = [
  'Explique-moi cette leçon avec un exemple concret du quotidien.',
  'Je bloque sur un concept clé : pose-moi une question pour vérifier si j’ai compris.',
  'Propose-moi un petit exercice progressif sur ce chapitre sans donner la réponse.',
];

export function AiTutorWorkspace({
  initialCourseId,
  initialLessonId,
}: {
  initialCourseId?: string;
  initialLessonId?: string;
}) {
  const { state, setStateDirect } = useAppState();
  const conversations = useMemo(() => state?.aiConversations ?? [], [state?.aiConversations]);

  const [selectedConvId, setSelectedConvId] = useState<string>('');
  const [courseId, setCourseId] = useState<string>(initialCourseId ?? '');
  const [lessonId, setLessonId] = useState<string>(initialLessonId ?? '');
  const [mode, setMode] = useState<AiTutorMode>('explain');
  const [draftMessage, setDraftMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [pendingUserMessage, setPendingUserMessage] = useState<string | null>(null);
  const [streamingReply, setStreamingReply] = useState('');
  const [showPrefs, setShowPrefs] = useState(false);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const allCourses = useMemo(
    () =>
      [...(state?.courses ?? []), ...(state?.renforcementCourses ?? [])].filter(
        (c) => c.status === 'Publié'
      ),
    [state?.courses, state?.renforcementCourses]
  );

  const activeConv: AiConversation | null = useMemo(() => {
    if (selectedConvId) {
      return conversations.find((c) => c.id === selectedConvId) ?? null;
    }
    if (initialCourseId || initialLessonId) {
      return (
        conversations.find(
          (c) =>
            c.courseId === initialCourseId &&
            (!initialLessonId || c.lessonId === initialLessonId)
        ) ?? null
      );
    }
    return conversations[0] ?? null;
  }, [conversations, selectedConvId, initialCourseId, initialLessonId]);

  const effectiveCourseId = activeConv?.courseId ?? courseId;
  const effectiveLessonId = activeConv?.lessonId ?? lessonId;
  const selectedCourse = allCourses.find((c) => c.id === effectiveCourseId) ?? null;
  const courseLessons = useMemo(
    () => selectedCourse?.chapters.flatMap((ch) => ch.lessons) ?? [],
    [selectedCourse]
  );

  const quota = state?.aiQuota;
  const prefs = state?.aiPreferences;

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [activeConv?.messages.length, sending]);

  const handleCopyMessage = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMsgId(id);
      setTimeout(() => setCopiedMsgId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      toast.error('Impossible de copier le message.');
    }
  };

  const handleNewConversation = async () => {
    const res = await fetch('/api/ai/tutor', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'create_conversation',
        courseId: courseId || undefined,
        lessonId: lessonId || undefined,
        mode,
      }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      toast.error(data?.error ?? 'Impossible de créer une nouvelle session.');
      return;
    }
    if (data.state) setStateDirect(data.state);
    if (data.conversation?.id) setSelectedConvId(data.conversation.id);
    toast.success('Nouvelle conversation prête.');
  };

  const handleArchiveConversation = async (id: string) => {
    const res = await fetch('/api/ai/tutor', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'archive_conversation', conversationId: id }),
    });
    const data = await res.json().catch(() => null);
    if (res.ok && data?.state) {
      setStateDirect(data.state);
      if (selectedConvId === id) setSelectedConvId('');
      toast.info('Conversation archivée.');
    }
  };

  const handleSendMessage = async (textOverride?: string) => {
    const message = (textOverride ?? draftMessage).trim();
    if (!message || sending) return;
    setSending(true);
    setPendingUserMessage(message);
    setStreamingReply('');
    if (!textOverride) setDraftMessage('');

    try {
      const res = await fetch('/api/ai/tutor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'send_message',
          conversationId: activeConv?.id || undefined,
          courseId: effectiveCourseId || undefined,
          lessonId: effectiveLessonId || undefined,
          mode,
          message,
          stream: true,
        }),
      });

      const contentType = res.headers.get('content-type') ?? '';
      if (!res.ok || !contentType.includes('text/event-stream') || !res.body) {
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          toast.error(data?.error ?? 'Réponse du Tuteur IA indisponible.');
          if (!textOverride) setDraftMessage(message);
          return;
        }
        if (data?.state) setStateDirect(data.state);
        if (data?.conversation?.id) setSelectedConvId(data.conversation.id);
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let accumulated = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() ?? '';

        for (const evt of events) {
          const line = evt.trim();
          if (!line.startsWith('data:')) continue;
          const rawJson = line.slice(5).trim();
          if (!rawJson) continue;
          try {
            const parsed = JSON.parse(rawJson) as {
              type?: string;
              text?: string;
              error?: string;
              conversation?: { id?: string };
              state?: Parameters<typeof setStateDirect>[0];
            };
            if (parsed.type === 'delta' && parsed.text) {
              accumulated += parsed.text;
              setStreamingReply(accumulated);
            } else if (parsed.type === 'done') {
              if (parsed.state) setStateDirect(parsed.state);
              if (parsed.conversation?.id) setSelectedConvId(parsed.conversation.id);
            } else if (parsed.type === 'error') {
              toast.error(parsed.error ?? 'Erreur du Tuteur IA.');
            }
          } catch {
            // ignore malformed partial frames
          }
        }
      }
    } finally {
      setSending(false);
      setPendingUserMessage(null);
      setStreamingReply('');
    }
  };

  const handleUpdatePrefs = async (patch: {
    tutorTone?: AiTutorTone;
    defaultHintLevel?: 1 | 2 | 3;
    neverRevealFullSolutionFirst?: boolean;
  }) => {
    setSavingPrefs(true);
    try {
      const res = await fetch('/api/ai/tutor', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.state) {
        setStateDirect(data.state);
        toast.success('Préférences pédagogiques mises à jour.');
      } else {
        toast.error(data?.error ?? 'Mise à jour impossible.');
      }
    } finally {
      setSavingPrefs(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header + Quota Meter */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-[#FF5218]">
            ACCOMPAGNEMENT PÉDAGOGIQUE
          </p>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground mt-0.5">
            Tuteur IA Learnity
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            Comprends tes cours en profondeur, obtiens des exemples ciblés et entraîne-toi sans raccourcis.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {quota && (
            <div className="rounded-xl border border-border bg-white px-3.5 py-2 text-xs">
              <span className="text-muted-foreground">Quota du jour : </span>
              <span className="font-mono font-bold text-foreground tabular-nums">
                {quota.remainingRequests}/{quota.requestsLimitToday} req.
              </span>
              <span className="text-muted-foreground ml-2">({quota.tier})</span>
            </div>
          )}
          <Button
            type="button"
            variant="outline"
            onClick={() => setShowPrefs((v) => !v)}
            className="h-9 px-3.5 rounded-xl border-border bg-white text-xs font-bold text-foreground cursor-pointer"
          >
            <Settings2 className="w-3.5 h-3.5 mr-1.5" />
            Réglages tuteur
          </Button>
          <Button
            nativeButton={false}
            render={
              <Link
                href="/parcours-ia"
                className="h-9 px-3.5 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold inline-flex items-center gap-1.5"
              />
            }
          >
            <Compass className="w-3.5 h-3.5" />
            <span>Parcours &amp; Analyse</span>
          </Button>
        </div>
      </div>

      {/* Opt-in Live Audio/Video Coach (gemini-live-duplex-1 with queue + gemini-live-1 fallback) */}
      <LiveCoachButton
        context={{
          surface: 'tutor',
          courseId: effectiveCourseId || undefined,
          lessonId: effectiveLessonId || undefined,
          title: selectedCourse?.title,
        }}
      />

      {/* Collapsible Tutor Preferences */}
      {showPrefs && prefs && (
        <Card className="rounded-2xl border border-border bg-white ring-0 py-0 shadow-none">
          <CardContent className="p-5 grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
            <div className="space-y-1.5">
              <Label className="text-xs font-bold text-foreground">Ton du Tuteur</Label>
              <Select
                value={prefs.tutorTone}
                onValueChange={(v) => {
                  if (v === 'bienveillant' || v === 'concis' || v === 'socratique') {
                    void handleUpdatePrefs({ tutorTone: v });
                  }
                }}
              >
                <SelectTrigger className="w-full !h-9 px-3 rounded-xl border-input bg-white text-xs">
                  <SelectValue>{prefs.tutorTone}</SelectValue>
                </SelectTrigger>
                <SelectContent className="rounded-xl border-border bg-white">
                  <SelectItem value="bienveillant" className="text-xs">Bienveillant &amp; structuré</SelectItem>
                  <SelectItem value="concis" className="text-xs">Concis &amp; direct</SelectItem>
                  <SelectItem value="socratique" className="text-xs">Socratique (questions)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold text-foreground">Niveau d’indice par défaut</Label>
              <Select
                value={String(prefs.defaultHintLevel)}
                onValueChange={(v) => {
                  if (v === '1' || v === '2' || v === '3') {
                    void handleUpdatePrefs({ defaultHintLevel: Number(v) as 1 | 2 | 3 });
                  }
                }}
              >
                <SelectTrigger className="w-full !h-9 px-3 rounded-xl border-input bg-white text-xs">
                  <SelectValue>Niveau {prefs.defaultHintLevel}/3</SelectValue>
                </SelectTrigger>
                <SelectContent className="rounded-xl border-border bg-white">
                  <SelectItem value="1" className="text-xs">Niveau 1 · Piste légère</SelectItem>
                  <SelectItem value="2" className="text-xs">Niveau 2 · Indice structuré</SelectItem>
                  <SelectItem value="3" className="text-xs">Niveau 3 · Déblocage guidé</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <label className="flex items-center gap-2.5 text-xs font-medium text-foreground pb-2 cursor-pointer">
              <input
                type="checkbox"
                disabled={savingPrefs}
                checked={prefs.neverRevealFullSolutionFirst}
                onChange={(e) =>
                  void handleUpdatePrefs({ neverRevealFullSolutionFirst: e.target.checked })
                }
                className="w-4 h-4 accent-[#FF5218]"
              />
              <span>Ne jamais donner la solution complète d’emblée</span>
            </label>
          </CardContent>
        </Card>
      )}

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Sidebar: Saved Conversations & Course Scope */}
        <div className="lg:col-span-4 space-y-4 order-2 lg:order-1">
          <Card className="rounded-2xl border border-border bg-white ring-0 py-0 shadow-none">
            <CardContent className="p-4 space-y-3.5">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Contexte pédagogique
                </h2>
                <Button
                  type="button"
                  size="xs"
                  onClick={handleNewConversation}
                  className="h-7 px-2.5 rounded-lg bg-[#FF5218] hover:bg-[#E0430F] text-white text-[11px] font-bold cursor-pointer"
                >
                  <MessageSquarePlus className="w-3.5 h-3.5 mr-1" />
                  Nouveau fil
                </Button>
              </div>

              <div className="space-y-2">
                <Select
                  value={courseId || '__none__'}
                  onValueChange={(v) => {
                    const nextCourseId = v && v !== '__none__' ? v : '';
                    setCourseId(nextCourseId);
                    setLessonId('');
                    if (activeConv && activeConv.courseId !== nextCourseId) {
                      setSelectedConvId('');
                    }
                  }}
                >
                  <SelectTrigger className="w-full !h-9 px-3 rounded-xl border-input bg-background text-xs">
                    <SelectValue>
                      {selectedCourse ? selectedCourse.title : 'Tutorat général (sans cours lié)'}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent className="rounded-xl border-border bg-white">
                    <SelectItem value="__none__" className="text-xs">
                      Tutorat général (sans cours lié)
                    </SelectItem>
                    {allCourses.map((c) => (
                      <SelectItem key={c.id} value={c.id} className="text-xs">
                        {c.title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                {selectedCourse && courseLessons.length > 0 && (
                  <Select
                    value={lessonId || '__all__'}
                    onValueChange={(v) => setLessonId(v && v !== '__all__' ? v : '')}
                  >
                    <SelectTrigger className="w-full !h-9 px-3 rounded-xl border-input bg-background text-xs">
                      <SelectValue>
                        {courseLessons.find((l) => l.id === lessonId)?.title ??
                          'Ensemble du cours'}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent className="rounded-xl border-border bg-white">
                      <SelectItem value="__all__" className="text-xs">
                        Ensemble du cours
                      </SelectItem>
                      {courseLessons.map((l) => (
                        <SelectItem key={l.id} value={l.id} className="text-xs">
                          {l.title}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </div>
            </CardContent>
          </Card>

          <Card className="rounded-2xl border border-border bg-white ring-0 py-0 shadow-none">
            <CardContent className="p-4 space-y-3">
              <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Historique protégé ({conversations.length})
              </h2>
              {conversations.length === 0 ? (
                <p className="text-xs text-muted-foreground py-3">
                  Pose une première question pour démarrer ton historique pédagogique.
                </p>
              ) : (
                <div className="space-y-1.5 max-h-[340px] overflow-y-auto">
                  {conversations.map((conv) => {
                    const isActive = activeConv?.id === conv.id;
                    return (
                      <div
                        key={conv.id}
                        className={`rounded-xl border p-2.5 flex items-start justify-between gap-2 transition-colors ${
                          isActive
                            ? 'bg-[#FFEFE8] border-[#FF5218]'
                            : 'bg-background border-transparent hover:border-[#E8E5DE]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedConvId(conv.id)}
                          className="text-left min-w-0 flex-1 cursor-pointer"
                        >
                          <p className="text-xs font-bold text-foreground truncate">
                            {conv.title}
                          </p>
                          <p className="text-[11px] text-muted-foreground truncate">
                            {conv.messages.length} message(s) · {conv.mode}
                          </p>
                        </button>
                        <button
                          type="button"
                          aria-label="Archiver la conversation"
                          onClick={() => void handleArchiveConversation(conv.id)}
                          className="text-muted-foreground hover:text-foreground p-1 cursor-pointer shrink-0"
                        >
                          <Archive className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right Chat Column */}
        <Card className="lg:col-span-8 rounded-2xl border border-border bg-white ring-0 py-0 shadow-none order-1 lg:order-2">
          <CardContent className="p-4 sm:p-5 space-y-4">
            {/* Mode Selector */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-border">
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar -mx-1 px-1 pb-1 sm:mx-0 sm:px-0 sm:pb-0 sm:flex-wrap">
                {MODE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    title={opt.hint}
                    onClick={() => setMode(opt.id)}
                    className={`h-9 sm:h-8 px-3 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      mode === opt.id
                        ? 'bg-[#141413] text-white'
                        : 'bg-background text-muted-foreground hover:text-foreground border border-border'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              {selectedCourse && (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
                  <BookOpen className="w-3.5 h-3.5 text-[#FF5218]" />
                  {selectedCourse.title}
                </span>
              )}
            </div>

            {/* Messages Timeline */}
            <div className="min-h-[340px] max-h-[520px] overflow-y-auto space-y-3.5 pr-1">
              {(!activeConv || activeConv.messages.length === 0) && !sending ? (
                <div className="rounded-2xl bg-background border border-border p-5 space-y-4">
                  <div className="flex items-start gap-3">
                    <span className="w-9 h-9 rounded-xl bg-[#FFEFE8] text-[#FF5218] flex items-center justify-center shrink-0">
                      <Sparkles className="w-4 h-4" />
                    </span>
                    <div className="space-y-1">
                      <p className="text-sm font-extrabold text-foreground">
                        Prêt à t’accompagner sur Learnity
                      </p>
                      <p className="text-xs text-muted-foreground leading-relaxed">
                        Je m’appuie sur le contenu de tes cours autorisés pour simplifier les notions, donner des exemples et te guider pas à pas sans faire le travail à ta place.
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-2">
                    {STARTER_PROMPTS.map((starter) => (
                      <button
                        key={starter}
                        type="button"
                        onClick={() => void handleSendMessage(starter)}
                        className="text-left px-3.5 py-2.5 rounded-xl bg-white border border-border hover:border-[#FF5218] text-xs font-medium text-foreground cursor-pointer transition-colors"
                      >
                        {starter}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <>
                  {(activeConv?.messages ?? []).map((msg) =>
                    msg.role === 'user' ? (
                      <div
                        key={msg.id}
                        className="rounded-2xl bg-[#141413] text-white p-4 ml-8 sm:ml-14 text-xs sm:text-sm leading-relaxed"
                      >
                        <p className="text-[10px] font-bold uppercase tracking-wider text-[#FF7A4D] mb-1">
                          Toi
                        </p>
                        <p className="whitespace-pre-wrap">{msg.content}</p>
                      </div>
                    ) : (
                      <div
                        key={msg.id}
                        className="rounded-2xl bg-background border border-border p-4 sm:p-5 mr-2 sm:mr-6 space-y-3"
                      >
                        <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#E8E5DE]/80">
                          <div className="flex items-center gap-2">
                            <span className="w-6 h-6 rounded-lg bg-[#FFEFE8] text-[#FF5218] flex items-center justify-center shrink-0">
                              <Sparkles className="w-3.5 h-3.5" />
                            </span>
                            <span className="text-[11px] font-extrabold uppercase tracking-wider text-foreground">
                              Tuteur IA
                            </span>
                            <span className="px-2 py-0.5 rounded-md bg-muted text-[10px] font-semibold text-muted-foreground">
                              {MODE_OPTIONS.find((m) => m.id === (msg.mode ?? 'explain'))?.label ?? 'Expliquer'}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleCopyMessage(msg.id, msg.content)}
                            title="Copier la réponse"
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold text-muted-foreground hover:text-foreground hover:bg-white border border-transparent hover:border-[#E8E5DE] transition-colors cursor-pointer"
                          >
                            {copiedMsgId === msg.id ? (
                              <>
                                <Check className="w-3 h-3 text-[#1D9A56]" />
                                <span className="text-[#1D9A56]">Copié</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                <span>Copier</span>
                              </>
                            )}
                          </button>
                        </div>
                        <AiRichResponse content={msg.content} />
                      </div>
                    )
                  )}
                  {sending && pendingUserMessage && (
                    <div className="rounded-2xl bg-[#141413] text-white p-4 ml-8 sm:ml-12 text-xs sm:text-sm leading-relaxed">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-white/60 mb-1">
                        Toi
                      </p>
                      <p className="whitespace-pre-wrap">{pendingUserMessage}</p>
                    </div>
                  )}
                  {sending && streamingReply ? (
                    <div className="rounded-2xl bg-background border border-[#FF5218]/40 p-4 sm:p-5 mr-2 sm:mr-6 space-y-3">
                      <div className="flex items-center gap-2 pb-2 border-b border-[#E8E5DE]/80">
                        <span className="w-6 h-6 rounded-lg bg-[#FFEFE8] text-[#FF5218] flex items-center justify-center shrink-0">
                          <Sparkles className="w-3.5 h-3.5 animate-pulse" />
                        </span>
                        <span className="text-[11px] font-extrabold uppercase tracking-wider text-foreground">
                          Tuteur IA
                        </span>
                        <span className="text-[10px] font-semibold text-[#FF5218]">
                          En train d&apos;écrire…
                        </span>
                      </div>
                      <AiRichResponse content={streamingReply} />
                    </div>
                  ) : sending ? (
                    <div className="rounded-2xl bg-background border border-border p-4 mr-6 flex items-center gap-2.5 text-xs text-muted-foreground">
                      <Loader2 className="w-4 h-4 text-[#FF5218] animate-spin shrink-0" />
                      <span>Le Tuteur IA structure sa réponse…</span>
                    </div>
                  ) : null}
                  <div ref={messagesEndRef} />
                </>
              )}
            </div>

            {/* Composer */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSendMessage();
              }}
              className="space-y-2.5 pt-2 border-t border-border"
            >
              <Textarea
                rows={3}
                value={draftMessage}
                onChange={(e) => setDraftMessage(e.target.value)}
                placeholder="Pose ta question au Tuteur IA (ex. Quelle est la différence entre props et state ?)"
                className="p-3.5 rounded-xl border-input bg-background text-sm"
              />
              <div className="flex items-center justify-between gap-3">
                <p className="text-[11px] text-muted-foreground">
                  Assistant pédagogique IA Learnity
                </p>
                <Button
                  type="submit"
                  disabled={sending || !draftMessage.trim()}
                  className="h-10 px-5 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold cursor-pointer"
                >
                  {sending ? (
                    <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4 mr-1.5" />
                  )}
                  {sending ? 'Réflexion…' : 'Envoyer au Tuteur'}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
