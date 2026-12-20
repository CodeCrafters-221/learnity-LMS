import type { CourseProjectWorkspace } from '@/lib/core/lab-types';

const DB_NAME = 'learnity-workspace-db';
const DB_VERSION = 1;
const STORE_NAME = 'drafts';

export interface StoredWorkspaceDraft {
  key: string;
  userId: string;
  courseSlug: string;
  workspace: CourseProjectWorkspace;
  baseVersion: number;
  pendingSync: boolean;
  savedAt: number;
}

export function getDraftKey(
  userId: string | undefined,
  courseSlug: string
): string {
  return `${userId || 'guest'}:${courseSlug}`;
}

export function getLegacyLocalStorageKey(
  userId: string | undefined,
  courseSlug: string
): string {
  return `learnity:course-ws:v1:${userId || 'guest'}:${courseSlug}`;
}

function isValidWorkspace(value: unknown): value is CourseProjectWorkspace {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<CourseProjectWorkspace>;
  return Array.isArray(candidate.files) && candidate.files.length > 0;
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openWorkspaceDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'key' });
          store.createIndex('by_user', 'userId', { unique: false });
        }
      };

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => {
        dbPromise = null;
        resolve(null);
      };
      request.onblocked = () => resolve(null);
    } catch {
      dbPromise = null;
      resolve(null);
    }
  });

  return dbPromise;
}

export function readLegacyLocalStorageWorkspace(
  userId: string | undefined,
  courseSlug: string
): CourseProjectWorkspace | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(
      getLegacyLocalStorageKey(userId, courseSlug)
    );
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isValidWorkspace(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function clearLegacyLocalStorageWorkspace(
  userId: string | undefined,
  courseSlug: string
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(getLegacyLocalStorageKey(userId, courseSlug));
  } catch {
    // Ignore storage removal errors
  }
}

export async function readWorkspaceDraft(
  userId: string | undefined,
  courseSlug: string
): Promise<StoredWorkspaceDraft | null> {
  const key = getDraftKey(userId, courseSlug);
  const db = await openWorkspaceDb();

  if (db) {
    const fromDb = await new Promise<StoredWorkspaceDraft | null>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(key);
        req.onsuccess = () => {
          const result = req.result as StoredWorkspaceDraft | undefined;
          resolve(result && isValidWorkspace(result.workspace) ? result : null);
        };
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    if (fromDb) return fromDb;
  }

  // One-time migration from legacy localStorage for THIS userId only
  const legacy = readLegacyLocalStorageWorkspace(userId, courseSlug);
  if (!legacy) return null;

  const migrated: StoredWorkspaceDraft = {
    key,
    userId: userId || 'guest',
    courseSlug,
    workspace: legacy,
    baseVersion: 0,
    pendingSync: Boolean(userId),
    savedAt: Date.now(),
  };

  if (db) {
    await writeWorkspaceDraft({
      userId: migrated.userId,
      courseSlug: migrated.courseSlug,
      workspace: migrated.workspace,
      baseVersion: migrated.baseVersion,
      pendingSync: migrated.pendingSync,
    });
    clearLegacyLocalStorageWorkspace(userId, courseSlug);
  }

  return migrated;
}

export async function writeWorkspaceDraft(params: {
  userId: string | undefined;
  courseSlug: string;
  workspace: CourseProjectWorkspace;
  baseVersion: number;
  pendingSync: boolean;
}): Promise<boolean> {
  const normalizedUserId = params.userId || 'guest';
  const record: StoredWorkspaceDraft = {
    key: getDraftKey(normalizedUserId, params.courseSlug),
    userId: normalizedUserId,
    courseSlug: params.courseSlug,
    workspace: params.workspace,
    baseVersion: params.baseVersion,
    pendingSync: params.pendingSync,
    savedAt: Date.now(),
  };

  const db = await openWorkspaceDb();
  if (!db) {
    // Graceful fallback if IndexedDB is unavailable (e.g. restricted private mode)
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(
          getLegacyLocalStorageKey(params.userId, params.courseSlug),
          JSON.stringify(params.workspace)
        );
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }

  return await new Promise<boolean>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function markWorkspaceDraftSynced(params: {
  userId: string | undefined;
  courseSlug: string;
  workspace: CourseProjectWorkspace;
  version: number;
  serverUpdatedAtIso: string;
}): Promise<void> {
  const syncedWorkspace: CourseProjectWorkspace = {
    ...params.workspace,
    updatedAt: params.serverUpdatedAtIso,
  };
  await writeWorkspaceDraft({
    userId: params.userId,
    courseSlug: params.courseSlug,
    workspace: syncedWorkspace,
    baseVersion: params.version,
    pendingSync: false,
  });
  clearLegacyLocalStorageWorkspace(params.userId, params.courseSlug);
}

export async function deleteWorkspaceDraft(
  userId: string | undefined,
  courseSlug: string
): Promise<void> {
  clearLegacyLocalStorageWorkspace(userId, courseSlug);
  const db = await openWorkspaceDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(getDraftKey(userId, courseSlug));
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function readPendingGuestDraft(
  courseSlug: string
): Promise<CourseProjectWorkspace | null> {
  const draft = await readWorkspaceDraft(undefined, courseSlug);
  return draft?.workspace ?? null;
}

export async function clearAllWorkspaceDraftsForUser(
  userId: string
): Promise<void> {
  if (!userId) return;

  // 1. Remove any legacy localStorage drafts for this user
  if (typeof window !== 'undefined') {
    try {
      const prefix = `learnity:course-ws:v1:${userId}:`;
      const keysToRemove: string[] = [];
      for (let i = 0; i < window.localStorage.length; i++) {
        const key = window.localStorage.key(i);
        if (key && key.startsWith(prefix)) {
          keysToRemove.push(key);
        }
      }
      for (const key of keysToRemove) {
        window.localStorage.removeItem(key);
      }
    } catch {
      // Ignore storage errors
    }
  }

  // 2. Remove all IndexedDB drafts indexed by userId
  const db = await openWorkspaceDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const index = store.index('by_user');
      const req = index.openCursor(IDBKeyRange.only(userId));
      req.onsuccess = () => {
        const cursor = req.result;
        if (cursor) {
          cursor.delete();
          cursor.continue();
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}
