import { ConvexHttpClient } from 'convex/browser';
import { api } from '@/convex/_generated/api';
import type { Course } from '@/lib/core/types';
import { getConvexUrl, isConvexAuthConfigured } from '@/lib/convex/config';
import { getConvexAuthNextServer } from '@/lib/convex/server';
import { saveStore, type ServerStore } from './store';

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

/**
 * Hydrates `store.courses` and `store.renforcementCourses` from Convex `courseCatalog`.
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
    const convexServer = getConvexAuthNextServer();

    if (convexServer && (await convexServer.isAuthenticated().catch(() => false))) {
      entries = (await convexServer.fetchAuthQuery(
        api.courseCatalog.listForServer,
        {}
      )) as RemoteCourseCatalogEntry[];
    } else {
      const client = new ConvexHttpClient(convexUrl);
      entries = (await client.query(
        api.courseCatalog.listForServer,
        {}
      )) as RemoteCourseCatalogEntry[];
    }

    if (!Array.isArray(entries)) return false;

    const changed = mergeCourseCatalogEntries(store, entries);
    cache.lastSyncedAt = now;
    cache.lastAuthScope = authScope;

    if (changed) {
      saveStore(store);
    }
    return changed;
  } catch (err) {
    // Convex table may not be deployed yet — keep local store working smoothly.
    console.warn(
      '[course-catalog-sync] Impossible de lire courseCatalog depuis Convex:',
      err instanceof Error ? err.message : String(err)
    );
    return false;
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
