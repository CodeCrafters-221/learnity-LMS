'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { useAppState } from '@/components/providers/AppProvider';
import { getConvexWorkspaceSaver } from '@/lib/client/convex-workspace-bridge';
import {
  deleteWorkspaceDraft,
  markWorkspaceDraftSynced,
  readPendingGuestDraft,
  readWorkspaceDraft,
  writeWorkspaceDraft,
} from '@/lib/client/workspace-idb';
import type { CourseProjectWorkspace } from '@/lib/core/lab-types';
import {
  addWorkspaceFile,
  applyCourseSectionCheckpoint,
  applySnippetAsCheckpoint,
  deleteWorkspaceFile,
  hydrateCourseWorkspaceForLesson,
  renameWorkspaceFile,
  restoreWorkspacePreviousSnapshot,
  updateWorkspaceFileContent,
  type LessonCodeSnippet,
} from '@/lib/core/lesson-workspace';
import type { LiveCodingAtelierBlock } from '@/lib/core/lesson-blocks';
import type { Course, Lesson } from '@/lib/core/types';

export type WorkspaceSaveStatus =
  | 'saved'
  | 'dirty'
  | 'saving'
  | 'offline'
  | 'conflict'
  | 'local';

export interface WorkspaceConflict {
  serverWorkspace: CourseProjectWorkspace;
  serverVersion: number;
}

function detectTailwindDefault(technology?: string, codeLanguage?: string): boolean {
  const combined = `${technology ?? ''} ${codeLanguage ?? ''}`.toLowerCase();
  return combined.includes('tailwind');
}

function getBroadcastChannelName(
  userId: string | undefined,
  courseSlug: string
): string {
  return `learnity-ws:${userId || 'guest'}:${courseSlug}`;
}

export interface UseCourseWorkspaceResult {
  workspace: CourseProjectWorkspace;
  sectionSnippets: LessonCodeSnippet[];
  atelier: LiveCodingAtelierBlock | null;
  saveStatus: WorkspaceSaveStatus;
  conflict: WorkspaceConflict | null;
  guestDraft: CourseProjectWorkspace | null;
  activeFile: CourseProjectWorkspace['files'][number];
  htmlFiles: CourseProjectWorkspace['files'];
  selectFile: (path: string) => void;
  setPreviewEntryPath: (path: string) => void;
  toggleTailwind: () => void;
  updateActiveFileContent: (content: string) => { ok: boolean; error?: string };
  updateFileContentByPath: (path: string, content: string) => { ok: boolean; error?: string };
  createFile: (
    rawPath: string,
    initialContent?: string
  ) => { ok: boolean; error?: string; createdPath?: string };
  renameFile: (oldPath: string, newRawPath: string) => { ok: boolean; error?: string };
  deleteFile: (targetPath: string) => { ok: boolean; error?: string };
  applySnippetCheckpoint: (
    snippet: LessonCodeSnippet,
    overrideTargetPath?: string
  ) => void;
  applySectionCheckpoint: () => void;
  restorePreviousSnapshot: () => boolean;
  flushSave: () => Promise<boolean>;
  resolveConflict: (choice: 'keep_local' | 'use_server') => Promise<void>;
  importGuestDraft: () => Promise<void>;
  dismissGuestDraft: () => Promise<void>;
}

export function useCourseWorkspace(params: {
  course: Course;
  currentLesson: Lesson | undefined;
}): UseCourseWorkspaceResult {
  const { course, currentLesson } = params;
  const { state, updateState } = useAppState();
  const userId = state?.user?.id;

  const defaultTailwind = useMemo(
    () => detectTailwindDefault(course.technology, currentLesson?.codeLanguage),
    [course.technology, currentLesson?.codeLanguage]
  );

  const convexWorkspaceDoc = useQuery(
    api.courseWorkspaces.getMyWorkspaceByCourse,
    userId ? { courseSlug: course.slug } : 'skip'
  );

  const serverWorkspace = useMemo<CourseProjectWorkspace | null>(() => {
    if (convexWorkspaceDoc) {
      return {
        courseId: convexWorkspaceDoc.courseId,
        courseSlug: convexWorkspaceDoc.courseSlug,
        projectFolder: convexWorkspaceDoc.projectFolder,
        files: convexWorkspaceDoc.files,
        activeFilePath: convexWorkspaceDoc.activeFilePath,
        previewEntryPath: convexWorkspaceDoc.previewEntryPath,
        useTailwind: convexWorkspaceDoc.useTailwind,
        lastLessonId: convexWorkspaceDoc.lastLessonId,
        previousSnapshot: convexWorkspaceDoc.previousSnapshot ?? null,
        version: convexWorkspaceDoc.version ?? 0,
        updatedAt: new Date(convexWorkspaceDoc.updatedAt).toISOString(),
      };
    }
    return (
      (state?.courseWorkspaces ?? []).find((w) => w.courseSlug === course.slug) ??
      null
    );
  }, [convexWorkspaceDoc, state?.courseWorkspaces, course.slug]);

  const [editsByCourse, setEditsByCourse] = useState<
    Record<string, CourseProjectWorkspace>
  >({});
  const [hydratedLocalDraft, setHydratedLocalDraft] =
    useState<CourseProjectWorkspace | null>(null);
  const [guestDraft, setGuestDraft] = useState<CourseProjectWorkspace | null>(null);
  const [conflict, setConflict] = useState<WorkspaceConflict | null>(null);
  const [saveStatus, setSaveStatus] = useState<WorkspaceSaveStatus>('saved');

  // Track the last server version known to this client (for OCC conflict detection)
  const knownVersionRef = useRef<number>(serverWorkspace?.version ?? 0);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingSyncRef = useRef(false);
  const inFlightSaveRef = useRef(false);
  const channelRef = useRef<BroadcastChannel | null>(null);

  useEffect(() => {
    const serverVer = serverWorkspace?.version ?? 0;
    if (serverVer > knownVersionRef.current) {
      knownVersionRef.current = serverVer;
    }
  }, [serverWorkspace?.version]);

  // ── Hydrate current candidate workspace (edits > server > local IDB draft) ──
  const baseHydration = useMemo(() => {
    const localEdit = editsByCourse[course.slug] ?? null;
    let bestCandidate: CourseProjectWorkspace | null = null;

    if (localEdit) {
      bestCandidate = localEdit;
    } else if (serverWorkspace && hydratedLocalDraft) {
      // Only prefer local draft if it was newer than server AND belongs to this user
      const serverVer = serverWorkspace.version ?? 0;
      const draftVer = hydratedLocalDraft.version ?? 0;
      bestCandidate =
        draftVer > serverVer ||
        (draftVer === serverVer &&
          (hydratedLocalDraft.updatedAt || '') > (serverWorkspace.updatedAt || ''))
          ? hydratedLocalDraft
          : serverWorkspace;
    } else {
      bestCandidate = serverWorkspace ?? hydratedLocalDraft ?? null;
    }

    return hydrateCourseWorkspaceForLesson({
      existingWorkspace: bestCandidate,
      course,
      currentLesson,
      defaultTailwind,
    });
  }, [
    course,
    currentLesson,
    defaultTailwind,
    editsByCourse,
    serverWorkspace,
    hydratedLocalDraft,
  ]);

  const workspace = baseHydration.workspace;
  const workspaceRef = useRef<CourseProjectWorkspace>(workspace);
  useEffect(() => {
    workspaceRef.current = workspace;
  }, [workspace]);

  const syncGlobalState = useCallback(
    (next: CourseProjectWorkspace) => {
      updateState((prev) => {
        if (!prev) return prev;
        const list = prev.courseWorkspaces ?? [];
        const idx = list.findIndex((w) => w.courseSlug === next.courseSlug);
        const updatedList =
          idx >= 0
            ? list.map((w, i) => (i === idx ? next : w))
            : [...list, next];
        return { ...prev, courseWorkspaces: updatedList };
      });
    },
    [updateState]
  );

  // ── Persist to Convex (primary) or /api/lab (fallback when Convex absent) ──
  const persistToServer = useCallback(
    async (
      payload: CourseProjectWorkspace,
      options?: { forceOverwrite?: boolean }
    ): Promise<boolean> => {
      if (!userId) {
        setSaveStatus('local');
        return false;
      }

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setSaveStatus('offline');
        return false;
      }

      if (inFlightSaveRef.current) {
        return false;
      }

      inFlightSaveRef.current = true;
      setSaveStatus('saving');

      try {
        const convexSaver = getConvexWorkspaceSaver();

        if (convexSaver) {
          const result = await convexSaver({
            workspace: payload,
            expectedVersion: options?.forceOverwrite
              ? undefined
              : knownVersionRef.current,
            forceOverwrite: options?.forceOverwrite,
          });

          if (result.conflict && result.serverWorkspace) {
            setConflict({
              serverWorkspace: result.serverWorkspace,
              serverVersion: result.version,
            });
            setSaveStatus('conflict');
            return false;
          }

          knownVersionRef.current = result.version;
          const serverUpdatedAtIso = new Date(result.updatedAt).toISOString();
          const syncedWs: CourseProjectWorkspace = {
            ...payload,
            version: result.version,
            updatedAt: serverUpdatedAtIso,
          };

          pendingSyncRef.current = false;
          setConflict(null);
          await markWorkspaceDraftSynced({
            userId,
            courseSlug: payload.courseSlug,
            workspace: syncedWs,
            version: result.version,
            serverUpdatedAtIso,
          });
          syncGlobalState(syncedWs);
          setSaveStatus('saved');
          return true;
        }

        // Fallback API route (demo / non-Convex mode)
        const res = await fetch('/api/lab', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'save_course_workspace',
            workspace: payload,
          }),
        });

        if (res.ok) {
          const data = (await res.json().catch(() => null)) as {
            workspace?: CourseProjectWorkspace;
          } | null;
          const updatedAtIso = data?.workspace?.updatedAt ?? payload.updatedAt;
          const nextVer = data?.workspace?.version ?? knownVersionRef.current;
          knownVersionRef.current = nextVer;
          pendingSyncRef.current = false;
          await markWorkspaceDraftSynced({
            userId,
            courseSlug: payload.courseSlug,
            workspace: payload,
            version: nextVer,
            serverUpdatedAtIso: updatedAtIso,
          });
          syncGlobalState({ ...payload, version: nextVer, updatedAt: updatedAtIso });
          setSaveStatus('saved');
          return true;
        }

        setSaveStatus(
          typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'local'
        );
        return false;
      } catch {
        setSaveStatus(
          typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'local'
        );
        return false;
      } finally {
        inFlightSaveRef.current = false;
      }
    },
    [userId, syncGlobalState]
  );

  // ── Load IndexedDB draft on mount / user or course change ──────────────────
  useEffect(() => {
    let cancelled = false;

    void (async () => {
      const draft = await readWorkspaceDraft(userId, course.slug);
      if (cancelled) return;

      if (draft) {
        if (draft.baseVersion > knownVersionRef.current) {
          knownVersionRef.current = draft.baseVersion;
        }
        setHydratedLocalDraft({
          ...draft.workspace,
          version: draft.baseVersion || draft.workspace.version || 0,
        });

        if (draft.pendingSync && userId) {
          pendingSyncRef.current = true;
          // Auto-flush unsynced local draft if we're online and server didn't move ahead
          const serverVer = serverWorkspace?.version ?? 0;
          if (
            typeof navigator !== 'undefined' &&
            navigator.onLine &&
            serverVer <= draft.baseVersion
          ) {
            void persistToServer(draft.workspace);
          } else if (serverVer > draft.baseVersion && serverWorkspace) {
            setConflict({
              serverWorkspace,
              serverVersion: serverVer,
            });
            setSaveStatus('conflict');
          } else {
            setSaveStatus('offline');
          }
        }
      }

      // Check for an explicit guest draft without ever silently overwriting the user's code
      if (userId) {
        const pendingGuest = await readPendingGuestDraft(course.slug);
        if (!cancelled && pendingGuest) {
          setGuestDraft(pendingGuest);
        }
      } else {
        setGuestDraft(null);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [userId, course.slug, serverWorkspace, persistToServer]);

  // ── Automatic resync when browser comes back online ────────────────────────
  useEffect(() => {
    const onOnline = () => {
      if (pendingSyncRef.current && userId) {
        void persistToServer(workspaceRef.current);
      }
    };
    const onOffline = () => {
      if (pendingSyncRef.current) {
        setSaveStatus('offline');
      }
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [userId, persistToServer]);

  // ── Non-blocking cross-tab sync via BroadcastChannel ───────────────────────
  useEffect(() => {
    if (typeof window === 'undefined' || !('BroadcastChannel' in window)) {
      return;
    }

    const channel = new BroadcastChannel(getBroadcastChannelName(userId, course.slug));
    channelRef.current = channel;

    channel.onmessage = (ev: MessageEvent<CourseProjectWorkspace>) => {
      const incoming = ev.data;
      if (
        !incoming ||
        incoming.courseSlug !== course.slug ||
        !Array.isArray(incoming.files)
      ) {
        return;
      }
      if ((incoming.updatedAt || '') > (workspaceRef.current.updatedAt || '')) {
        workspaceRef.current = incoming;
        setEditsByCourse((prev) => ({ ...prev, [incoming.courseSlug]: incoming }));
      }
    };

    return () => {
      channel.close();
      channelRef.current = null;
    };
  }, [userId, course.slug]);

  // ── Flush pending draft to IndexedDB on unmount / page hide, and sync once on tab hide ──
  useEffect(() => {
    const flushLocal = () => {
      if (pendingSyncRef.current) {
        void writeWorkspaceDraft({
          userId,
          courseSlug: course.slug,
          workspace: workspaceRef.current,
          baseVersion: knownVersionRef.current,
          pendingSync: true,
        });
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden' && pendingSyncRef.current) {
        flushLocal();
        if (userId) {
          void persistToServer(workspaceRef.current);
        }
      }
    };

    window.addEventListener('pagehide', flushLocal);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('pagehide', flushLocal);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      flushLocal();
      if (pendingSyncRef.current && userId) {
        void persistToServer(workspaceRef.current);
      }
    };
  }, [userId, course.slug, persistToServer]);

  const commitWorkspaceChange = useCallback(
    (next: CourseProjectWorkspace, immediate = false) => {
      const versionedNext: CourseProjectWorkspace = {
        ...next,
        version: knownVersionRef.current,
      };
      workspaceRef.current = versionedNext;
      setEditsByCourse((prev) => ({ ...prev, [next.courseSlug]: versionedNext }));
      pendingSyncRef.current = true;

      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }

      const broadcast = () => {
        try {
          channelRef.current?.postMessage(versionedNext);
        } catch {
          // Ignore BroadcastChannel errors
        }
      };

      const nextStatus: WorkspaceSaveStatus =
        typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'local';

      // Local-first: all keystrokes & structural edits persist to IndexedDB only.
      // Convex sync happens on explicit save (Ctrl+S / Save button), exercise validation,
      // tab hide (visibilitychange), or reconnect — avoiding per-keystroke DB writes.
      if (immediate) {
        setSaveStatus(nextStatus);
        void writeWorkspaceDraft({
          userId,
          courseSlug: next.courseSlug,
          workspace: versionedNext,
          baseVersion: knownVersionRef.current,
          pendingSync: true,
        });
        broadcast();
        syncGlobalState(versionedNext);
      } else {
        setSaveStatus(nextStatus);
        debounceTimerRef.current = setTimeout(() => {
          debounceTimerRef.current = null;
          const latest = workspaceRef.current;
          void writeWorkspaceDraft({
            userId,
            courseSlug: latest.courseSlug,
            workspace: latest,
            baseVersion: knownVersionRef.current,
            pendingSync: true,
          });
          broadcast();
          syncGlobalState(latest);
        }, 400);
      }
    },
    [userId, syncGlobalState]
  );

  const flushSave = useCallback(async (): Promise<boolean> => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    const latest = workspaceRef.current;
    await writeWorkspaceDraft({
      userId,
      courseSlug: latest.courseSlug,
      workspace: latest,
      baseVersion: knownVersionRef.current,
      pendingSync: true,
    });
    return await persistToServer(latest);
  }, [userId, persistToServer]);

  const resolveConflict = useCallback(
    async (choice: 'keep_local' | 'use_server') => {
      if (!conflict) return;

      if (choice === 'use_server') {
        const serverWs = conflict.serverWorkspace;
        knownVersionRef.current = conflict.serverVersion;
        pendingSyncRef.current = false;
        workspaceRef.current = serverWs;
        setEditsByCourse((prev) => ({ ...prev, [course.slug]: serverWs }));
        setHydratedLocalDraft(serverWs);
        setConflict(null);
        setSaveStatus('saved');
        await markWorkspaceDraftSynced({
          userId,
          courseSlug: course.slug,
          workspace: serverWs,
          version: conflict.serverVersion,
          serverUpdatedAtIso: serverWs.updatedAt,
        });
        syncGlobalState(serverWs);
        return;
      }

      // keep_local → explicitly overwrite server with local workspace
      knownVersionRef.current = conflict.serverVersion;
      setConflict(null);
      await persistToServer(workspaceRef.current, { forceOverwrite: true });
    },
    [conflict, course.slug, userId, syncGlobalState, persistToServer]
  );

  const importGuestDraft = useCallback(async () => {
    if (!guestDraft) return;
    const imported: CourseProjectWorkspace = {
      ...guestDraft,
      courseId: course.id,
      courseSlug: course.slug,
      version: knownVersionRef.current,
      updatedAt: new Date().toISOString(),
    };
    setGuestDraft(null);
    await deleteWorkspaceDraft(undefined, course.slug);
    commitWorkspaceChange(imported, true);
  }, [guestDraft, course.id, course.slug, commitWorkspaceChange]);

  const dismissGuestDraft = useCallback(async () => {
    setGuestDraft(null);
    await deleteWorkspaceDraft(undefined, course.slug);
  }, [course.slug]);

  const selectFile = useCallback(
    (path: string) => {
      const cur = workspaceRef.current;
      const file = cur.files.find((f) => f.path === path);
      if (!file || cur.activeFilePath === path) return;
      commitWorkspaceChange({
        ...cur,
        activeFilePath: path,
        previewEntryPath:
          file.language === 'html' ? path : cur.previewEntryPath,
        updatedAt: new Date().toISOString(),
      });
    },
    [commitWorkspaceChange]
  );

  const setPreviewEntryPath = useCallback(
    (path: string) => {
      const cur = workspaceRef.current;
      if (!cur.files.some((f) => f.path === path && f.language === 'html')) {
        return;
      }
      commitWorkspaceChange({
        ...cur,
        previewEntryPath: path,
        updatedAt: new Date().toISOString(),
      });
    },
    [commitWorkspaceChange]
  );

  const toggleTailwind = useCallback(() => {
    const cur = workspaceRef.current;
    commitWorkspaceChange({
      ...cur,
      useTailwind: !cur.useTailwind,
      updatedAt: new Date().toISOString(),
    });
  }, [commitWorkspaceChange]);

  const updateFileContentByPath = useCallback(
    (path: string, content: string): { ok: boolean; error?: string } => {
      const res = updateWorkspaceFileContent(workspaceRef.current, path, content);
      if (!res.ok) return { ok: false, error: res.error };
      commitWorkspaceChange(res.workspace);
      return { ok: true };
    },
    [commitWorkspaceChange]
  );

  const updateActiveFileContent = useCallback(
    (content: string): { ok: boolean; error?: string } => {
      return updateFileContentByPath(workspaceRef.current.activeFilePath, content);
    },
    [updateFileContentByPath]
  );

  const createFile = useCallback(
    (
      rawPath: string,
      initialContent = ''
    ): { ok: boolean; error?: string; createdPath?: string } => {
      const res = addWorkspaceFile(workspaceRef.current, rawPath, initialContent);
      if (!res.ok) return { ok: false, error: res.error };
      commitWorkspaceChange(res.workspace, true);
      return { ok: true, createdPath: res.workspace.activeFilePath };
    },
    [commitWorkspaceChange]
  );

  const renameFile = useCallback(
    (oldPath: string, newRawPath: string): { ok: boolean; error?: string } => {
      const res = renameWorkspaceFile(workspaceRef.current, oldPath, newRawPath);
      if (!res.ok) return { ok: false, error: res.error };
      commitWorkspaceChange(res.workspace, true);
      return { ok: true };
    },
    [commitWorkspaceChange]
  );

  const deleteFile = useCallback(
    (targetPath: string): { ok: boolean; error?: string } => {
      const res = deleteWorkspaceFile(workspaceRef.current, targetPath);
      if (!res.ok) return { ok: false, error: res.error };
      commitWorkspaceChange(res.workspace, true);
      return { ok: true };
    },
    [commitWorkspaceChange]
  );

  const applySnippetCheckpoint = useCallback(
    (snippet: LessonCodeSnippet, overrideTargetPath?: string) => {
      const targetPath = overrideTargetPath ?? snippet.suggestedFilePath;
      const next = applySnippetAsCheckpoint({
        workspace: workspaceRef.current,
        targetPath,
        code: snippet.code,
        label: `Avant extrait « ${snippet.title} »`,
      });
      commitWorkspaceChange(next, true);
    },
    [commitWorkspaceChange]
  );

  const applySectionCheckpoint = useCallback(() => {
    if (!currentLesson) return;
    const next = applyCourseSectionCheckpoint({
      workspace: workspaceRef.current,
      course,
      currentLesson,
      useTailwind: workspaceRef.current.useTailwind,
    });
    commitWorkspaceChange(next, true);
  }, [course, currentLesson, commitWorkspaceChange]);

  const restorePreviousSnapshot = useCallback((): boolean => {
    if (!workspaceRef.current.previousSnapshot) return false;
    const next = restoreWorkspacePreviousSnapshot(workspaceRef.current);
    commitWorkspaceChange(next, true);
    return true;
  }, [commitWorkspaceChange]);

  const activeFile =
    workspace.files.find((f) => f.path === workspace.activeFilePath) ??
    workspace.files[0];

  const htmlFiles = useMemo(
    () => workspace.files.filter((f) => f.language === 'html'),
    [workspace.files]
  );

  return {
    workspace,
    sectionSnippets: baseHydration.sectionSnippets,
    atelier: baseHydration.atelier,
    saveStatus,
    conflict,
    guestDraft,
    activeFile,
    htmlFiles,
    selectFile,
    setPreviewEntryPath,
    toggleTailwind,
    updateActiveFileContent,
    updateFileContentByPath,
    createFile,
    renameFile,
    deleteFile,
    applySnippetCheckpoint,
    applySectionCheckpoint,
    restorePreviousSnapshot,
    flushSave,
    resolveConflict,
    importGuestDraft,
    dismissGuestDraft,
  };
}
