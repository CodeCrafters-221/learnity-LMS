import { ConvexHttpClient } from 'convex/browser';
import { api } from '@/convex/_generated/api';
import type { AiQuizDraft } from '@/lib/core/ai-types';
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
  | 'live_session'
  | 'ai_quiz_draft';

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

// 60s: the previous 5s TTL made almost every /api/state call re-hydrate from
// Convex (visible as ~450ms+ latency on every page/action). Catalog writes go
// through invalidateCourseCatalogCache() where freshness matters.
const HYDRATE_TTL_MS = 60_000;

type AuthScope = 'staff' | 'unchk' | 'public';

interface SyncCache {
  lastSyncedAt: Record<AuthScope, number>;
  inFlight: Record<AuthScope, Promise<boolean> | null>;
}

const globalForSync = globalThis as unknown as {
  __learnityCourseCatalogSyncCache?: SyncCache;
};

function getSyncCache(): SyncCache {
  if (!globalForSync.__learnityCourseCatalogSyncCache) {
    globalForSync.__learnityCourseCatalogSyncCache = {
      lastSyncedAt: { staff: 0, unchk: 0, public: 0 },
      inFlight: { staff: null, unchk: null, public: null },
    };
  }
  const cache = globalForSync.__learnityCourseCatalogSyncCache;
  if (cache.lastSyncedAt.unchk === undefined) cache.lastSyncedAt.unchk = 0;
  if (cache.inFlight.unchk === undefined) cache.inFlight.unchk = null;
  return cache;
}

export function invalidateCourseCatalogCache(): void {
  const cache = getSyncCache();
  cache.lastSyncedAt.staff = 0;
  cache.lastSyncedAt.unchk = 0;
  cache.lastSyncedAt.public = 0;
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
  entries: RemoteCatalogEntityEntry[],
  includeRenfo = true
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
  if (!Array.isArray(store.aiQuizDrafts)) store.aiQuizDrafts = [];

  for (const entry of entries) {
    if (
      !includeRenfo &&
      (entry.entityType === 'filiere' ||
        entry.entityType === 'ue' ||
        entry.entityType === 'probable_question' ||
        entry.entityType === 'flashcard' ||
        entry.entityType === 'live_session')
    ) {
      continue;
    }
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
        case 'ai_quiz_draft':
          if (removeArrayItem(store.aiQuizDrafts, (d) => d.id, entry.entityId)) changed = true;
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
      case 'ai_quiz_draft': {
        const draft = parsed as AiQuizDraft;
        if (!draft.id) continue;
        if (upsertArrayItem(store.aiQuizDrafts, (d) => d.id, draft.id, draft, entry.payloadJson)) {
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
 * Courses are now read from the native tables (courses/chapters/lessons) — not the
 * courseCatalog blob-JSON bridge. Falls back silently to the local store if Convex
 * is unreachable or not yet deployed.
 */
export async function hydrateStoreCoursesFromConvex(
  store: ServerStore,
  options?: { force?: boolean; isStaff?: boolean; canAccessUnchk?: boolean }
): Promise<boolean> {
  if (!isConvexAuthConfigured()) return false;
  const convexUrl = getConvexUrl();
  if (!convexUrl) return false;

  const isStaff = Boolean(options?.isStaff);
  const allowUnchk = options?.canAccessUnchk ?? isStaff;
  const authScope: AuthScope = isStaff ? 'staff' : allowUnchk ? 'unchk' : 'public';
  const includeRenfo = authScope === 'staff' || authScope === 'unchk';
  const cache = getSyncCache();
  const now = Date.now();
  if (
    !options?.force &&
    now - cache.lastSyncedAt[authScope] < HYDRATE_TTL_MS
  ) {
    return false;
  }

  if (!options?.force && cache.inFlight[authScope]) {
    return cache.inFlight[authScope]!;
  }

  const run = (async (): Promise<boolean> => {
  try {
    // ── 1. Load courses from native Convex tables ──────────────────────────
    type ConvexCourseRow = {
      id: string; slug: string; kind: string; title: string; subtitle: string;
      domain: string; technology: string; level: string; format: string;
      status: string; isAvailable?: boolean; showOnLanding?: boolean;
      isNew?: boolean; lessonCount: number; quizCount: number;
      hasFinalTest?: boolean; totalDuration: string; lifetimePriceFcfa: number;
      accentVariant: string; iconText: string; prerequisites: string;
      coverColor?: string | null;
      coverImageUrl?: string | null;
      coverImageStorageId?: string | null;
      objectives: string[]; tags: string[]; ownerId: string;
      ueCode?: string; semester?: string; credits?: number; examPrepReady?: boolean;
      chapters: {
        id: string; courseId: string; order: number; title: string; description?: string;
        lessons: {
          id: string; chapterId: string; order: number; title: string; type: string;
          duration: string; previewRank: number | null; xpReward: number;
          summary: string; contentMarkdown?: string; contentBlocksJson?: string;
          codeLanguage?: string; codeSnippet?: string; sandboxUrl?: string; keyTakeaway?: string;
          exercise?: { prompt: string; hint: string; solutionCode: string };
          resources?: {
            id: string; title: string; fileName: string;
            type: string; size: string; fileUrl?: string;
            storageId?: string; sourceType?: string;
          }[];
          quizId?: string;
        }[];
      }[];
    };

    type ConvexRenfoPayload = {
      filieres: Array<{
        _id: string;
        code: string;
        name: string;
        description: string;
        semesters: string[];
        isActive: boolean;
      }>;
      ues: Array<{
        _id: string;
        code: string;
        title: string;
        credits: number;
        semester: string;
        filiere: string;
        academicYear?: string;
        description: string;
      }>;
      probableQuestions: Array<{
        _id: string;
        ueCode: string;
        chapterTitle: string;
        question: string;
        answerOutline: string;
        frequency: 'Très fréquent' | 'Fréquent' | 'Classique';
        difficulty: 'Débutant' | 'Intermédiaire' | 'Avancé';
      }>;
      flashcards: Array<{
        _id: string;
        ueCode: string;
        front: string;
        back: string;
        topic: string;
      }>;
      liveSessions: Array<{
        _id: string;
        ueCode: string;
        title: string;
        description: string;
        instructorName: string;
        scheduledAt: string;
        durationMinutes: number;
        meetUrl?: string;
        replayUrl?: string;
        status: 'À venir' | 'En direct' | 'Replay disponible';
      }>;
    };

    let convexCourses: ConvexCourseRow[] | null = null;
    let convexQuizzes: Quiz[] | null = null;
    let convexCategories: ServerStore['categories'] | null = null;
    let convexRenfo: ConvexRenfoPayload | null = null;
    let entities: RemoteCatalogEntityEntry[] | null = null;
    const convexServer = getConvexAuthNextServer();

    if (convexServer && (await convexServer.isAuthenticated().catch(() => false))) {
      const [coursesRes, quizzesRes, categoriesRes, renfoRes, entitiesRes] = await Promise.all([
        convexServer
          .fetchAuthQuery(api.pdfImport.listCoursesForState, { isStaff })
          .catch(() => null),
        convexServer
          .fetchAuthQuery(api.catalogSync.listQuizzesForState, { isStaff })
          .catch(() => null),
        convexServer
          .fetchAuthQuery(api.catalogSync.listCategoriesForState, {})
          .catch(() => null),
        includeRenfo
          ? convexServer
              .fetchAuthQuery(api.renforcement.listForState, {})
              .catch(() => null)
          : Promise.resolve(null),
        convexServer
          .fetchAuthQuery(api.catalogEntities.listForServer, {})
          .catch(() => null),
      ]);
      convexCourses = coursesRes as ConvexCourseRow[] | null;
      convexQuizzes = quizzesRes as Quiz[] | null;
      convexCategories = categoriesRes as ServerStore['categories'] | null;
      convexRenfo = renfoRes as ConvexRenfoPayload | null;
      entities = entitiesRes as RemoteCatalogEntityEntry[] | null;
    } else {
      const client = new ConvexHttpClient(convexUrl);
      const [coursesRes, quizzesRes, categoriesRes, renfoRes, entitiesRes] = await Promise.all([
        client
          .query(api.pdfImport.listCoursesForState, { isStaff })
          .catch(() => null),
        client
          .query(api.catalogSync.listQuizzesForState, { isStaff })
          .catch(() => null),
        client.query(api.catalogSync.listCategoriesForState, {}).catch(() => null),
        includeRenfo
          ? client.query(api.renforcement.listForState, {}).catch(() => null)
          : Promise.resolve(null),
        client.query(api.catalogEntities.listForServer, {}).catch(() => null),
      ]);
      convexCourses = coursesRes as ConvexCourseRow[] | null;
      convexQuizzes = quizzesRes as Quiz[] | null;
      convexCategories = categoriesRes as ServerStore['categories'] | null;
      convexRenfo = renfoRes as ConvexRenfoPayload | null;
      entities = entitiesRes as RemoteCatalogEntityEntry[] | null;
    }

    let changed = false;

    // ── 2. Replace courses from Convex native tables (single source of truth) ──
    if (Array.isArray(convexCourses)) {
      const existingById = new Map<string, Course>();
      for (const existing of [...(store.courses ?? []), ...(store.renforcementCourses ?? [])]) {
        existingById.set(existing.id, existing);
        existingById.set(existing.slug, existing);
      }

      const nextTraining: Course[] = [];
      const nextRenfo: Course[] = [];

      for (const row of convexCourses) {
        if (!row.id) continue;
        const localFallback = existingById.get(row.id) ?? existingById.get(row.slug);
        const resolvedCoverColor =
          row.coverColor !== undefined
            ? (row.coverColor ?? undefined)
            : localFallback?.coverColor;
        const resolvedCoverImageUrl =
          row.coverImageUrl !== undefined
            ? (row.coverImageUrl ?? undefined)
            : localFallback?.coverImageUrl;
        const resolvedCoverImageStorageId =
          row.coverImageStorageId !== undefined
            ? (row.coverImageStorageId ?? undefined)
            : localFallback?.coverImageStorageId;

        const course: Course = {
          id: row.id,
          slug: row.slug,
          kind: (row.kind as Course['kind']) ?? 'training',
          title: row.title,
          subtitle: row.subtitle,
          domain: row.domain,
          technology: row.technology,
          level: row.level as Course['level'],
          format: row.format as Course['format'],
          status: row.status as Course['status'],
          isAvailable: row.isAvailable ?? true,
          showOnLanding: row.showOnLanding,
          isNew: row.isNew,
          lessonCount: row.lessonCount,
          quizCount: row.quizCount,
          hasFinalTest: row.hasFinalTest,
          totalDuration: row.totalDuration,
          lifetimePriceFcfa: row.lifetimePriceFcfa,
          accentVariant: row.accentVariant as Course['accentVariant'],
          iconText: row.iconText,
          ...(resolvedCoverColor ? { coverColor: resolvedCoverColor } : {}),
          ...(resolvedCoverImageUrl ? { coverImageUrl: resolvedCoverImageUrl } : {}),
          ...(resolvedCoverImageStorageId
            ? { coverImageStorageId: resolvedCoverImageStorageId }
            : {}),
          prerequisites: row.prerequisites,
          objectives: row.objectives,
          tags: row.tags,
          ownerId: row.ownerId,
          ueCode: row.ueCode,
          semester: row.semester,
          credits: row.credits,
          examPrepReady: row.examPrepReady,
          chapters: (row.chapters ?? []).map((ch) => ({
            id: ch.id,
            courseId: ch.courseId,
            order: ch.order,
            title: ch.title,
            description: ch.description,
            lessons: (ch.lessons ?? []).map((l) => ({
              id: l.id,
              chapterId: l.chapterId,
              order: l.order,
              title: l.title,
              type: l.type as 'Texte' | 'Vidéo' | 'Quiz',
              duration: l.duration,
              previewRank: l.previewRank,
              xpReward: l.xpReward,
              summary: l.summary,
              contentMarkdown: l.contentMarkdown,
              contentBlocks: l.contentBlocksJson
                ? (() => { try { return JSON.parse(l.contentBlocksJson); } catch { return undefined; } })()
                : undefined,
              codeLanguage: l.codeLanguage,
              codeSnippet: l.codeSnippet,
              sandboxUrl: l.sandboxUrl,
              keyTakeaway: l.keyTakeaway,
              exercise: l.exercise,
              resources: l.resources as Course['chapters'][0]['lessons'][0]['resources'],
              quizId: l.quizId,
            })),
          })),
        };

        if (course.kind === 'reinforcement') {
          nextRenfo.push(course);
        } else {
          nextTraining.push(course);
        }
      }

      if (JSON.stringify(store.courses) !== JSON.stringify(nextTraining)) {
        store.courses = nextTraining;
        changed = true;
      }
      if (
        includeRenfo &&
        JSON.stringify(store.renforcementCourses) !== JSON.stringify(nextRenfo)
      ) {
        store.renforcementCourses = nextRenfo;
        changed = true;
      }
    }

    // ── 3. Replace categories from Convex native table ─────────────────────
    if (Array.isArray(convexCategories)) {
      if (JSON.stringify(store.categories) !== JSON.stringify(convexCategories)) {
        store.categories = convexCategories;
        changed = true;
      }
    }

    // ── 4. Replace quizzes from Convex native tables ───────────────────────
    if (Array.isArray(convexQuizzes)) {
      let nextQuizzes = convexQuizzes;
      if (!includeRenfo) {
        const renfoCourseIds = new Set((store.renforcementCourses ?? []).map((c) => c.id));
        const returnedQuizIds = new Set(convexQuizzes.map((q) => q.id));
        const preservedRenfoQuizzes = (store.quizzes ?? []).filter(
          (q) => renfoCourseIds.has(q.courseId) && !returnedQuizIds.has(q.id)
        );
        nextQuizzes = [...convexQuizzes, ...preservedRenfoQuizzes];
      }
      if (JSON.stringify(store.quizzes) !== JSON.stringify(nextQuizzes)) {
        store.quizzes = nextQuizzes;
        changed = true;
      }
    }

    // ── 5. Replace UNCHK Renforcement entities from Convex native tables ──
    if (includeRenfo && convexRenfo) {
      const nextFilieres: FiliereItem[] = (convexRenfo.filieres ?? []).map((f) => ({
        id: f._id,
        code: f.code,
        name: f.name,
        university: 'UNCHK — Université numérique Cheikh Hamidou Kane',
        status: f.isActive ? 'Ouverte' : 'Bientôt',
        semesters: f.semesters,
      }));
      const renfoCoursesByUe = new Map(
        (store.renforcementCourses ?? [])
          .filter((c) => c.ueCode)
          .map((c) => [c.ueCode!.toUpperCase(), c])
      );
      const nextUes: UeDirectoryItem[] = (convexRenfo.ues ?? []).map((u) => {
        const sem = (u.semester as UeDirectoryItem['semester']) || 'S1';
        const level: UeDirectoryItem['level'] =
          sem === 'S1' || sem === 'S2' ? 'L1' : sem === 'S3' || sem === 'S4' ? 'L2' : 'L3';
        const matchedCourse = renfoCoursesByUe.get(u.code.toUpperCase());
        return {
          code: u.code,
          title: u.title,
          university: 'UNCHK',
          filiere: u.filiere,
          level,
          semester: sem,
          credits: u.credits,
          academicYear: u.academicYear ?? '2026-2027',
          status: 'Publiée',
          examPrepReady: Boolean(matchedCourse?.examPrepReady ?? true),
          courseSlug: matchedCourse?.slug ?? `${u.code.toLowerCase()}-cours`,
        };
      });
      const nextPqs: ProbableQuestion[] = (convexRenfo.probableQuestions ?? []).map((p) => ({
        id: p._id,
        ueCode: p.ueCode,
        question: p.question,
        modelAnswer: p.answerOutline,
      }));
      const nextFcs: Flashcard[] = (convexRenfo.flashcards ?? []).map((f) => ({
        id: f._id,
        ueCode: f.ueCode,
        front: f.front,
        back: f.back,
        hint: f.topic || undefined,
      }));
      const nextSessions: LiveSession[] = (convexRenfo.liveSessions ?? []).map((s) => ({
        id: s._id,
        ueCode: s.ueCode,
        ueTitle: s.ueCode,
        title: s.title,
        dateLabel: s.scheduledAt.split('T')[0] ?? s.scheduledAt,
        timeLabel: s.scheduledAt.split('T')[1]?.slice(0, 5) ?? '18:00',
        startsAt: s.scheduledAt,
        durationMinutes: s.durationMinutes,
        platform: 'Google Meet',
        meetUrl: s.meetUrl ?? '',
        replayUrl: s.replayUrl,
        status: s.status === 'Replay disponible' ? 'replay' : 'upcoming',
      }));

      if (JSON.stringify(store.filieres) !== JSON.stringify(nextFilieres)) {
        store.filieres = nextFilieres;
        changed = true;
      }
      if (JSON.stringify(store.ueDirectory) !== JSON.stringify(nextUes)) {
        store.ueDirectory = nextUes;
        changed = true;
      }
      if (JSON.stringify(store.probableQuestions) !== JSON.stringify(nextPqs)) {
        store.probableQuestions = nextPqs;
        changed = true;
      }
      if (JSON.stringify(store.flashcards) !== JSON.stringify(nextFcs)) {
        store.flashcards = nextFcs;
        changed = true;
      }
      if (JSON.stringify(store.liveSessions) !== JSON.stringify(nextSessions)) {
        store.liveSessions = nextSessions;
        changed = true;
      }
    }

    // ── 6. Merge any legacy catalogEntities not yet in native tables ───────
    if (Array.isArray(entities) && entities.length > 0) {
      if (mergeCatalogEntities(store, entities, includeRenfo)) changed = true;
    }

    cache.lastSyncedAt[authScope] = Date.now();

    if (changed) {
      saveStore(store);
    }
    return changed;
  } catch (err) {
    console.warn(
      '[course-catalog-sync] Impossible de lire le catalogue depuis Convex:',
      err instanceof Error ? err.message : String(err)
    );
    return false;
  }
  })();

  cache.inFlight[authScope] = run;
  return run.finally(() => {
    if (cache.inFlight[authScope] === run) {
      cache.inFlight[authScope] = null;
    }
  });
}

export async function uploadPdfToConvexStorage(
  buffer: Buffer,
  contentType = 'application/pdf',
  originalFileName?: string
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

    // Persist the original filename in Convex metadata (non-fatal if schema isn't pushed yet).
    if (originalFileName && originalFileName.trim()) {
      try {
        await convexServer.fetchAuthMutation(api.pdfImport.recordStoredFile, {
          storageId: storageId as never,
          originalFileName: originalFileName.trim(),
          contentType,
          sizeBytes: buffer.length,
        });
      } catch (metaErr) {
        console.warn(
          '[course-catalog-sync] Impossible d’enregistrer le nom du PDF dans storedFiles:',
          metaErr instanceof Error ? metaErr.message : String(metaErr)
        );
      }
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
): Promise<{ ok: boolean; courseId?: string; slug?: string; error?: string }> {
  if (!isConvexAuthConfigured()) {
    return { ok: false, error: 'Convex Auth non configuré.' };
  }
  const convexServer = getConvexAuthNextServer();
  if (!convexServer) {
    return { ok: false, error: 'Serveur Convex indisponible.' };
  }

  const basePayload = {
    courseId: course.id,
    slug: course.slug,
    kind: (course.kind ?? 'training') as 'training' | 'reinforcement',
    title: course.title,
    subtitle: course.subtitle,
    domain: course.domain,
    technology: course.technology,
    level: course.level,
    format: course.format,
    status: course.status,
    isAvailable: course.isAvailable,
    showOnLanding: course.showOnLanding,
    isNew: course.isNew,
    lifetimePriceFcfa: course.lifetimePriceFcfa,
    accentVariant: course.accentVariant,
    iconText: course.iconText,
    prerequisites: course.prerequisites,
    prerequisiteCourseSlug: course.prerequisiteCourseSlug,
    objectives: course.objectives,
    tags: course.tags,
    ueCode: course.ueCode,
    semester: course.semester,
    credits: course.credits,
    examPrepReady: course.examPrepReady,
    totalDuration: course.totalDuration,
    chapters: (course.chapters ?? []).map((ch, chIdx) => ({
      id: ch.id,
      order: ch.order ?? chIdx + 1,
      title: ch.title,
      description: ch.description,
      lessons: (ch.lessons ?? []).map((l, lIdx) => ({
        id: l.id,
        order: lIdx + 1,
        title: l.title,
        type: l.type,
        duration: l.duration,
        previewRank: l.previewRank ?? null,
        xpReward: l.xpReward,
        summary: l.summary,
        contentMarkdown: l.contentMarkdown,
        contentBlocksJson:
          l.contentBlocks && l.contentBlocks.length > 0
            ? JSON.stringify(l.contentBlocks)
            : undefined,
        videoFileName: l.videoFileName,
        videoUrl: l.videoUrl,
        videoSourceType: l.videoSourceType,
        codeLanguage: l.codeLanguage,
        codeSnippet: l.codeSnippet,
        sandboxUrl: l.sandboxUrl,
        keyTakeaway: l.keyTakeaway,
        exercise: l.exercise,
        resources: l.resources?.map((r) => ({
          id: r.id,
          title: r.title,
          fileName: r.fileName,
          type: r.type,
          size: r.size,
          fileUrl: r.fileUrl,
          ...(r.storageId ? { storageId: r.storageId as never } : {}),
          sourceType: r.sourceType,
        })),
        quizId: l.quizId,
      })),
    })),
  };

  try {
    let result: { courseId: string; slug: string };
    try {
      result = (await convexServer.fetchAuthMutation(
        api.catalogSync.upsertCourseFull,
        {
          ...basePayload,
          coverColor: course.coverColor ?? null,
          coverImageUrl: course.coverImageUrl ?? null,
          coverImageStorageId: (course.coverImageStorageId as never) ?? null,
        }
      )) as { courseId: string; slug: string };
    } catch (innerErr) {
      const innerMsg = innerErr instanceof Error ? innerErr.message : String(innerErr);
      if (/extra field/i.test(innerMsg)) {
        result = (await convexServer.fetchAuthMutation(
          api.catalogSync.upsertCourseFull,
          basePayload
        )) as { courseId: string; slug: string };
      } else {
        throw innerErr;
      }
    }

    invalidateCourseCatalogCache();
    return { ok: true, courseId: result.courseId, slug: result.slug };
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
    await convexServer.fetchAuthMutation(api.catalogSync.deleteCourseFull, {
      courseId: params.courseId,
    });
    invalidateCourseCatalogCache();
    return { ok: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn('[course-catalog-sync] Échec deleteCourseFromConvex:', message);
    return { ok: false, error: message };
  }
}

export async function persistCategoryToConvex(params: {
  domain: string;
  technologies: string[];
  description?: string;
}): Promise<{ ok: boolean; categoryId?: string; error?: string }> {
  if (!isConvexAuthConfigured()) {
    return { ok: false, error: 'Convex Auth non configuré.' };
  }
  const convexServer = getConvexAuthNextServer();
  if (!convexServer) {
    return { ok: false, error: 'Serveur Convex indisponible.' };
  }

  try {
    const id = (await convexServer.fetchAuthMutation(api.categories.create, {
      domain: params.domain,
      technologies: params.technologies,
      description: params.description,
    })) as string;
    invalidateCourseCatalogCache();
    return { ok: true, categoryId: id };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn('[course-catalog-sync] Échec persistCategoryToConvex:', message);
    return { ok: false, error: message };
  }
}

export async function persistCoursesBulkToConvex(
  courses: Course[]
): Promise<{ ok: boolean; count: number; error?: string }> {
  let count = 0;
  for (const course of courses) {
    const res = await persistCourseToConvex(course);
    if (res.ok) count += 1;
  }
  return { ok: true, count };
}

export async function persistCatalogEntityToConvex(
  entityType: CatalogEntityType,
  entityId: string,
  payload: unknown
): Promise<{ ok: boolean; id?: string; error?: string }> {
  if (!isConvexAuthConfigured()) {
    return { ok: false, error: 'Convex Auth non configuré.' };
  }
  const convexServer = getConvexAuthNextServer();
  if (!convexServer) {
    return { ok: false, error: 'Serveur Convex indisponible.' };
  }

  try {
    let returnedId: string | undefined;
    switch (entityType) {
      case 'quiz': {
        const q = payload as Quiz;
        const res = (await convexServer.fetchAuthMutation(
          api.catalogSync.upsertQuizFull,
          {
            quizId: q.id,
            courseId: q.courseId,
            chapterId: q.chapterId,
            chapterTitle: q.chapterTitle,
            title: q.title,
            courseLabel: q.courseLabel,
            durationSeconds: q.durationSeconds,
            passScorePercent: q.passScorePercent,
            xpReward: q.xpReward,
            isFinalTest: Boolean(q.isFinalTest),
            questions: (q.questions ?? []).map((qn) => ({
              prompt: qn.prompt,
              code: qn.code,
              type: qn.type,
              choices: qn.choices,
              correctChoiceIds: qn.correctChoiceIds,
              explanation: qn.explanation,
              hint: qn.hint,
              chapterTitle: qn.chapterTitle,
            })),
          }
        )) as { quizId: string };
        returnedId = res?.quizId;
        break;
      }
      case 'filiere': {
        const f = payload as FiliereItem;
        returnedId = (await convexServer.fetchAuthMutation(
          api.renforcement.upsertFiliere,
          {
            id: f.id,
            code: f.code,
            name: f.name,
            description: f.university || f.name,
            semesters: f.semesters,
            isActive: f.status === 'Ouverte',
          }
        )) as string;
        break;
      }
      case 'ue': {
        const u = payload as UeDirectoryItem;
        returnedId = (await convexServer.fetchAuthMutation(
          api.renforcement.upsertUe,
          {
            code: u.code,
            title: u.title,
            credits: u.credits,
            semester: u.semester,
            filiere: u.filiere,
            academicYear: u.academicYear,
            description: u.title,
            isPublished: u.status === 'Publiée',
          }
        )) as string;
        break;
      }
      case 'probable_question': {
        const p = payload as ProbableQuestion;
        returnedId = (await convexServer.fetchAuthMutation(
          api.renforcement.upsertProbableQuestion,
          {
            id: p.id,
            ueCode: p.ueCode,
            chapterTitle: 'Général',
            question: p.question,
            answerOutline: p.modelAnswer,
            frequency: 'Fréquent',
            difficulty: 'Intermédiaire',
          }
        )) as string;
        break;
      }
      case 'flashcard': {
        const fc = payload as Flashcard;
        returnedId = (await convexServer.fetchAuthMutation(
          api.renforcement.upsertFlashcard,
          {
            id: fc.id,
            ueCode: fc.ueCode,
            front: fc.front,
            back: fc.back,
            topic: fc.hint ?? 'Général',
          }
        )) as string;
        break;
      }
      case 'live_session': {
        const s = payload as LiveSession;
        returnedId = (await convexServer.fetchAuthMutation(
          api.renforcement.upsertLiveSession,
          {
            id: s.id,
            ueCode: s.ueCode,
            title: s.title,
            description: s.ueTitle || s.title,
            instructorName: 'Équipe Pédagogique UNCHK',
            scheduledAt: s.startsAt ?? s.dateLabel,
            durationMinutes: s.durationMinutes ?? 60,
            meetUrl: s.meetUrl,
            replayUrl: s.replayUrl,
            status: s.status === 'replay' ? 'Replay disponible' : 'À venir',
          }
        )) as string;
        break;
      }
    }
    invalidateCourseCatalogCache();
    return { ok: true, id: returnedId };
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
    switch (entityType) {
      case 'quiz':
        await convexServer.fetchAuthMutation(api.catalogSync.deleteQuizFull, {
          quizId: entityId,
        });
        break;
      case 'filiere':
        await convexServer.fetchAuthMutation(api.renforcement.deleteFiliere, {
          idOrCode: entityId,
        });
        break;
      case 'ue':
        await convexServer.fetchAuthMutation(api.renforcement.deleteUe, {
          code: entityId,
        });
        break;
      case 'probable_question':
        await convexServer.fetchAuthMutation(api.renforcement.deleteProbableQuestion, {
          id: entityId,
        });
        break;
      case 'flashcard':
        await convexServer.fetchAuthMutation(api.renforcement.deleteFlashcard, {
          id: entityId,
        });
        break;
      case 'live_session':
        await convexServer.fetchAuthMutation(api.renforcement.deleteLiveSession, {
          id: entityId,
        });
        break;
    }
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

// ─── PDF import — write directly into native Convex tables ───────────────────

export type PdfImportCourseMeta = {
  existingCourseId?: string; // Convex _id of an existing course to append to
  title?: string;
  subtitle?: string;
  kind?: 'training' | 'reinforcement';
  domain?: string;
  technology?: string;
  level?: 'Débutant' | 'Intermédiaire' | 'Avancé';
  format?: 'Vidéo' | 'Texte';
  status?: 'Publié' | 'Brouillon' | 'Bientôt' | 'Archivé';
  lifetimePriceFcfa?: number;
  accentVariant?: 'dark' | 'orange' | 'cream' | 'yellow' | 'peach';
  iconText?: string;
  prerequisites?: string;
  objectives?: string[];
  tags?: string[];
  totalDuration?: string;
  ownerId: string; // Convex users._id
  ueCode?: string;
  semester?: string;
  credits?: number;
  examPrepReady?: boolean;
  slug?: string;
};

export type PdfImportQuizQuestion = {
  tempId: string;
  order: number;
  prompt: string;
  code?: string;
  type: 'single' | 'multiple' | 'boolean';
  choices: { id: string; label: string; text: string }[];
  correctChoiceIds: string[];
  explanation: string;
  hint?: string;
  chapterTitle?: string;
};

export type PdfImportLesson = {
  tempId: string;
  title: string;
  type: 'Vidéo' | 'Texte' | 'Quiz';
  duration: string;
  previewRank: number | null;
  xpReward: number;
  summary: string;
  contentMarkdown?: string;
  contentBlocksJson?: string;
  codeLanguage?: string;
  codeSnippet?: string;
  keyTakeaway?: string;
  exercise?: { prompt: string; hint: string; solutionCode: string };
  resources?: {
    id: string;
    title: string;
    fileName: string;
    type: 'pdf' | 'zip' | 'code';
    size: string;
    fileUrl?: string;
    storageId?: string;
    sourceType?: 'upload' | 'url';
  }[];
  isQuizLesson?: boolean;
};

export type PdfImportChapter = {
  tempId: string;
  order: number;
  title: string;
  description?: string;
  lessons: PdfImportLesson[];
  quiz?: {
    tempId: string;
    title: string;
    isFinalTest: boolean;
    durationSeconds: number;
    passScorePercent: number;
    xpReward: number;
    questions: PdfImportQuizQuestion[];
  };
};

function looksLikeConvexId(value: string): boolean {
  // Convex document IDs are opaque alphanumeric strings (never contain underscores or hyphens)
  return /^[a-z0-9]{16,}$/i.test(value);
}

/**
 * Resolves a session user identifier (which may be a legacy local store id like
 * `user_admin`) to a valid Convex `users._id` matching `v.id("users")`.
 */
export async function resolveConvexOwnerId(
  rawOwnerId: string | undefined
): Promise<{ ok: true; ownerId: string } | { ok: false; error: string }> {
  const candidate = (rawOwnerId ?? '').trim();

  if (!isConvexAuthConfigured()) {
    if (candidate && looksLikeConvexId(candidate)) {
      return { ok: true, ownerId: candidate };
    }
    return { ok: false, error: 'Convex Auth non configuré.' };
  }

  const convexServer = getConvexAuthNextServer();
  if (!convexServer) {
    if (candidate && looksLikeConvexId(candidate)) {
      return { ok: true, ownerId: candidate };
    }
    return { ok: false, error: 'Serveur Convex indisponible.' };
  }

  try {
    const me = (await convexServer.fetchAuthQuery(api.users.me, {})) as {
      _id?: string;
    } | null;
    if (me?._id) {
      return { ok: true, ownerId: me._id };
    }
  } catch (err) {
    console.warn(
      '[course-catalog-sync] Échec api.users.me dans resolveConvexOwnerId:',
      err instanceof Error ? err.message : String(err)
    );
  }

  if (candidate && looksLikeConvexId(candidate)) {
    return { ok: true, ownerId: candidate };
  }

  return {
    ok: false,
    error:
      "Impossible de résoudre l'utilisateur Convex courant (`ownerId`). Vérifie que ta session admin est bien connectée via Convex Auth.",
  };
}

/**
 * Resolves a target course identifier (which may be a real Convex `_id` or a
 * legacy local store id like `ue_inf355_1797929457540`) to a valid Convex
 * `courses._id`, or returns `undefined` if no matching native course exists.
 */
export async function resolveConvexCourseId(
  rawCourseId: string | undefined,
  hint?: { ueCode?: string; title?: string; slug?: string }
): Promise<string | undefined> {
  const candidate = (rawCourseId ?? '').trim();
  if (!candidate) return undefined;

  if (!isConvexAuthConfigured()) {
    return looksLikeConvexId(candidate) ? candidate : undefined;
  }
  const convexServer = getConvexAuthNextServer();
  if (!convexServer) {
    return looksLikeConvexId(candidate) ? candidate : undefined;
  }

  try {
    const courses = (await convexServer.fetchAuthQuery(
      api.courses.listForStaff,
      {}
    )) as Array<{
      _id: string;
      slug?: string;
      title?: string;
      ueCode?: string;
    }>;

    // 1. Exact Convex _id match
    const byId = courses.find((c) => c._id === candidate);
    if (byId) return byId._id;

    // 2. Slug match
    const bySlug = courses.find(
      (c) =>
        c.slug === candidate ||
        (hint?.slug && c.slug === hint.slug)
    );
    if (bySlug) return bySlug._id;

    // 3. UE code match (from hint or extracted from legacy id like ue_inf355_...)
    const extractedUe = candidate.match(/^ue_([a-z0-9]+)_/i)?.[1]?.toUpperCase();
    const targetUe = (hint?.ueCode ?? extractedUe ?? '').trim().toUpperCase();
    if (targetUe) {
      const byUe = courses.find(
        (c) => (c.ueCode ?? '').trim().toUpperCase() === targetUe
      );
      if (byUe) return byUe._id;
    }

    // 4. Case-insensitive title match
    const targetTitle = (hint?.title ?? '').trim().toLowerCase();
    if (targetTitle) {
      const byTitle = courses.find(
        (c) => (c.title ?? '').trim().toLowerCase() === targetTitle
      );
      if (byTitle) return byTitle._id;
    }

    console.warn(
      `[course-catalog-sync] Cours cible "${candidate}" introuvable dans Convex (sera créé comme nouveau cours).`
    );
    return undefined;
  } catch (err) {
    console.warn(
      '[course-catalog-sync] Échec resolveConvexCourseId:',
      err instanceof Error ? err.message : String(err)
    );
    return looksLikeConvexId(candidate) ? candidate : undefined;
  }
}

/**
 * Writes a full PDF import directly into native Convex tables
 * (courses / chapters / lessons / quizzes / questions).
 * Returns the new courseId (Convex _id as string) and counts.
 */
export async function importCourseToConvex(params: {
  meta: PdfImportCourseMeta;
  chapters: PdfImportChapter[];
}): Promise<{
  ok: true;
  courseId: string;
  slug: string;
  chaptersCount: number;
  lessonsCount: number;
  quizzesCount: number;
  appendedToExisting: boolean;
} | { ok: false; error: string }> {
  if (!isConvexAuthConfigured()) {
    return { ok: false, error: 'Convex Auth non configuré.' };
  }
  const convexServer = getConvexAuthNextServer();
  if (!convexServer) {
    return { ok: false, error: 'Serveur Convex indisponible.' };
  }

  try {
    const result = (await convexServer.fetchAuthMutation(
      api.pdfImport.importCoursePublic,
      { meta: params.meta as never, chapters: params.chapters as never }
    )) as {
      courseId: string;
      slug: string;
      chaptersCount: number;
      lessonsCount: number;
      quizzesCount: number;
      appendedToExisting: boolean;
    };

    invalidateCourseCatalogCache();
    return { ok: true, ...result };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn('[course-catalog-sync] Échec importCourseToConvex:', message);
    return { ok: false, error: message };
  }
}

// ─── Read native PDFs stored in Convex ───────────────────────────────────────

export async function listConvexStoredPdfs(isStaff: boolean): Promise<
  {
    fileUrl: string;
    fileName: string;
    size: string;
    title: string;
    courseId: string;
    courseTitle: string;
    isConvex: true;
  }[]
> {
  if (!isConvexAuthConfigured()) return [];
  const convexServer = getConvexAuthNextServer();
  if (!convexServer) return [];

  try {
    const rows = (await convexServer.fetchAuthQuery(
      api.pdfImport.listStoredPdfsPublic,
      { isStaff }
    )) as { fileUrl: string; fileName: string; size: string; title: string; courseId: string; courseTitle: string }[];
    return (rows ?? []).map((r) => ({ ...r, isConvex: true as const }));
  } catch (err) {
    console.warn(
      '[course-catalog-sync] Échec listConvexStoredPdfs:',
      err instanceof Error ? err.message : String(err)
    );
    return [];
  }
}
