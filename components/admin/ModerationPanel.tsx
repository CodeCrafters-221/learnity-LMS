'use client';

import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  EyeOff,
  History,
  Inbox,
  Mail,
  MessageSquare,
  RotateCcw,
  Search,
  Send,
  Star,
} from 'lucide-react';
import { AdminPagination } from '@/components/admin/AdminPagination';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import type {
  ContactMessage,
  Course,
  CourseReview,
  LessonQuestion,
} from '@/lib/core/types';

export interface AuditLogEntry {
  id: string;
  actor: string;
  action: string;
  target: string;
  date: string;
}

type ModerationSubTab = 'reviews' | 'questions' | 'contact' | 'audit';

interface ModerationPanelProps {
  reviews: CourseReview[];
  lessonQuestions: LessonQuestion[];
  contactMessages: ContactMessage[];
  auditLogs: AuditLogEntry[];
  allCourses: Course[];
  replyByQ: Record<string, string>;
  onReplyChange: (questionId: string, value: string) => void;
  onAnswerQuestion: (questionId: string) => void;
  onModerateReview: (reviewId: string, status: 'Publié' | 'Masqué') => void;
  onContactStatus: (messageId: string, status: 'Nouveau' | 'Traité') => void;
}

export function ModerationPanel({
  reviews,
  lessonQuestions,
  contactMessages,
  auditLogs,
  allCourses,
  replyByQ,
  onReplyChange,
  onAnswerQuestion,
  onModerateReview,
  onContactStatus,
}: ModerationPanelProps) {
  const [subTab, setSubTab] = useState<ModerationSubTab>('reviews');

  // Reviews filter + pagination
  const [reviewFilter, setReviewFilter] = useState<'all' | 'En attente' | 'Publié' | 'Masqué'>('all');
  const [reviewSearch, setReviewSearch] = useState('');
  const [reviewPage, setReviewPage] = useState(1);
  const [reviewPageSize, setReviewPageSize] = useState(5);

  // Questions filter + pagination
  const [questionFilter, setQuestionFilter] = useState<'all' | 'En attente' | 'Répondu'>('all');
  const [questionSearch, setQuestionSearch] = useState('');
  const [questionPage, setQuestionPage] = useState(1);
  const [questionPageSize, setQuestionPageSize] = useState(5);

  // Contact messages filter + pagination
  const [contactFilter, setContactFilter] = useState<'all' | 'Nouveau' | 'Traité'>('all');
  const [contactSearch, setContactSearch] = useState('');
  const [contactPage, setContactPage] = useState(1);
  const [contactPageSize, setContactPageSize] = useState(5);

  // Audit logs filter + pagination
  const [auditSearch, setAuditSearch] = useState('');
  const [auditActorFilter, setAuditActorFilter] = useState<string>('all');
  const [auditPage, setAuditPage] = useState(1);
  const [auditPageSize, setAuditPageSize] = useState(10);

  const pendingReviewsCount = reviews.filter((r) => r.status === 'En attente').length;
  const pendingQuestionsCount = lessonQuestions.filter((q) => q.status === 'En attente').length;
  const newContactCount = contactMessages.filter((m) => m.status === 'Nouveau').length;

  const courseTitleMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of allCourses) {
      map.set(c.id, c.title);
    }
    return map;
  }, [allCourses]);

  const filteredReviews = useMemo(() => {
    const q = reviewSearch.trim().toLowerCase();
    return reviews.filter((rev) => {
      if (reviewFilter !== 'all' && rev.status !== reviewFilter) return false;
      if (q) {
        const courseTitle = courseTitleMap.get(rev.courseId) ?? rev.courseId;
        return `${rev.author} ${rev.comment} ${courseTitle}`.toLowerCase().includes(q);
      }
      return true;
    });
  }, [reviews, reviewFilter, reviewSearch, courseTitleMap]);

  const filteredQuestions = useMemo(() => {
    const q = questionSearch.trim().toLowerCase();
    return lessonQuestions.filter((item) => {
      if (questionFilter !== 'all' && item.status !== questionFilter) return false;
      if (q) {
        const repliesText = (item.replies ?? []).map((r) => r.content).join(' ');
        return `${item.author} ${item.content} ${repliesText}`.toLowerCase().includes(q);
      }
      return true;
    });
  }, [lessonQuestions, questionFilter, questionSearch]);

  const filteredContacts = useMemo(() => {
    const q = contactSearch.trim().toLowerCase();
    return contactMessages.filter((msg) => {
      if (contactFilter !== 'all' && msg.status !== contactFilter) return false;
      if (q) {
        return `${msg.name} ${msg.email} ${msg.subject} ${msg.message}`.toLowerCase().includes(q);
      }
      return true;
    });
  }, [contactMessages, contactFilter, contactSearch]);

  const auditActors = useMemo(() => {
    return Array.from(new Set(auditLogs.map((l) => l.actor).filter(Boolean)));
  }, [auditLogs]);

  const filteredAuditLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return auditLogs.filter((log) => {
      if (auditActorFilter !== 'all' && log.actor !== auditActorFilter) return false;
      if (q) {
        return `${log.action} ${log.target} ${log.actor} ${log.date}`.toLowerCase().includes(q);
      }
      return true;
    });
  }, [auditLogs, auditActorFilter, auditSearch]);

  const paginatedReviews = filteredReviews.slice(
    (reviewPage - 1) * reviewPageSize,
    reviewPage * reviewPageSize
  );
  const paginatedQuestions = filteredQuestions.slice(
    (questionPage - 1) * questionPageSize,
    questionPage * questionPageSize
  );
  const paginatedContacts = filteredContacts.slice(
    (contactPage - 1) * contactPageSize,
    contactPage * contactPageSize
  );
  const paginatedAuditLogs = filteredAuditLogs.slice(
    (auditPage - 1) * auditPageSize,
    auditPage * auditPageSize
  );

  const subTabs: {
    id: ModerationSubTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    pending?: number;
    total: number;
  }[] = [
    { id: 'reviews', label: 'Avis', icon: Star, pending: pendingReviewsCount, total: reviews.length },
    {
      id: 'questions',
      label: 'Questions',
      icon: MessageSquare,
      pending: pendingQuestionsCount,
      total: lessonQuestions.length,
    },
    { id: 'contact', label: 'Contact', icon: Mail, pending: newContactCount, total: contactMessages.length },
    { id: 'audit', label: "Journal d'audit", icon: History, total: auditLogs.length },
  ];

  return (
    <div className="space-y-5">
      {/* Sub-navigation pills */}
      <div className="flex flex-wrap items-center gap-2">
        {subTabs.map((item) => {
          const Icon = item.icon;
          const active = subTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSubTab(item.id)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-2xl text-xs font-semibold transition-all duration-150 cursor-pointer border ${
                active
                  ? 'bg-[#141413] text-white border-[#141413] shadow-xs'
                  : 'bg-white text-[#5C5953] border-border hover:border-[#D3CFC6] hover:text-foreground'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{item.label}</span>
              {item.pending && item.pending > 0 ? (
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums leading-none ${
                    active ? 'bg-[#FF5218] text-white' : 'bg-[#FFF0E8] text-[#D94312]'
                  }`}
                >
                  {item.pending}
                </span>
              ) : (
                <span
                  className={`text-[10px] tabular-nums ${
                    active ? 'text-[#B5B0A8]' : 'text-[#8E8A82]'
                  }`}
                >
                  {item.total}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* AVIS */}
      {subTab === 'reviews' && (
        <Card className="rounded-2xl border border-border bg-white ring-0 py-0 shadow-[0_1px_2px_rgba(20,20,19,0.03)]">
          <CardContent className="p-5 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-foreground">
                  Avis des apprenants
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Publie ou masque les avis visibles sur les fiches de cours.
                </p>
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-[#8E8A82] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <Input
                  type="search"
                  value={reviewSearch}
                  onChange={(e) => {
                    setReviewSearch(e.target.value);
                    setReviewPage(1);
                  }}
                  placeholder="Filtrer par auteur, cours…"
                  className="h-9 pl-8 rounded-xl border-border bg-background text-xs"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(['all', 'En attente', 'Publié', 'Masqué'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => {
                    setReviewFilter(st);
                    setReviewPage(1);
                  }}
                  className={`px-3 py-1 rounded-full text-[11px] font-semibold transition-colors cursor-pointer ${
                    reviewFilter === st
                      ? 'bg-[#FFEFE8] text-[#D94312]'
                      : 'bg-muted text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {st === 'all' ? 'Tous' : st}
                </button>
              ))}
            </div>

            {paginatedReviews.length === 0 ? (
              <div className="py-10 text-center space-y-2 rounded-2xl bg-background border border-dashed border-border">
                <Inbox className="w-7 h-7 text-[#B5B0A8] mx-auto" />
                <p className="text-xs font-medium text-muted-foreground">
                  Aucun avis ne correspond à ce filtre.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {paginatedReviews.map((rev) => {
                  const courseTitle = courseTitleMap.get(rev.courseId) ?? rev.courseId;
                  return (
                    <div
                      key={rev.id}
                      className="p-4 rounded-2xl border border-border bg-[#FCFBFA] hover:bg-white transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-bold text-foreground">{rev.author}</span>
                          <span className="text-[#8E8A82]">· {courseTitle}</span>
                          <span className="text-[#8E8A82]">· {rev.date}</span>
                          <Badge
                            variant="secondary"
                            className={`px-2 py-0.5 rounded-full font-semibold text-[10px] h-auto ${
                              rev.status === 'Publié'
                                ? 'bg-[#EAF7EF] text-[#1D9A56]'
                                : rev.status === 'En attente'
                                  ? 'bg-[#FEF3C7] text-[#B45309]'
                                  : 'bg-muted text-muted-foreground'
                            }`}
                          >
                            {rev.status}
                          </Badge>
                        </div>
                        <div className="flex items-center gap-0.5 text-[#FF5218]">
                          {Array.from({ length: rev.rating }).map((_, idx) => (
                            <Star key={idx} className="w-3.5 h-3.5 fill-current" />
                          ))}
                        </div>
                        <p className="text-sm text-[#3D3B37] leading-relaxed">{rev.comment}</p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {rev.status !== 'Publié' && (
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => onModerateReview(rev.id, 'Publié')}
                            className="px-3 h-8 rounded-xl bg-[#1D9A56] hover:bg-[#177e46] text-white text-xs font-semibold gap-1.5 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Publier</span>
                          </Button>
                        )}
                        {rev.status !== 'Masqué' && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => onModerateReview(rev.id, 'Masqué')}
                            className="px-3 h-8 rounded-xl border-border bg-white hover:bg-muted text-xs font-semibold text-[#4A4741] gap-1.5 cursor-pointer"
                          >
                            <EyeOff className="w-3.5 h-3.5" />
                            <span>Masquer</span>
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <AdminPagination
              currentPage={reviewPage}
              totalItems={filteredReviews.length}
              pageSize={reviewPageSize}
              onPageChange={setReviewPage}
              onPageSizeChange={setReviewPageSize}
              itemLabel="avis"
            />
          </CardContent>
        </Card>
      )}

      {/* QUESTIONS */}
      {subTab === 'questions' && (
        <Card className="rounded-2xl border border-border bg-white ring-0 py-0 shadow-[0_1px_2px_rgba(20,20,19,0.03)]">
          <CardContent className="p-5 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-foreground">
                  Questions des apprenants
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Réponds directement aux questions posées dans les leçons.
                </p>
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-[#8E8A82] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <Input
                  type="search"
                  value={questionSearch}
                  onChange={(e) => {
                    setQuestionSearch(e.target.value);
                    setQuestionPage(1);
                  }}
                  placeholder="Rechercher une question…"
                  className="h-9 pl-8 rounded-xl border-border bg-background text-xs"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(['all', 'En attente', 'Répondu'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => {
                    setQuestionFilter(st);
                    setQuestionPage(1);
                  }}
                  className={`px-3 py-1 rounded-full text-[11px] font-semibold transition-colors cursor-pointer ${
                    questionFilter === st
                      ? 'bg-[#FFEFE8] text-[#D94312]'
                      : 'bg-muted text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {st === 'all' ? 'Toutes' : st}
                </button>
              ))}
            </div>

            {paginatedQuestions.length === 0 ? (
              <div className="py-10 text-center space-y-2 rounded-2xl bg-background border border-dashed border-border">
                <MessageSquare className="w-7 h-7 text-[#B5B0A8] mx-auto" />
                <p className="text-xs font-medium text-muted-foreground">
                  Aucune question trouvée pour ce filtre.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {paginatedQuestions.map((q) => (
                  <div
                    key={q.id}
                    className="p-4 rounded-2xl border border-border bg-[#FCFBFA] space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-foreground">{q.author}</span>
                        <span className="text-[#8E8A82]">· {q.date}</span>
                      </div>
                      <Badge
                        variant="secondary"
                        className={`px-2 py-0.5 rounded-full font-semibold text-[10px] h-auto ${
                          q.status === 'Répondu'
                            ? 'bg-[#EAF7EF] text-[#1D9A56]'
                            : 'bg-[#FEF3C7] text-[#B45309]'
                        }`}
                      >
                        {q.status}
                      </Badge>
                    </div>
                    <p className="text-sm text-foreground leading-relaxed">{q.content}</p>
                    {q.replies && q.replies.length > 0 && (
                      <div className="space-y-1.5">
                        {q.replies.map((rep) => (
                          <div
                            key={rep.id}
                            className="px-3.5 py-2.5 rounded-xl bg-[#F2F7F4] border border-[#DCECE2] text-xs text-[#28593E]"
                          >
                            <span className="font-semibold">
                              {rep.author} ({rep.date}) :
                            </span>{' '}
                            {rep.content}
                          </div>
                        ))}
                      </div>
                    )}
                    <div className="flex gap-2 pt-0.5">
                      <Input
                        type="text"
                        value={replyByQ[q.id] ?? ''}
                        onChange={(e) => onReplyChange(q.id, e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && (replyByQ[q.id] ?? '').trim()) {
                            e.preventDefault();
                            onAnswerQuestion(q.id);
                          }
                        }}
                        placeholder="Écrire une réponse claire et bienveillante…"
                        className="flex-1 h-9 px-3 rounded-xl border-border bg-white text-xs"
                      />
                      <Button
                        type="button"
                        disabled={!(replyByQ[q.id] ?? '').trim()}
                        onClick={() => onAnswerQuestion(q.id)}
                        className="px-4 h-9 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-semibold gap-1.5 cursor-pointer disabled:opacity-40"
                      >
                        <Send className="w-3 h-3" />
                        <span>Répondre</span>
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <AdminPagination
              currentPage={questionPage}
              totalItems={filteredQuestions.length}
              pageSize={questionPageSize}
              onPageChange={setQuestionPage}
              onPageSizeChange={setQuestionPageSize}
              itemLabel="question"
            />
          </CardContent>
        </Card>
      )}

      {/* CONTACT */}
      {subTab === 'contact' && (
        <Card className="rounded-2xl border border-border bg-white ring-0 py-0 shadow-[0_1px_2px_rgba(20,20,19,0.03)]">
          <CardContent className="p-5 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-foreground">
                  Messages de contact
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Demandes envoyées depuis le formulaire public.
                </p>
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-[#8E8A82] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <Input
                  type="search"
                  value={contactSearch}
                  onChange={(e) => {
                    setContactSearch(e.target.value);
                    setContactPage(1);
                  }}
                  placeholder="Rechercher nom, e-mail, objet…"
                  className="h-9 pl-8 rounded-xl border-border bg-background text-xs"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(['all', 'Nouveau', 'Traité'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => {
                    setContactFilter(st);
                    setContactPage(1);
                  }}
                  className={`px-3 py-1 rounded-full text-[11px] font-semibold transition-colors cursor-pointer ${
                    contactFilter === st
                      ? 'bg-[#FFEFE8] text-[#D94312]'
                      : 'bg-muted text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {st === 'all' ? 'Tous' : st}
                </button>
              ))}
            </div>

            {paginatedContacts.length === 0 ? (
              <div className="py-10 text-center space-y-2 rounded-2xl bg-background border border-dashed border-border">
                <Mail className="w-7 h-7 text-[#B5B0A8] mx-auto" />
                <p className="text-xs font-medium text-muted-foreground">
                  Aucun message pour le moment.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {paginatedContacts.map((msg) => (
                  <div
                    key={msg.id}
                    className="p-4 rounded-2xl border border-border bg-[#FCFBFA] flex flex-col sm:flex-row sm:items-start justify-between gap-4"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-bold text-foreground">{msg.name}</span>
                        <span className="text-[#8E8A82]">· {msg.email}</span>
                        <span className="text-[#8E8A82]">· {msg.date}</span>
                        <Badge
                          variant="secondary"
                          className={`px-2 py-0.5 rounded-full font-semibold text-[10px] h-auto ${
                            msg.status === 'Traité'
                              ? 'bg-[#EAF7EF] text-[#1D9A56]'
                              : 'bg-[#FEF3C7] text-[#B45309]'
                          }`}
                        >
                          {msg.status}
                        </Badge>
                      </div>
                      <p className="text-xs font-semibold text-[#D94312]">{msg.subject}</p>
                      <p className="text-sm text-[#3D3B37] whitespace-pre-wrap leading-relaxed">
                        {msg.message}
                      </p>
                    </div>

                    <Button
                      type="button"
                      variant={msg.status === 'Traité' ? 'outline' : 'default'}
                      size="sm"
                      onClick={() =>
                        onContactStatus(
                          msg.id,
                          msg.status === 'Traité' ? 'Nouveau' : 'Traité'
                        )
                      }
                      className={`px-3 h-8 rounded-xl text-xs font-semibold gap-1.5 shrink-0 cursor-pointer ${
                        msg.status === 'Traité'
                          ? 'border-border bg-white text-[#4A4741] hover:bg-muted'
                          : 'bg-[#141413] hover:bg-[#2A2926] text-white'
                      }`}
                    >
                      {msg.status === 'Traité' ? (
                        <>
                          <RotateCcw className="w-3 h-3" />
                          <span>Rouvrir</span>
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Marquer traité</span>
                        </>
                      )}
                    </Button>
                  </div>
                ))}
              </div>
            )}

            <AdminPagination
              currentPage={contactPage}
              totalItems={filteredContacts.length}
              pageSize={contactPageSize}
              onPageChange={setContactPage}
              onPageSizeChange={setContactPageSize}
              itemLabel="message"
            />
          </CardContent>
        </Card>
      )}

      {/* JOURNAL D'AUDIT (ACTIONS ADMIN) */}
      {subTab === 'audit' && (
        <Card className="rounded-2xl border border-border bg-white ring-0 py-0 shadow-[0_1px_2px_rgba(20,20,19,0.03)]">
          <CardContent className="p-5 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-foreground">
                  Journal des actions administrateur
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Historique paginé de toutes les opérations de modération et de gestion.
                </p>
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-[#8E8A82] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <Input
                  type="search"
                  value={auditSearch}
                  onChange={(e) => {
                    setAuditSearch(e.target.value);
                    setAuditPage(1);
                  }}
                  placeholder="Rechercher action, cible…"
                  className="h-9 pl-8 rounded-xl border-border bg-background text-xs"
                />
              </div>
            </div>

            {auditActors.length > 1 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setAuditActorFilter('all');
                    setAuditPage(1);
                  }}
                  className={`px-3 py-1 rounded-full text-[11px] font-semibold transition-colors cursor-pointer ${
                    auditActorFilter === 'all'
                      ? 'bg-[#FFEFE8] text-[#D94312]'
                      : 'bg-muted text-muted-foreground hover:text-foreground'
                  }`}
                >
                  Tous les acteurs
                </button>
                {auditActors.map((actor) => (
                  <button
                    key={actor}
                    type="button"
                    onClick={() => {
                      setAuditActorFilter(actor);
                      setAuditPage(1);
                    }}
                    className={`px-3 py-1 rounded-full text-[11px] font-semibold transition-colors cursor-pointer ${
                      auditActorFilter === actor
                        ? 'bg-[#FFEFE8] text-[#D94312]'
                        : 'bg-muted text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {actor}
                  </button>
                ))}
              </div>
            )}

            {paginatedAuditLogs.length === 0 ? (
              <div className="py-10 text-center space-y-2 rounded-2xl bg-background border border-dashed border-border">
                <History className="w-7 h-7 text-[#B5B0A8] mx-auto" />
                <p className="text-xs font-medium text-muted-foreground">
                  Aucune action enregistrée pour cette recherche.
                </p>
              </div>
            ) : (
              <div className="rounded-2xl border border-border overflow-hidden divide-y divide-[#F2EFE9]">
                {paginatedAuditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="px-4 py-3.5 bg-white hover:bg-background/70 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-muted text-foreground font-semibold">
                        {log.action}
                      </span>
                      <span className="text-[#4A4741] truncate">{log.target}</span>
                    </div>
                    <div className="flex items-center gap-2 text-[#8E8A82] shrink-0 tabular-nums">
                      <span className="font-medium text-[#5C5953]">{log.actor}</span>
                      <span>·</span>
                      <span>{log.date}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <AdminPagination
              currentPage={auditPage}
              totalItems={filteredAuditLogs.length}
              pageSize={auditPageSize}
              onPageChange={setAuditPage}
              onPageSizeChange={setAuditPageSize}
              pageSizeOptions={[10, 20, 50]}
              itemLabel="action"
            />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
