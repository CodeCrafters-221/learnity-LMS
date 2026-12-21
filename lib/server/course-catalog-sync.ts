import { ConvexHttpClient } from 'convex/browser';
import { api } from '@/convex/_generated/api';
import type {
  Course,
  FiliereItem,
  Flashcard,
  LiveSession,
  ProbableQuestion,
  Quiz,
  UeDirectoryItem,
} from '@/lib/core/types';
import { getConvexUrl, isConvexAuthConfigured } from '@/lib/convex/config';
import { getConvexAuthNextServer } from '@/lib/convex/server';
import { saveStore, type ServerStore } from './store';

export type CatalogEntityType =
  | 'quiz'
  | 'filiere'
  | 'ue'
  | 'probable_question'
  | 'flashcard'
  | 'live_session';

interface RemoteCatalogEntityEntry {
  entityType: CatalogEntityType;
  entityId: string;
  isDeleted: boolean;
  payloadJson: string;
  updatedAt: number;
}

interface RemoteCourseCatalogEntry {
  courseId: string;
  slug: string;
  kind: 'training' | 'reinforcement';
  status: Course['status'];
  isDeleted: boolean;
  payloadJson: string;
  updatedAt: number;
}

const HYDRATE_TTL_MS = 5_000;

interface SyncCache {
  lastSyncedAt: number;
  lastAuthScope: 'staff' | 'public' | null;
}

const globalForSync = globalThis as unknown as {
  __learnityCourseCatalogSyncCache?: SyncCache;
};

function getSyncCache(): SyncCache {
  if (!globalForSync.__learnityCourseCatalogSyncCache) {
    globalForSync.__learnityCourseCatalogSyncCache = {
      lastSyncedAt: 0,
      lastAuthScope: null,
    };
  }
  return globalForSync.__learnityCourseCatalogSyncCache;
}

export function invalidateCourseCatalogCache(): void {
  const cache = getSyncCache();
  cache.lastSyncedAt = 0;
  cache.lastAuthScope = null;
}

function mergeCourseCatalogEntries(
  store: ServerStore,
  entries: RemoteCourseCatalogEntry[]
): boolean {
  let changed = false;
  if (!Array.isArray(store.deletedCourseIds)) {
    store.deletedCourseIds = [];
  }
  const deletedSet = new Set(store.deletedCourseIds);

  for (const entry of entries) {
    if (entry.isDeleted) {
      if (!deletedSet.has(entry.courseId)) {
        store.deletedCourseIds.push(entry.courseId);
        deletedSet.add(entry.courseId);
        changed = true;
      }
      const tIdx = store.courses.findIndex((c) => c.id === entry.courseId);
      if (tIdx >= 0) {
        store.courses.splice(tIdx, 1);
        changed = true;
      }
      const rIdx = store.renforcementCourses.findIndex((c) => c.id === entry.courseId);
      if (rIdx >= 0) {
        store.renforcementCourses.splice(rIdx, 1);
        changed = true;
      }
      continue;
    }

    if (!entry.payloadJson) continue;

    let parsed: Course;
    try {
      parsed = JSON.parse(entry.payloadJson) as Course;
    } catch {
      continue;
    }
    if (!parsed || typeof parsed !== 'object' || !parsed.id) continue;

    // Resurrect if it was previously marked deleted locally
    const delIdx = store.deletedCourseIds.indexOf(parsed.id);
    if (delIdx >= 0) {
      store.deletedCourseIds.splice(delIdx, 1);
      deletedSet.delete(parsed.id);
      changed = true;
    }

    const isRenfo = (parsed.kind ?? entry.kind) === 'reinforcement';
    const targetList = isRenfo ? store.renforcementCourses : store.courses;
    const otherList = isRenfo ? store.courses : store.renforcementCourses;

    const otherIdx = otherList.findIndex((c) => c.id === parsed.id);
    if (otherIdx >= 0) {
      otherList.splice(otherIdx, 1);
      changed = true;
    }

    const idx = targetList.findIndex((c) => c.id === parsed.id);
    if (idx >= 0) {
      const existingJson = JSON.stringify(targetList[idx]);
      if (existingJson !== entry.payloadJson) {
        targetList[idx] = parsed;
        changed = true;
      }
    } else {
      targetList.unshift(parsed);
      changed = true;
    }
  }

  return changed;
}

function upsertArrayItem<T>(
  list: T[],
  keyFn: (item: T) => string,
  entityId: string,
  parsed: T,
  payloadJson: string
): boolean {
  const idx = list.findIndex((item) => keyFn(item) === entityId);
  if (idx >= 0) {
    if (JSON.stringify(list[idx]) !== payloadJson) {
      list[idx] = parsed;
      return true;
    }
    return false;
  }
  list.push(parsed);
  return true;
}

function removeArrayItem<T>(
  list: T[],
  keyFn: (item: T) => string,
  entityId: string
): boolean {
  const idx = list.findIndex((item) => keyFn(item) === entityId);
  if (idx >= 0) {
    list.splice(idx, 1);
    return true;
  }
  return false;
}

function mergeCatalogEntities(
  store: ServerStore,
  entries: RemoteCatalogEntityEntry[]
): boolean {
  let changed = false;
  if (!Array.isArray(store.deletedQuizIds)) {
    store.deletedQuizIds = [];
  }
  if (!Array.isArray(store.quizzes)) store.quizzes = [];
  if (!Array.isArray(store.filieres)) store.filieres = [];
  if (!Array.isArray(store.ueDirectory)) store.ueDirectory = [];
  if (!Array.isArray(store.probableQuestions)) store.probableQuestions = [];
  if (!Array.isArray(store.flashcards)) store.flashcards = [];
  if (!Array.isArray(store.liveSessions)) store.liveSessions = [];

  for (const entry of entries) {
    if (entry.isDeleted) {
      switch (entry.entityType) {
        case 'quiz':
          if (!store.deletedQuizIds.includes(entry.entityId)) {
            store.deletedQuizIds.push(entry.entityId);
            changed = true;
          }
          if (removeArrayItem(store.quizzes, (q) => q.id, entry.entityId)) changed = true;
          break;
        case 'filiere':
          if (removeArrayItem(store.filieres, (f) => f.id, entry.entityId)) changed = true;
          break;
        case 'ue':
          if (removeArrayItem(store.ueDirectory, (u) => u.code, entry.entityId)) changed = true;
          break;
        case 'probable_question':
          if (removeArrayItem(store.probableQuestions, (p) => p.id, entry.entityId)) changed = true;
          break;
        case 'flashcard':
          if (removeArrayItem(store.flashcards, (f) => f.id, entry.entityId)) changed = true;
          break;
        case 'live_session':
          if (removeArrayItem(store.liveSessions, (s) => s.id, entry.entityId)) changed = true;
          break;
      }
      continue;
    }

    if (!entry.payloadJson) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(entry.payloadJson);
    } catch {
      continue;
    }
    if (!parsed || typeof parsed !== 'object') continue;

    switch (entry.entityType) {
      case 'quiz': {
        const quiz = parsed as Quiz;
        if (!quiz.id) continue;
        const delIdx = store.deletedQuizIds.indexOf(quiz.id);
        if (delIdx >= 0) {
          store.deletedQuizIds.splice(delIdx, 1);
          changed = true;
        }
        if (upsertArrayItem(store.quizzes, (q) => q.id, quiz.id, quiz, entry.payloadJson)) {
          changed = true;
        }
        break;
      }
      case 'filiere': {
        const fil = parsed as FiliereItem;
        if (!fil.id) continue;
        if (upsertArrayItem(store.filieres, (f) => f.id, fil.id, fil, entry.payloadJson)) {
          changed = true;
        }
        break;
      }
      case 'ue': {
        const ue = parsed as UeDirectoryItem;
        if (!ue.code) continue;
        if (upsertArrayItem(store.ueDirectory, (u) => u.code, ue.code, ue, entry.payloadJson)) {
          changed = true;
        }
        break;
      }
      case 'probable_question': {
        const pq = parsed as ProbableQuestion;
        if (!pq.id) continue;
        if (upsertArrayItem(store.probableQuestions, (p) => p.id, pq.id, pq, entry.payloadJson)) {
          changed = true;
        }
        break;
      }
      case 'flashcard': {
        const fc = parsed as Flashcard;
        if (!fc.id) continue;
        if (upsertArrayItem(store.flashcards, (f) => f.id, fc.id, fc, entry.payloadJson)) {
          changed = true;
        }
        break;
      }
      case 'live_session': {
        const session = parsed as LiveSession;
        if (!session.id) continue;
        if (upsertArrayItem(store.liveSessions, (s) => s.id, session.id, session, entry.payloadJson)) {
          changed = true;
        }
        break;
      }
    }
  }

  return changed;
}

/**
 * Hydrates `store.courses`, `store.renforcementCourses`, and catalog entities
 * (quizzes, filieres, UEs, probableQuestions, flashcards, liveSessions) from Convex.
 * Falls back silently to the local store if Convex is unreachable or not yet deployed.
 */
export async function hydrateStoreCoursesFromConvex(
  store: ServerStore,
  options?: { force?: boolean; isStaff?: boolean }
): Promise<boolean> {
  if (!isConvexAuthConfigured()) return false;
  const convexUrl = getConvexUrl();
  if (!convexUrl) return false;

  const authScope: 'staff' | 'public' = options?.isStaff ? 'staff' : 'public';
  const cache = getSyncCache();
  const now = Date.now();
  if (
    !options?.force &&
    cache.lastAuthScope === authScope &&
    now - cache.lastSyncedAt < HYDRATE_TTL_MS
  ) {
    return false;
  }

  try {
    let entries: RemoteCourseCatalogEntry[] | null = null;
    let entities: RemoteCatalogEntityEntry[] | null = null;
    const convexServer = getConvexAuthNextServer();

    if (convexServer && (await convexServer.isAuthenticated().catch(() => false))) {
      const [coursesRes, entitiesRes] = await Promise.all([
        convexServer
          .fetchAuthQuery(api.courseCatalog.listForServer, {})
          .catch(() => null),
        convexServer
          .fetchAuthQuery(api.catalogEntities.listForServer, {})
          .catch(() => null),
      ]);
      entries = coursesRes as RemoteCourseCatalogEntry[] | null;
      entities = entitiesRes as RemoteCatalogEntityEntry[] | null;
    } else {
      const client = new ConvexHttpClient(convexUrl);
      const [coursesRes, entitiesRes] = await Promise.all([
        client.query(api.courseCatalog.listForServer, {}).catch(() => null),
        client.query(api.catalogEntities.listForServer, {}).catch(() => null),
      ]);
      entries = coursesRes as RemoteCourseCatalogEntry[] | null;
      entities = entitiesRes as RemoteCatalogEntityEntry[] | null;
    }

    let changed = false;
    if (Array.isArray(entries)) {
      if (mergeCourseCatalogEntries(store, entries)) changed = true;
    }
    if (Array.isArray(entities)) {
      if (mergeCatalogEntities(store, entities)) changed = true;
    }

    cache.lastSyncedAt = now;
    cache.lastAuthScope = authScope;

    if (changed) {
      saveStore(store);
    }
    return changed;
  } catch (err) {
    // Convex table may not be deployed yet — keep local store working smoothly.
    console.warn(
      '[course-catalog-sync] Impossible de lire le catalogue depuis Convex:',
      err instanceof Error ? err.message : String(err)
    );
    return false;
  }
}

export async function uploadPdfToConvexStorage(
  buffer: Buffer,
  contentType = 'application/pdf'
): Promise<{ ok: true; storageId: string; fileUrl: string } | { ok: false; error: string }> {
  if (!isConvexAuthConfigured()) {
    return { ok: false, error: 'Convex Auth non configuré.' };
  }
  const convexServer = getConvexAuthNextServer();
  if (!convexServer) {
    return { ok: false, error: 'Serveur Convex indisponible.' };
  }

  try {
    const uploadUrl = (await convexServer.fetchAuthMutation(
      api.lessons.generateMediaUploadUrl,
      {}
    )) as string;
    if (!uploadUrl) {
      return { ok: false, error: 'URL d’upload Convex invalide.' };
    }

    const uploadRes = await fetch(uploadUrl, {
      method: 'POST',
      headers: { 'Content-Type': contentType },
      body: new Uint8Array(buffer),
    });

    if (!uploadRes.ok) {
      return {
        ok: false,
        error: `Échec upload Convex (${uploadRes.status}).`,
      };
    }

    const uploaded = (await uploadRes.json()) as { storageId?: string };
    const storageId = uploaded?.storageId;
    if (!storageId) {
      return { ok: false, error: 'storageId manquant après upload Convex.' };
    }

    const fileUrl = (await convexServer.fetchAuthQuery(
      api.lessons.getMediaFileUrl,
      { storageId: storageId as never }
    )) as string | null;

    if (!fileUrl) {
      return { ok: false, error: 'URL publique Convex introuvable pour le PDF.' };
    }

    return { ok: true, storageId, fileUrl };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn('[course-catalog-sync] Échec uploadPdfToConvexStorage:', message);
    return { ok: false, error: message };
  }
}

export async function persistCourseToConvex(
  course: Course
): Promise<{ ok: boolean; error?: string }> {
  if (!isConvexAuthConfigured()) {
    return { ok: false, error: 'Convex Auth non configuré.' };
  }
  const convexServer = getConvexAuthNextServer();
  if (!convexServer) {
    return { ok: false, error: 'Serveur Convex indisponible.' };
  }

  try {
    const payloadJson = JSON.stringify(course);
    await convexServer.fetchAuthMutation(api.courseCatalog.upsert, {
      courseId: course.id,
      slug: course.slug,
      kind: course.kind ?? 'training',
      status: course.status,
      payloadJson,
    });
    invalidateCourseCatalogCache();
    return { ok: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn('[course-catalog-sync] Échec persistCourseToConvex:', message);
    return { ok: false, error: message };
  }
}

export async function deleteCourseFromConvex(params: {
  courseId: string;
  slug?: string;
  kind?: Course['kind'];
}): Promise<{ ok: boolean; error?: string }> {
  if (!isConvexAuthConfigured()) {
    return { ok: false, error: 'Convex Auth non configuré.' };
  }
  const convexServer = getConvexAuthNextServer();
  if (!convexServer) {
    return { ok: false, error: 'Serveur Convex indisponible.' };
  }

  try {
    await convexServer.fetchAuthMutation(api.courseCatalog.remove, {
      courseId: params.courseId,
      slug: params.slug,
      kind: params.kind,
    });
    invalidateCourseCatalogCache();
    return { ok: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn('[course-catalog-sync] Échec deleteCourseFromConvex:', message);
    return { ok: false, error: message };
  }
}

export async function persistCoursesBulkToConvex(
  courses: Course[]
): Promise<{ ok: boolean; count: number; error?: string }> {
  if (!isConvexAuthConfigured()) {
    return { ok: false, count: 0, error: 'Convex Auth non configuré.' };
  }
  const convexServer = getConvexAuthNextServer();
  if (!convexServer) {
    return { ok: false, count: 0, error: 'Serveur Convex indisponible.' };
  }

  try {
    const items = courses.map((course) => ({
      courseId: course.id,
      slug: course.slug,
      kind: (course.kind ?? 'training') as 'training' | 'reinforcement',
      status: course.status,
      payloadJson: JSON.stringify(course),
    }));

    const result = (await convexServer.fetchAuthMutation(
      api.courseCatalog.upsertMany,
      { items }
    )) as { count: number };

    invalidateCourseCatalogCache();
    return { ok: true, count: result?.count ?? items.length };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn('[course-catalog-sync] Échec persistCoursesBulkToConvex:', message);
    return { ok: false, count: 0, error: message };
  }
}

export async function persistCatalogEntityToConvex(
  entityType: CatalogEntityType,
  entityId: string,
  payload: unknown
): Promise<{ ok: boolean; error?: string }> {
  if (!isConvexAuthConfigured()) {
    return { ok: false, error: 'Convex Auth non configuré.' };
  }
  const convexServer = getConvexAuthNextServer();
  if (!convexServer) {
    return { ok: false, error: 'Serveur Convex indisponible.' };
  }

  try {
    await convexServer.fetchAuthMutation(api.catalogEntities.upsert, {
      entityType,
      entityId,
      payloadJson: JSON.stringify(payload),
    });
    invalidateCourseCatalogCache();
    return { ok: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn(
      `[course-catalog-sync] Échec persistCatalogEntityToConvex(${entityType}:${entityId}):`,
      message
    );
    return { ok: false, error: message };
  }
}

export async function deleteCatalogEntityFromConvex(
  entityType: CatalogEntityType,
  entityId: string
): Promise<{ ok: boolean; error?: string }> {
  if (!isConvexAuthConfigured()) {
    return { ok: false, error: 'Convex Auth non configuré.' };
  }
  const convexServer = getConvexAuthNextServer();
  if (!convexServer) {
    return { ok: false, error: 'Serveur Convex indisponible.' };
  }

  try {
    await convexServer.fetchAuthMutation(api.catalogEntities.remove, {
      entityType,
      entityId,
    });
    invalidateCourseCatalogCache();
    return { ok: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn(
      `[course-catalog-sync] Échec deleteCatalogEntityFromConvex(${entityType}:${entityId}):`,
      message
    );
    return { ok: false, error: message };
  }
}

export async function persistCatalogEntitiesBulkToConvex(
  store: ServerStore
): Promise<{ ok: boolean; count: number; error?: string }> {
  if (!isConvexAuthConfigured()) {
    return { ok: false, count: 0, error: 'Convex Auth non configuré.' };
  }
  const convexServer = getConvexAuthNextServer();
  if (!convexServer) {
    return { ok: false, count: 0, error: 'Serveur Convex indisponible.' };
  }

  try {
    const items: Array<{
      entityType: CatalogEntityType;
      entityId: string;
      payloadJson: string;
    }> = [];

    for (const quiz of store.quizzes ?? []) {
      items.push({ entityType: 'quiz', entityId: quiz.id, payloadJson: JSON.stringify(quiz) });
    }
    for (const fil of store.filieres ?? []) {
      items.push({ entityType: 'filiere', entityId: fil.id, payloadJson: JSON.stringify(fil) });
    }
    for (const ue of store.ueDirectory ?? []) {
      items.push({ entityType: 'ue', entityId: ue.code, payloadJson: JSON.stringify(ue) });
    }
    for (const pq of store.probableQuestions ?? []) {
      items.push({ entityType: 'probable_question', entityId: pq.id, payloadJson: JSON.stringify(pq) });
    }
    for (const fc of store.flashcards ?? []) {
      items.push({ entityType: 'flashcard', entityId: fc.id, payloadJson: JSON.stringify(fc) });
    }
    for (const session of store.liveSessions ?? []) {
      items.push({ entityType: 'live_session', entityId: session.id, payloadJson: JSON.stringify(session) });
    }

    if (items.length === 0) {
      return { ok: true, count: 0 };
    }

    const result = (await convexServer.fetchAuthMutation(
      api.catalogEntities.upsertMany,
      { items }
    )) as { count: number };

    invalidateCourseCatalogCache();
    return { ok: true, count: result?.count ?? items.length };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn('[course-catalog-sync] Échec persistCatalogEntitiesBulkToConvex:', message);
    return { ok: false, count: 0, error: message };
  }
}
