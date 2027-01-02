'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Archive,
  BookOpen,
  Check,
  Clock,
  Compass,
  Copy,
  Crown,
  Loader2,
  MessageSquarePlus,
  Send,
  Settings2,
  Sparkles,
} from 'lucide-react';
import { toast } from 'sonner';
import { useConvexAuth, useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { AiRichResponse } from '@/components/ai/AiRichResponse';
import { LiveCoachButton } from '@/components/live-coach';
import { useAppState } from '@/components/providers/AppProvider';
import { isConvexAuthConfigured } from '@/lib/convex/config';
import {
  formatCompactNumber,
  formatResetTimeFr,
  getTierDisplayLabel,
  parseAiQuotaErrorResponse,
  type MyAiQuotaStatus,
  type ParsedAiQuotaError,
} from '@/lib/client/ai-quota-ui';
import type {
  AiConversation,
  AiTutorMode,
  AiTutorTone,
} from '@/lib/core/ai-types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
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
  const convexAuth = isConvexAuthConfigured();
  const { isAuthenticated: isConvexAuthenticated } = useConvexAuth();
  const liveQuota = useQuery(
    api.aiQuotas.getMyQuotaStatus,
    convexAuth && isConvexAuthenticated ? {} : 'skip'
  ) as MyAiQuotaStatus | null | undefined;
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
  const [retryCountdownSec, setRetryCountdownSec] = useState<number>(0);
  const [quotaAlert, setQuotaAlert] = useState<ParsedAiQuotaError | null>(null);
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

  const legacyQuota = state?.aiQuota;
  const prefs = state?.aiPreferences;

  const quotaView = useMemo(() => {
    if (liveQuota) {
      const reqLimit = Math.max(0, liveQuota.requestsLimitToday);
      const reqUsed = liveQuota.requestsUsedToday + liveQuota.requestsReservedToday;
      const tokDayLimit = Math.max(0, liveQuota.tokensLimitToday);
      const tokDayUsed = liveQuota.tokensUsedToday + liveQuota.tokensReservedToday;
      const tokMonthLimit = Math.max(0, liveQuota.tokensLimitMonth);
      const tokMonthUsed = liveQuota.tokensUsedMonth;

      const reqPct = reqLimit > 0 ? Math.min(100, Math.round((reqUsed / reqLimit) * 100)) : 100;
      const tokDayPct =
        tokDayLimit > 0 ? Math.min(100, Math.round((tokDayUsed / tokDayLimit) * 100)) : 100;
      const tokMonthPct =
        tokMonthLimit > 0 ? Math.min(100, Math.round((tokMonthUsed / tokMonthLimit) * 100)) : 100;

      const usagePct = Math.max(reqPct, tokDayPct, tokMonthPct);
      const isExhausted =
        liveQuota.remainingRequests <= 0 ||
        liveQuota.remainingTokensToday <= 0 ||
        liveQuota.remainingTokensMonth <= 0;

      return {
        tier: liveQuota.tier,
        tierLabel: getTierDisplayLabel(liveQuota.tier),
        isFreeTier: liveQuota.tier === 'free',
        requestsUsed: reqUsed,
        requestsLimit: reqLimit,
        remainingRequests: liveQuota.remainingRequests,
        tokensUsedToday: tokDayUsed,
        tokensLimitToday: tokDayLimit,
        remainingTokensToday: liveQuota.remainingTokensToday,
        tokensUsedMonth: tokMonthUsed,
        tokensLimitMonth: tokMonthLimit,
        remainingTokensMonth: liveQuota.remainingTokensMonth,
        maxPromptChars: liveQuota.maxPromptChars,
        aiPaused: liveQuota.aiPaused || liveQuota.aiKillSwitch,
        resetAt: liveQuota.resetAt,
        usagePct,
        isExhausted,
        isWarning: !isExhausted && usagePct >= 80,
      };
    }

    if (legacyQuota) {
      const reqLimit = Math.max(0, legacyQuota.requestsLimitToday);
      const reqUsed = legacyQuota.requestsUsedToday;
      const tokDayLimit = Math.max(0, legacyQuota.tokensLimitToday);
      const tokDayUsed = legacyQuota.tokensUsedToday;
      const reqPct = reqLimit > 0 ? Math.min(100, Math.round((reqUsed / reqLimit) * 100)) : 100;
      const tokPct =
        tokDayLimit > 0 ? Math.min(100, Math.round((tokDayUsed / tokDayLimit) * 100)) : 100;
      const usagePct = Math.max(reqPct, tokPct);
      const isExhausted =
        legacyQuota.remainingRequests <= 0 || legacyQuota.remainingTokens <= 0;

      return {
        tier: legacyQuota.tier,
        tierLabel: getTierDisplayLabel(legacyQuota.tier),
        isFreeTier: legacyQuota.tier === 'free',
        requestsUsed: reqUsed,
        requestsLimit: reqLimit,
        remainingRequests: legacyQuota.remainingRequests,
        tokensUsedToday: tokDayUsed,
        tokensLimitToday: tokDayLimit,
        remainingTokensToday: legacyQuota.remainingTokens,
        tokensUsedMonth: tokDayUsed,
        tokensLimitMonth: tokDayLimit * 30,
        remainingTokensMonth: legacyQuota.remainingTokens,
        maxPromptChars: legacyQuota.tier === 'free' ? 2000 : 6000,
        aiPaused: false,
        resetAt: undefined as string | undefined,
        usagePct,
        isExhausted,
        isWarning: !isExhausted && usagePct >= 80,
      };
    }

    return null;
  }, [liveQuota, legacyQuota]);

  useEffect(() => {
    if (retryCountdownSec <= 0) return;
    const timer = window.setInterval(() => {
      setRetryCountdownSec((prev) => {
        if (prev <= 1) {
          setQuotaAlert((alert) => (alert?.kind === 'rate_limit' ? null : alert));
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [retryCountdownSec]);

  const isPromptTooLong =
    quotaView !== null && draftMessage.length > quotaView.maxPromptChars;
  const isSendingBlocked =
    Boolean(quotaView?.aiPaused) ||
    Boolean(quotaView?.isExhausted) ||
    retryCountdownSec > 0;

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
    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok) {
      const parsed = parseAiQuotaErrorResponse(
        res,
        data,
        'Impossible de créer une nouvelle session.'
      );
      if (parsed.kind === 'rate_limit' && parsed.retryAfterSeconds) {
        setRetryCountdownSec(parsed.retryAfterSeconds);
      }
      if (parsed.kind !== 'generic') {
        setQuotaAlert(parsed);
      }
      toast.error(parsed.message);
      return;
    }
    if (data?.state) setStateDirect(data.state as Parameters<typeof setStateDirect>[0]);
    const conv = data?.conversation as { id?: string } | undefined;
    if (conv?.id) setSelectedConvId(conv.id);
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
    if (!message || sending || isSendingBlocked) return;
    if (quotaView && message.length > quotaView.maxPromptChars) {
      toast.error(
        `Ton message dépasse la limite autorisée (${quotaView.maxPromptChars.toLocaleString('fr-FR')} caractères max).`
      );
      return;
    }
    setQuotaAlert(null);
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
        const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
        if (!res.ok) {
          const parsed = parseAiQuotaErrorResponse(
            res,
            data,
            'Réponse du Tuteur IA indisponible.'
          );
          if (parsed.kind === 'rate_limit' && parsed.retryAfterSeconds) {
            setRetryCountdownSec(parsed.retryAfterSeconds);
          }
          if (parsed.kind !== 'generic') {
            setQuotaAlert(parsed);
          }
          toast.error(parsed.message);
          if (!textOverride) setDraftMessage(message);
          return;
        }
        if (data?.state) setStateDirect(data.state as Parameters<typeof setStateDirect>[0]);
        const conv = data?.conversation as { id?: string } | undefined;
        if (conv?.id) setSelectedConvId(conv.id);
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
          {quotaView && (
            <div
              className={`rounded-xl border px-3.5 py-2 text-xs min-w-[230px] space-y-1.5 ${
                quotaView.aiPaused || quotaView.isExhausted
                  ? 'border-destructive/40 bg-destructive/5'
                  : quotaView.isWarning
                    ? 'border-amber-500/40 bg-amber-500/5'
                    : 'border-border bg-card'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground font-medium">Quota IA</span>
                <Badge
                  variant="secondary"
                  className={
                    quotaView.isFreeTier
                      ? 'bg-muted text-muted-foreground text-[10px] font-bold'
                      : 'bg-[#FF5218]/15 text-[#FF5218] text-[10px] font-bold'
                  }
                >
                  {quotaView.tierLabel}
                </Badge>
              </div>
              <div className="flex items-baseline justify-between gap-2 font-mono tabular-nums">
                <span className="font-bold text-foreground">
                  {quotaView.remainingRequests}/{quotaView.requestsLimit} req.
                </span>
                <span className="text-[11px] text-muted-foreground">
                  {formatCompactNumber(quotaView.remainingTokensToday)} /{' '}
                  {formatCompactNumber(quotaView.tokensLimitToday)} tok.
                </span>
              </div>
              <Progress
                value={quotaView.usagePct}
                trackClassName="h-1.5 bg-muted"
                indicatorClassName={
                  quotaView.isExhausted || quotaView.aiPaused
                    ? 'bg-destructive'
                    : quotaView.isWarning
                      ? 'bg-amber-500'
                      : 'bg-[#FF5218]'
                }
              />
            </div>
          )}
          <Button
            type="button"
            variant="outline"
            onClick={() => setShowPrefs((v) => !v)}
            className="h-9 px-3.5 rounded-xl border-border bg-card text-xs font-bold text-foreground cursor-pointer"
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
                            : 'bg-background border-transparent hover:border-border'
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
                        <div className="flex items-center justify-between gap-2 pb-2 border-b border-border/80">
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
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold text-muted-foreground hover:text-foreground hover:bg-card border border-transparent hover:border-border transition-colors cursor-pointer"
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
                      <div className="flex items-center gap-2 pb-2 border-b border-border/80">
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

            {/* Quota / Rate-limit / Maintenance Banners */}
            {(quotaView?.aiPaused || quotaAlert?.kind === 'paused') && (
              <div
                role="alert"
                className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 flex items-start gap-2.5 text-xs text-destructive"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="font-bold">Assistant IA temporairement en pause</p>
                  <p className="text-destructive/90">
                    {quotaAlert?.kind === 'paused'
                      ? quotaAlert.message
                      : 'Le service IA est momentanément suspendu par l’équipe Learnity. Réessaye un peu plus tard.'}
                  </p>
                </div>
              </div>
            )}

            {!quotaView?.aiPaused && retryCountdownSec > 0 && (
              <div
                role="status"
                className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 flex items-center justify-between gap-3 text-xs text-amber-800 dark:text-amber-200"
              >
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
                  <span>
                    {quotaAlert?.kind === 'rate_limit'
                      ? quotaAlert.message
                      : 'Tu envoies des messages trop rapidement.'}{' '}
                    Nouvel envoi possible dans{' '}
                    <strong className="font-mono tabular-nums">{retryCountdownSec} s</strong>.
                  </span>
                </div>
              </div>
            )}

            {!quotaView?.aiPaused &&
              (quotaView?.isExhausted || quotaAlert?.kind === 'quota_exceeded') && (
                <div
                  role="alert"
                  className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div className="flex items-start gap-2.5 text-destructive">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      <p className="font-bold">Quota IA atteint</p>
                      <p className="text-destructive/90">
                        {quotaAlert?.kind === 'quota_exceeded'
                          ? quotaAlert.message
                          : `Tu as utilisé 100 % de ton quota IA. Renouvellement prévu le ${formatResetTimeFr(quotaView?.resetAt)}.`}
                      </p>
                    </div>
                  </div>
                  {(quotaView?.isFreeTier || quotaAlert?.upgradeAvailable) && (
                    <Button
                      nativeButton={false}
                      render={
                        <Link
                          href="/abonnement"
                          className="h-8 px-3.5 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0"
                        />
                      }
                    >
                      <Crown className="w-3.5 h-3.5" />
                      <span>Passer à Premium</span>
                    </Button>
                  )}
                </div>
              )}

            {!quotaView?.aiPaused &&
              !quotaView?.isExhausted &&
              quotaView?.isWarning &&
              retryCountdownSec === 0 && (
                <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-800 dark:text-amber-200">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                    <span>
                      Tu as utilisé <strong>{quotaView.usagePct} %</strong> de ton quota IA du jour ({quotaView.remainingRequests} requête{quotaView.remainingRequests > 1 ? 's' : ''} restante{quotaView.remainingRequests > 1 ? 's' : ''}).
                    </span>
                  </div>
                  {quotaView.isFreeTier && (
                    <Link
                      href="/abonnement"
                      className="font-bold text-[#FF5218] hover:underline inline-flex items-center gap-1"
                    >
                      <Crown className="w-3 h-3" />
                      Débloquer plus de quota
                    </Link>
                  )}
                </div>
              )}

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
                disabled={isSendingBlocked}
                onChange={(e) => setDraftMessage(e.target.value)}
                placeholder={
                  quotaView?.aiPaused
                    ? 'Tuteur IA temporairement en pause…'
                    : quotaView?.isExhausted
                      ? 'Quota IA atteint pour aujourd’hui.'
                      : retryCountdownSec > 0
                        ? `Patiente ${retryCountdownSec} s avant le prochain message…`
                        : 'Pose ta question au Tuteur IA (ex. Quelle est la différence entre props et state ?)'
                }
                className="p-3.5 rounded-xl border-input bg-background text-sm disabled:opacity-60"
              />
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                  <span>Assistant pédagogique IA Learnity</span>
                  {quotaView && (
                    <span
                      className={`font-mono tabular-nums ${
                        isPromptTooLong ? 'text-destructive font-bold' : ''
                      }`}
                    >
                      · {draftMessage.length.toLocaleString('fr-FR')}/
                      {quotaView.maxPromptChars.toLocaleString('fr-FR')} car.
                    </span>
                  )}
                </div>
                <Button
                  type="submit"
                  disabled={
                    sending ||
                    !draftMessage.trim() ||
                    isSendingBlocked ||
                    isPromptTooLong
                  }
                  className="h-10 px-5 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {sending ? (
                    <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                  ) : retryCountdownSec > 0 ? (
                    <Clock className="w-4 h-4 mr-1.5" />
                  ) : (
                    <Send className="w-4 h-4 mr-1.5" />
                  )}
                  {sending
                    ? 'Réflexion…'
                    : retryCountdownSec > 0
                      ? `Patiente ${retryCountdownSec} s`
                      : 'Envoyer au Tuteur'}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
