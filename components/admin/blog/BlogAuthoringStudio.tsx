'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery } from 'convex/react';
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  Loader2,
  PenLine,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Square,
  Wand2,
} from 'lucide-react';
import { toast } from 'sonner';
import dynamic from 'next/dynamic';
import { api } from '@/convex/_generated/api';
import type { Doc, Id } from '@/convex/_generated/dataModel';
import { BlogMetadataCard } from '@/components/admin/blog/BlogMetadataCard';
import { BlogSectionCard } from '@/components/admin/blog/BlogSectionCard';

const BlogAutomationModal = dynamic(
  () => import('@/components/admin/blog/BlogAutomationModal').then((m) => m.BlogAutomationModal),
  { ssr: false }
);
const BlogLivePreview = dynamic(
  () => import('@/components/admin/blog/BlogLivePreview').then((m) => m.BlogLivePreview),
  {
    ssr: false,
    loading: () => (
      <div className="rounded-2xl border border-border bg-card p-6 text-xs text-muted-foreground animate-pulse">
        Chargement de l&apos;aperçu…
      </div>
    ),
  }
);
import { useAppState } from '@/components/providers/AppProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import {
  computeBlogReadTime,
  countBlogWords,
  createArticleStreamParser,
  createEmptyBlogDraft,
  createSseLineDecoder,
  mergeGhostSuggestion,
  parseSectionCalloutStream,
  parseSectionCodeStream,
  type BlogAutomationStartConfig,
  type BlogDraftState,
  type BlogSectionAiAction,
  type BlogSectionDraft,
} from '@/lib/core/blog-ai-stream';

interface BlogAuthoringStudioProps {
  initialPostId?: Id<'blogPosts'>;
  initialAutoConfig?: BlogAutomationStartConfig | null;
}

type SaveState = 'idle' | 'dirty' | 'saving' | 'saved' | 'error';

function formatSavedTime(date: Date): string {
  return date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

function buildConvexPayload(draft: BlogDraftState, status: 'draft' | 'published') {
  return {
    title: draft.title,
    ...(draft.slug.trim() ? { slug: draft.slug.trim() } : {}),
    category: draft.category || 'Tutoriels',
    excerpt: draft.excerpt,
    readTime: draft.readTime || 'Lecture 1 min',
    featured: draft.featured,
    accentVariant: draft.accentVariant,
    iconText: draft.iconText.trim() || '</>',
    associatedCourseSlug: draft.associatedCourseSlug.trim(),
    tags: draft.tags.map((t) => t.trim()).filter(Boolean),
    sections: draft.sections.map((s) => ({
      ...(s.heading?.trim() ? { heading: s.heading.trim() } : {}),
      body: s.body,
      ...(s.code?.trim()
        ? { code: s.code, codeLanguage: s.codeLanguage?.trim() || 'JAVASCRIPT' }
        : {}),
      ...(s.calloutBody?.trim()
        ? {
            calloutTitle: s.calloutTitle?.trim() || 'MÉTHODE',
            calloutBody: s.calloutBody,
          }
        : {}),
    })),
    status,
    seo: {
      ...(draft.seo.metaTitle.trim() ? { metaTitle: draft.seo.metaTitle.trim() } : {}),
      ...(draft.seo.metaDescription.trim()
        ? { metaDescription: draft.seo.metaDescription.trim() }
        : {}),
      ...(draft.seo.keywords.length > 0 ? { keywords: draft.seo.keywords } : {}),
    },
  };
}

function postToDraftState(post: Doc<'blogPosts'>): BlogDraftState {
  return {
    title: post.title === 'Brouillon sans titre' ? '' : post.title,
    slug: post.slug,
    category: post.category,
    excerpt: post.excerpt,
    readTime: post.readTime || 'Lecture 1 min',
    accentVariant: post.accentVariant,
    iconText: post.iconText || '</>',
    associatedCourseSlug: post.associatedCourseSlug || '',
    tags: post.tags ?? [],
    featured: Boolean(post.featured),
    status: post.status,
    sections:
      post.sections && post.sections.length > 0
        ? post.sections
        : [{ heading: '', body: '' }],
    seo: {
      metaTitle: post.seo?.metaTitle ?? '',
      metaDescription: post.seo?.metaDescription ?? '',
      keywords: post.seo?.keywords ?? [],
    },
  };
}

export function BlogAuthoringStudio({
  initialPostId,
  initialAutoConfig = null,
}: BlogAuthoringStudioProps) {
  const existingPost = useQuery(
    api.blog.getPostForAdmin,
    initialPostId ? { postId: initialPostId } : 'skip'
  );

  if (initialPostId && existingPost === undefined) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center text-xs text-muted-foreground gap-2">
        <Loader2 className="w-4 h-4 animate-spin text-[#FF5218]" />
        Chargement de l’article…
      </div>
    );
  }

  if (initialPostId && existingPost === null) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center gap-3 text-center">
        <h1 className="text-lg font-extrabold text-foreground">Article introuvable</h1>
        <p className="text-xs text-muted-foreground">
          Cet article n’existe plus ou a été supprimé.
        </p>
        <Button
          nativeButton={false}
          render={
            <Link
              href="/admin/gestion?tab=blog"
              className="h-9 px-4 rounded-xl bg-[#FF5218] text-white text-xs font-bold"
            />
          }
        >
          Retour au Blog
        </Button>
      </div>
    );
  }

  return (
    <BlogAuthoringStudioEditor
      key={existingPost?._id ?? 'new'}
      initialPost={existingPost ?? null}
      initialAutoConfig={initialAutoConfig}
    />
  );
}

function BlogAuthoringStudioEditor({
  initialPost,
  initialAutoConfig,
}: {
  initialPost: Doc<'blogPosts'> | null;
  initialAutoConfig: BlogAutomationStartConfig | null;
}) {
  const { state } = useAppState();
  const createPost = useMutation(api.blog.createPost);
  const updatePost = useMutation(api.blog.updatePost);

  const [postId, setPostId] = useState<Id<'blogPosts'> | null>(
    initialPost?._id ?? null
  );
  const [draft, setDraft] = useState<BlogDraftState>(() =>
    initialPost ? postToDraftState(initialPost) : createEmptyBlogDraft()
  );
  const [tagsText, setTagsText] = useState(() =>
    initialPost ? (initialPost.tags ?? []).join(', ') : ''
  );
  const [seoKeywordsText, setSeoKeywordsText] = useState(() =>
    initialPost ? (initialPost.seo?.keywords ?? []).join(', ') : ''
  );
  const [autoReadTime, setAutoReadTime] = useState(true);

  const [mobileView, setMobileView] = useState<'editor' | 'preview'>('editor');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [seoOpen, setSeoOpen] = useState(false);
  const [automationOpen, setAutomationOpen] = useState(false);
  const [ghostEnabled, setGhostEnabled] = useState(true);

  const [saveState, setSaveState] = useState<SaveState>(
    initialPost ? 'saved' : 'idle'
  );
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(() =>
    initialPost ? new Date(initialPost.updatedAt) : null
  );
  const [saveError, setSaveError] = useState('');

  // Streaming & rollback state
  const [articleStreaming, setArticleStreaming] = useState(false);
  const [articleSnapshot, setArticleSnapshot] = useState<BlogDraftState | null>(null);
  const [sectionStream, setSectionStream] = useState<{
    index: number;
    action: BlogSectionAiAction;
  } | null>(null);
  const [sectionSnapshots, setSectionSnapshots] = useState<Record<number, BlogSectionDraft>>({});
  const [metaLoading, setMetaLoading] = useState(false);

  const activeAbortRef = useRef<AbortController | null>(null);
  const autoRunConsumedRef = useRef(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const draftRef = useRef(draft);
  const postIdRef = useRef(postId);
  const isDirtyRef = useRef(false);

  const isStreaming = articleStreaming || sectionStream !== null;
  const globalBusy = isStreaming || metaLoading;

  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);

  useEffect(() => {
    postIdRef.current = postId;
  }, [postId]);

  const courses = useMemo(
    () => (state?.courses ?? []).filter((c) => c.status === 'Publié'),
    [state?.courses]
  );

  const associatedCourse = useMemo(() => {
    if (!draft.associatedCourseSlug) return null;
    const found = courses.find((c) => c.slug === draft.associatedCourseSlug);
    return found
      ? { slug: found.slug, title: found.title, iconText: found.iconText }
      : null;
  }, [courses, draft.associatedCourseSlug]);

  const wordCount = useMemo(() => countBlogWords(draft.sections), [draft.sections]);

  const applyDraftUpdate = useCallback(
    (updater: (prev: BlogDraftState) => BlogDraftState, markDirty = true) => {
      setDraft((prev) => {
        const next = updater(prev);
        if (autoReadTime) {
          next.readTime = computeBlogReadTime(next.sections);
        }
        return next;
      });
      if (markDirty) {
        isDirtyRef.current = true;
        setSaveState('dirty');
        setSaveError('');
      }
    },
    [autoReadTime]
  );

  const persistToConvex = useCallback(
    async (statusOverride?: 'draft' | 'published', showToast = false) => {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }

      const current = draftRef.current;
      const targetStatus = statusOverride ?? current.status;
      setSaveState('saving');
      setSaveError('');

      try {
        const payload = buildConvexPayload(current, targetStatus);
        if (postIdRef.current) {
          const updated = await updatePost({ postId: postIdRef.current, ...payload });
          if (updated) {
            setDraft((prev) => ({
              ...prev,
              slug: updated.slug,
              status: updated.status,
            }));
          }
        } else {
          const created = await createPost(payload);
          if (created) {
            postIdRef.current = created._id;
            setPostId(created._id);
            setDraft((prev) => ({
              ...prev,
              slug: created.slug,
              status: created.status,
            }));
            window.history.replaceState(null, '', `/admin/blog/studio/${created._id}`);
          }
        }
        isDirtyRef.current = false;
        setSaveState('saved');
        setLastSavedAt(new Date());
        if (showToast) {
          toast.success(
            targetStatus === 'published'
              ? 'Article publié sur /blog !'
              : 'Brouillon enregistré.'
          );
        }
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Échec de l’enregistrement.';
        setSaveState('error');
        setSaveError(msg);
        if (showToast) toast.error(msg);
      }
    },
    [createPost, updatePost]
  );

  // Debounced autosave — suspended while streaming
  useEffect(() => {
    if (isStreaming || !isDirtyRef.current) return;
    if (!postId && !draft.title.trim() && !draft.excerpt.trim() && wordCount < 3) {
      return;
    }

    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    const delay = postId ? 1500 : 1200;
    saveTimerRef.current = setTimeout(() => {
      void persistToConvex(draftRef.current.status, false);
    }, delay);

    return () => {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
    };
  }, [draft, isStreaming, postId, wordCount, persistToConvex]);

  // Warn before unloading tab if unsaved changes or active stream
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isDirtyRef.current || isStreaming) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isStreaming]);

  // Cleanup any active stream on unmount
  useEffect(() => {
    return () => {
      activeAbortRef.current?.abort();
    };
  }, []);

  const stopActiveStream = useCallback(() => {
    activeAbortRef.current?.abort();
    activeAbortRef.current = null;
  }, []);

  const consumeSse = useCallback(
    async (
      body: Record<string, unknown>,
      signal: AbortSignal,
      onDelta: (text: string) => void
    ) => {
      const res = await fetch('/api/admin/ai-blog', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal,
      });

      if (!res.ok || !res.body) {
        const err = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(err?.error ?? 'Le moteur IA est indisponible.');
      }

      const reader = res.body.getReader();
      const textDecoder = new TextDecoder();
      let streamError: string | null = null;
      const decodeSse = createSseLineDecoder((evt) => {
        if (evt.type === 'delta' && evt.text) onDelta(evt.text);
        else if (evt.type === 'error' && evt.message) streamError = evt.message;
      });

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        decodeSse(textDecoder.decode(value, { stream: true }));
        if (streamError) throw new Error(streamError);
      }
      decodeSse('\n\n');
    },
    []
  );

  const startArticleGeneration = useCallback(
    async (config: BlogAutomationStartConfig) => {
      activeAbortRef.current?.abort();
      const controller = new AbortController();
      activeAbortRef.current = controller;

      const current = draftRef.current;
      const hasExistingContent = Boolean(
        current.title.trim() || current.sections.some((s) => s.body.trim())
      );
      if (hasExistingContent) {
        setArticleSnapshot({
          ...current,
          tags: [...current.tags],
          sections: current.sections.map((s) => ({ ...s })),
          seo: { ...current.seo, keywords: [...current.seo.keywords] },
        });
      }

      // Pre-associate selected course immediately
      if (config.sourceType === 'course' && config.courseSlug) {
        setDraft((prev) => ({ ...prev, associatedCourseSlug: config.courseSlug! }));
      }

      setArticleStreaming(true);
      const parser = createArticleStreamParser();

      const applyParsed = (snap: ReturnType<typeof parser.getState>) => {
        setDraft((prev) => ({
          ...prev,
          title: snap.title || prev.title,
          category: snap.category || prev.category,
          iconText: snap.iconText || prev.iconText,
          excerpt: snap.excerpt || prev.excerpt,
          tags: snap.tags.length > 0 ? snap.tags : prev.tags,
          readTime: snap.readTime,
          associatedCourseSlug:
            config.sourceType === 'course' && config.courseSlug
              ? config.courseSlug
              : prev.associatedCourseSlug,
          seo: {
            metaTitle: snap.seo.metaTitle || prev.seo.metaTitle,
            metaDescription: snap.seo.metaDescription || prev.seo.metaDescription,
            keywords:
              snap.seo.keywords.length > 0 ? snap.seo.keywords : prev.seo.keywords,
          },
          sections: snap.sections.length > 0 ? snap.sections : prev.sections,
        }));
        if (snap.tags.length > 0) setTagsText(snap.tags.join(', '));
        if (snap.seo.keywords.length > 0) {
          setSeoKeywordsText(snap.seo.keywords.join(', '));
        }
      };

      try {
        await consumeSse(
          {
            mode: 'generate_article',
            sourceType: config.sourceType,
            prompt: config.prompt,
            courseId: config.courseId,
            chapterId: config.chapterId,
            sectionCount: config.sectionCount,
            includeCode: config.includeCode,
            tone: config.tone,
          },
          controller.signal,
          (delta) => {
            applyParsed(parser.push(delta));
          }
        );
        applyParsed(parser.finish());
        isDirtyRef.current = true;
        setSaveState('dirty');
        toast.success('Brouillon généré ! Tu peux maintenant le peaufiner en direct.');
      } catch (err) {
        applyParsed(parser.finish());
        if (controller.signal.aborted) {
          toast.info('Génération interrompue — le texte déjà rédigé est conservé.');
        } else {
          toast.warning(
            err instanceof Error
              ? err.message
              : 'Interruption pendant la génération — le texte reçu est conservé.'
          );
        }
        isDirtyRef.current = true;
        setSaveState('dirty');
      } finally {
        if (activeAbortRef.current === controller) activeAbortRef.current = null;
        setArticleStreaming(false);
        // Trigger quick autosave once stream ends
        setTimeout(() => {
          if (isDirtyRef.current && !activeAbortRef.current) {
            void persistToConvex(draftRef.current.status, false);
          }
        }, 600);
      }
    },
    [consumeSse, persistToConvex]
  );

  // Trigger auto-generation when arriving from BlogPanel modal handoff
  useEffect(() => {
    if (!initialAutoConfig || autoRunConsumedRef.current) return;
    autoRunConsumedRef.current = true;
    void startArticleGeneration(initialAutoConfig);
  }, [initialAutoConfig, startArticleGeneration]);

  const handleRunSectionAi = useCallback(
    async (
      index: number,
      action: BlogSectionAiAction,
      customInstruction?: string
    ) => {
      const target = draftRef.current.sections[index];
      if (!target) return;

      activeAbortRef.current?.abort();
      const controller = new AbortController();
      activeAbortRef.current = controller;

      setSectionSnapshots((prev) => ({ ...prev, [index]: { ...target } }));
      setSectionStream({ index, action });

      const baseBody = target.body;
      let accumulated = '';

      const previousSectionsSummary = draftRef.current.sections
        .slice(0, index)
        .map((s, i) => `${i + 1}. ${s.heading || 'Section'} : ${s.body.slice(0, 140)}`)
        .join('\n');

      try {
        await consumeSse(
          {
            mode: 'section_assist',
            action,
            customInstruction,
            articleTitle: draftRef.current.title,
            category: draftRef.current.category,
            section: { heading: target.heading, body: target.body },
            previousSectionsSummary,
          },
          controller.signal,
          (delta) => {
            accumulated += delta;
            setDraft((prev) => {
              const nextSections = [...prev.sections];
              const current = nextSections[index];
              if (!current) return prev;

              if (action === 'continue') {
                nextSections[index] = {
                  ...current,
                  body: mergeGhostSuggestion(baseBody, accumulated),
                };
              } else if (action === 'expand' || action === 'rewrite' || action === 'custom') {
                nextSections[index] = { ...current, body: accumulated.trimStart() };
              } else if (action === 'add_code') {
                const parsed = parseSectionCodeStream(accumulated);
                nextSections[index] = {
                  ...current,
                  codeLanguage: parsed.codeLanguage,
                  code: parsed.code,
                };
              } else if (action === 'add_callout') {
                const parsed = parseSectionCalloutStream(accumulated);
                nextSections[index] = {
                  ...current,
                  calloutTitle: parsed.calloutTitle,
                  calloutBody: parsed.calloutBody,
                };
              }

              return {
                ...prev,
                sections: nextSections,
                readTime: autoReadTime ? computeBlogReadTime(nextSections) : prev.readTime,
              };
            });
          }
        );
        isDirtyRef.current = true;
        setSaveState('dirty');
      } catch (err) {
        if (controller.signal.aborted) {
          toast.info('Génération arrêtée — le résultat partiel est conservé.');
        } else {
          toast.error(err instanceof Error ? err.message : 'Action IA interrompue.');
        }
        isDirtyRef.current = true;
        setSaveState('dirty');
      } finally {
        if (activeAbortRef.current === controller) activeAbortRef.current = null;
        setSectionStream(null);
        setTimeout(() => {
          if (isDirtyRef.current && !activeAbortRef.current) {
            void persistToConvex(draftRef.current.status, false);
          }
        }, 600);
      }
    },
    [autoReadTime, consumeSse, persistToConvex]
  );

  const handleRequestAutocomplete = useCallback(
    async (
      sectionIndex: number,
      textBeforeCursor: string,
      signal: AbortSignal
    ): Promise<string> => {
      const section = draftRef.current.sections[sectionIndex];
      let output = '';
      await consumeSse(
        {
          mode: 'autocomplete',
          articleTitle: draftRef.current.title,
          sectionHeading: section?.heading ?? '',
          textBeforeCursor,
        },
        signal,
        (delta) => {
          output += delta;
        }
      );
      return output;
    },
    [consumeSse]
  );

  const handleAutoFillMetadata = async () => {
    setMetaLoading(true);
    try {
      const res = await fetch('/api/admin/ai-blog', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'generate_metadata',
          title: draft.title,
          category: draft.category,
          sections: draft.sections,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        title?: string;
        category?: string;
        excerpt?: string;
        tags?: string[];
        iconText?: string;
        suggestedCourseSlug?: string;
        seo?: { metaTitle: string; metaDescription: string; keywords: string[] };
      };
      if (!res.ok) {
        toast.error(data.error ?? 'Impossible de générer les métadonnées.');
        return;
      }

      applyDraftUpdate((prev) => ({
        ...prev,
        title: prev.title.trim() ? prev.title : data.title || prev.title,
        category: data.category || prev.category,
        excerpt: data.excerpt || prev.excerpt,
        tags: data.tags && data.tags.length > 0 ? data.tags : prev.tags,
        iconText: data.iconText || prev.iconText,
        associatedCourseSlug:
          prev.associatedCourseSlug || data.suggestedCourseSlug || '',
        seo: {
          metaTitle: data.seo?.metaTitle || prev.seo.metaTitle,
          metaDescription: data.seo?.metaDescription || prev.seo.metaDescription,
          keywords:
            data.seo?.keywords && data.seo.keywords.length > 0
              ? data.seo.keywords
              : prev.seo.keywords,
        },
      }));
      if (data.tags && data.tags.length > 0) setTagsText(data.tags.join(', '));
      if (data.seo?.keywords && data.seo.keywords.length > 0) {
        setSeoKeywordsText(data.seo.keywords.join(', '));
      }
      setSeoOpen(true);
      toast.success('Métadonnées, tags, cours associé et SEO mis à jour !');
    } catch {
      toast.error('Erreur réseau lors de la génération SEO.');
    } finally {
      setMetaLoading(false);
    }
  };

  const handleRestoreArticleSnapshot = () => {
    if (!articleSnapshot) return;
    setDraft(articleSnapshot);
    setTagsText(articleSnapshot.tags.join(', '));
    setSeoKeywordsText(articleSnapshot.seo.keywords.join(', '));
    setArticleSnapshot(null);
    isDirtyRef.current = true;
    setSaveState('dirty');
    toast.info('Version précédente de l’article restaurée.');
  };

  const handleRestoreSection = (index: number) => {
    const snap = sectionSnapshots[index];
    if (!snap) return;
    applyDraftUpdate((prev) => {
      const next = [...prev.sections];
      next[index] = snap;
      return { ...prev, sections: next };
    });
    setSectionSnapshots((prev) => {
      const copy = { ...prev };
      delete copy[index];
      return copy;
    });
    toast.info(`Section ${index + 1} restaurée.`);
  };

  const handleMoveSection = (index: number, direction: 'up' | 'down') => {
    const targetIdx = direction === 'up' ? index - 1 : index + 1;
    applyDraftUpdate((prev) => {
      if (targetIdx < 0 || targetIdx >= prev.sections.length) return prev;
      const next = [...prev.sections];
      [next[index], next[targetIdx]] = [next[targetIdx], next[index]];
      return { ...prev, sections: next };
    });
  };

  return (
    <div className="space-y-4">
      {/* Top Sticky Studio Toolbar */}
      <div className="sticky top-0 z-20 -mx-4 sm:-mx-6 px-4 sm:px-6 py-3 bg-background/95 backdrop-blur border-b border-border">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/admin/gestion?tab=blog"
              className="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-white border border-border text-[#3D3B37] hover:border-[#141413] shrink-0 transition-colors"
              title="Retour à la liste des articles"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm font-extrabold text-foreground truncate">
                  Studio Blog IA
                </span>
                <Badge
                  className={
                    draft.status === 'published'
                      ? 'bg-success-subtle text-success-foreground border border-success-border text-[10px] font-bold'
                      : 'bg-muted text-[#5C5953] border border-input text-[10px] font-bold'
                  }
                >
                  {draft.status === 'published' ? 'Publié' : 'Brouillon'}
                </Badge>
              </div>
              <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                <span className="tabular-nums">{wordCount} mots</span>
                <span>·</span>
                <span>{draft.readTime}</span>
                <span>·</span>
                {isStreaming ? (
                  <span className="text-[#FF5218] font-semibold inline-flex items-center gap-1">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    Rédaction IA…
                  </span>
                ) : saveState === 'saving' ? (
                  <span className="inline-flex items-center gap-1">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    Sauvegarde…
                  </span>
                ) : saveState === 'saved' && lastSavedAt ? (
                  <span className="text-[#065F46] inline-flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" />
                    Enregistré à {formatSavedTime(lastSavedAt)}
                  </span>
                ) : saveState === 'error' ? (
                  <span className="text-[#C93B10] font-semibold" title={saveError}>
                    Erreur d’enregistrement
                  </span>
                ) : saveState === 'dirty' ? (
                  <span>Modifications non enregistrées…</span>
                ) : (
                  <span>Prêt</span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Ghost-text toggle */}
            <label className="hidden sm:inline-flex items-center gap-2 h-8 px-2.5 rounded-xl bg-white border border-border text-[11px] font-semibold text-[#3D3B37] cursor-pointer">
              <Switch
                checked={ghostEnabled}
                onCheckedChange={setGhostEnabled}
                className="scale-75"
              />
              <span>Auto-complétion Tab</span>
            </label>

            {articleSnapshot && !isStreaming && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleRestoreArticleSnapshot}
                className="h-8 rounded-xl border-input bg-white text-[11px] font-bold cursor-pointer"
              >
                <RotateCcw className="w-3 h-3 mr-1" />
                Restaurer avant IA
              </Button>
            )}

            {isStreaming ? (
              <Button
                type="button"
                size="sm"
                onClick={stopActiveStream}
                className="h-8 px-3 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
              >
                <Square className="w-3 h-3 mr-1.5 fill-current" />
                Arrêter l’IA
              </Button>
            ) : (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={metaLoading}
                  onClick={() => void handleAutoFillMetadata()}
                  className="h-8 px-3 rounded-xl border-input bg-white hover:border-[#141413] text-[11px] font-bold cursor-pointer"
                >
                  {metaLoading ? (
                    <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />
                  ) : (
                    <Wand2 className="w-3.5 h-3.5 mr-1 text-[#FF5218]" />
                  )}
                  SEO auto
                </Button>

                <Button
                  type="button"
                  size="sm"
                  onClick={() => setAutomationOpen(true)}
                  className="h-8 px-3 rounded-xl bg-[#FFF1EB] hover:bg-[#FFE3D6] text-[#FF5218] border border-[#FFD8C7] text-[11px] font-bold cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 mr-1" />
                  Automatiser IA
                </Button>
              </>
            )}

            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isStreaming || saveState === 'saving'}
              onClick={() => void persistToConvex('draft', true)}
              className="h-8 px-3 rounded-xl border-input bg-white text-[11px] font-bold cursor-pointer"
            >
              <Save className="w-3.5 h-3.5 mr-1" />
              Brouillon
            </Button>

            <Button
              type="button"
              size="sm"
              disabled={isStreaming || saveState === 'saving'}
              onClick={() => void persistToConvex('published', true)}
              className="h-8 px-4 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold cursor-pointer"
            >
              {draft.status === 'published' ? 'Mettre à jour' : 'Publier'}
            </Button>
          </div>
        </div>

        {/* Mobile/Tablet View Switcher */}
        <div className="mt-3 grid grid-cols-2 gap-1 p-1 rounded-xl bg-muted lg:hidden">
          <button
            type="button"
            onClick={() => setMobileView('editor')}
            className={`h-8 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
              mobileView === 'editor' ? 'bg-white text-foreground shadow-xs' : 'text-muted-foreground'
            }`}
          >
            <PenLine className="w-3.5 h-3.5" />
            Éditeur
          </button>
          <button
            type="button"
            onClick={() => setMobileView('preview')}
            className={`h-8 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
              mobileView === 'preview' ? 'bg-white text-foreground shadow-xs' : 'text-muted-foreground'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            Aperçu live
          </button>
        </div>
      </div>

      {/* 2-Column Studio Body */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Assisted Editor */}
        <div
          className={`lg:col-span-7 space-y-5 ${
            mobileView === 'preview' ? 'hidden lg:block' : ''
          }`}
        >
          {/* Main Article Header Card */}
          <BlogMetadataCard
            draft={draft}
            courses={courses}
            articleStreaming={articleStreaming}
            settingsOpen={settingsOpen}
            setSettingsOpen={setSettingsOpen}
            seoOpen={seoOpen}
            setSeoOpen={setSeoOpen}
            tagsText={tagsText}
            setTagsText={setTagsText}
            seoKeywordsText={seoKeywordsText}
            setSeoKeywordsText={setSeoKeywordsText}
            autoReadTime={autoReadTime}
            setAutoReadTime={setAutoReadTime}
            applyDraftUpdate={applyDraftUpdate}
          />

          {/* Sections Editor */}
          <div className="space-y-3">
            <div className="flex items-center justify-between px-1">
              <p className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
                Sections ({draft.sections.length})
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isStreaming}
                onClick={() =>
                  applyDraftUpdate((prev) => ({
                    ...prev,
                    sections: [...prev.sections, { heading: '', body: '' }],
                  }))
                }
                className="h-8 rounded-xl border-input bg-white text-xs font-bold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 mr-1" />
                Ajouter une section
              </Button>
            </div>

            {draft.sections.map((sec, idx) => (
              <BlogSectionCard
                key={idx}
                index={idx}
                total={draft.sections.length}
                section={sec}
                isStreaming={articleStreaming || sectionStream?.index === idx}
                streamingAction={
                  sectionStream?.index === idx ? sectionStream.action : null
                }
                canRestore={Boolean(sectionSnapshots[idx])}
                ghostEnabled={ghostEnabled}
                globalBusy={globalBusy}
                onChange={(nextSec) =>
                  applyDraftUpdate((prev) => {
                    const next = [...prev.sections];
                    next[idx] = nextSec;
                    return { ...prev, sections: next };
                  })
                }
                onRunAiAction={(action, customInstruction) =>
                  void handleRunSectionAi(idx, action, customInstruction)
                }
                onStopStream={stopActiveStream}
                onRestoreSnapshot={() => handleRestoreSection(idx)}
                onRequestAutocomplete={(text, signal) =>
                  handleRequestAutocomplete(idx, text, signal)
                }
                onMove={(dir) => handleMoveSection(idx, dir)}
                onRemove={() =>
                  applyDraftUpdate((prev) => ({
                    ...prev,
                    sections: prev.sections.filter((_, i) => i !== idx),
                  }))
                }
              />
            ))}
          </div>
        </div>

        {/* Right Column: Live /blog/[slug] Preview */}
        <div
          className={`lg:col-span-5 lg:sticky lg:top-24 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto lg:pr-1 ${
            mobileView === 'editor' ? 'hidden lg:block' : ''
          }`}
        >
          <BlogLivePreview
            draft={draft}
            authorName={state?.user?.name || 'Équipe Learnity'}
            associatedCourse={associatedCourse}
            isStreaming={isStreaming}
          />
        </div>
      </div>

      {/* Automation Modal */}
      <BlogAutomationModal
        open={automationOpen}
        onOpenChange={setAutomationOpen}
        courses={courses}
        onStartGeneration={(config) => void startArticleGeneration(config)}
      />
    </div>
  );
}
