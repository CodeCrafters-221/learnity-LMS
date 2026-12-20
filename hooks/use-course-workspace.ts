'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAppState } from '@/components/providers/AppProvider';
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

export type WorkspaceSaveStatus = 'saved' | 'dirty' | 'saving' | 'local';

function detectTailwindDefault(technology?: string, codeLanguage?: string): boolean {
  const combined = `${technology ?? ''} ${codeLanguage ?? ''}`.toLowerCase();
  return combined.includes('tailwind');
}

function getLocalStorageKey(userId: string | undefined, courseSlug: string): string {
  return `learnity:course-ws:v1:${userId || 'guest'}:${courseSlug}`;
}

function readWorkspaceFromLocalStorage(key: string): CourseProjectWorkspace | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CourseProjectWorkspace;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      !Array.isArray(parsed.files) ||
      parsed.files.length === 0
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function writeWorkspaceToLocalStorage(
  key: string,
  workspace: CourseProjectWorkspace
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(workspace));
  } catch {
    // Ignore storage quota errors
  }
}

function pickNewestWorkspace(
  a: CourseProjectWorkspace | null | undefined,
  b: CourseProjectWorkspace | null | undefined
): CourseProjectWorkspace | null {
  if (a && b) {
    return (a.updatedAt || '') >= (b.updatedAt || '') ? a : b;
  }
  return a ?? b ?? null;
}

export interface UseCourseWorkspaceResult {
  workspace: CourseProjectWorkspace;
  sectionSnippets: LessonCodeSnippet[];
  atelier: LiveCodingAtelierBlock | null;
  saveStatus: WorkspaceSaveStatus;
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

  const storageKey = useMemo(
    () => getLocalStorageKey(userId, course.slug),
    [userId, course.slug]
  );

  const serverWorkspace = useMemo(
    () =>
      (state?.courseWorkspaces ?? []).find((w) => w.courseSlug === course.slug) ??
      null,
    [state?.courseWorkspaces, course.slug]
  );

  const [editsByCourse, setEditsByCourse] = useState<
    Record<string, CourseProjectWorkspace>
  >({});
  const [saveStatus, setSaveStatus] = useState<WorkspaceSaveStatus>('saved');

  const initialLocalWorkspace = useMemo(() => {
    const localUserWs = readWorkspaceFromLocalStorage(storageKey);
    const localGuestWs = userId
      ? readWorkspaceFromLocalStorage(getLocalStorageKey(undefined, course.slug))
      : null;
    return pickNewestWorkspace(localUserWs, localGuestWs);
  }, [storageKey, userId, course.slug]);

  const baseHydration = useMemo(() => {
    const bestCandidate = pickNewestWorkspace(
      editsByCourse[course.slug],
      pickNewestWorkspace(serverWorkspace, initialLocalWorkspace)
    );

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
    initialLocalWorkspace,
  ]);

  const workspace = baseHydration.workspace;

  const workspaceRef = useRef<CourseProjectWorkspace>(workspace);
  useEffect(() => {
    workspaceRef.current = workspace;
  }, [workspace]);

  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingSyncRef = useRef(false);

  const postWorkspaceToApi = useCallback(
    async (payload: CourseProjectWorkspace): Promise<boolean> => {
      try {
        const res = await fetch('/api/lab', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'save_course_workspace',
            workspace: payload,
          }),
        });
        return res.ok;
      } catch {
        return false;
      }
    },
    []
  );

  const persistToServer = useCallback(
    async (payload: CourseProjectWorkspace): Promise<boolean> => {
      setSaveStatus('saving');
      const ok = await postWorkspaceToApi(payload);
      if (ok) {
        pendingSyncRef.current = false;
        setSaveStatus('saved');
      } else {
        setSaveStatus('local');
      }
      return ok;
    },
    [postWorkspaceToApi]
  );

  // Background catch-up if localStorage cache is newer than server state
  useEffect(() => {
    if (
      !pendingSyncRef.current &&
      serverWorkspace &&
      workspace.updatedAt > serverWorkspace.updatedAt
    ) {
      let cancelled = false;
      void postWorkspaceToApi(workspace).then((ok) => {
        if (!cancelled) {
          setSaveStatus(ok ? 'saved' : 'local');
        }
      });
      return () => {
        cancelled = true;
      };
    }
  }, [workspace, serverWorkspace, postWorkspaceToApi]);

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

  const commitWorkspaceChange = useCallback(
    (next: CourseProjectWorkspace, immediate = false) => {
      workspaceRef.current = next;
      setEditsByCourse((prev) => ({ ...prev, [next.courseSlug]: next }));

      pendingSyncRef.current = true;
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }

      if (immediate) {
        writeWorkspaceToLocalStorage(storageKey, next);
        syncGlobalState(next);
        void persistToServer(next);
      } else {
        setSaveStatus('dirty');
        debounceTimerRef.current = setTimeout(() => {
          debounceTimerRef.current = null;
          const latest = workspaceRef.current;
          writeWorkspaceToLocalStorage(storageKey, latest);
          syncGlobalState(latest);
          void persistToServer(latest);
        }, 750);
      }
    },
    [storageKey, syncGlobalState, persistToServer]
  );

  // Cross-tab synchronization via browser storage event
  useEffect(() => {
    const onStorage = (ev: StorageEvent) => {
      if (ev.key !== storageKey || !ev.newValue) return;
      try {
        const incoming = JSON.parse(ev.newValue) as CourseProjectWorkspace;
        if (
          incoming &&
          Array.isArray(incoming.files) &&
          incoming.updatedAt > workspaceRef.current.updatedAt
        ) {
          workspaceRef.current = incoming;
          setEditsByCourse((prev) => ({ ...prev, [incoming.courseSlug]: incoming }));
        }
      } catch {
        // Ignore malformed storage payload
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [storageKey]);

  // Flush pending debounced save on unmount without synchronous setState
  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      if (pendingSyncRef.current) {
        writeWorkspaceToLocalStorage(storageKey, workspaceRef.current);
        void postWorkspaceToApi(workspaceRef.current);
      }
    };
  }, [storageKey, postWorkspaceToApi]);

  const flushSave = useCallback(async (): Promise<boolean> => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    writeWorkspaceToLocalStorage(storageKey, workspaceRef.current);
    return await persistToServer(workspaceRef.current);
  }, [storageKey, persistToServer]);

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
  };
}
