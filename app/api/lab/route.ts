import { NextRequest, NextResponse } from 'next/server';
import { api } from '@/convex/_generated/api';
import { isConvexAuthConfigured } from '@/lib/convex/config';
import { getConvexAuthNextServer } from '@/lib/convex/server';
import type {
  CodeLanguage,
  CourseProjectWorkspace,
  CourseWorkspaceFile,
  CourseWorkspaceSnapshot,
  ProjectSubmission,
  StudentPortfolioProfile,
  WorkspaceFileLanguage,
  WorkspaceFiles,
} from '@/lib/core/lab-types';
import {
  MAX_WORKSPACE_FILES,
  MAX_WORKSPACE_FILE_CHARS,
  detectLanguageFromPath,
  normalizeWorkspaceFilePath,
} from '@/lib/core/lesson-workspace';
import { isStaffRole } from '@/lib/core/rbac';
import { verifySameOriginRequest } from '@/lib/server/security';
import {
  hydrateUserAiAndLabStateFromConvex,
  syncLabDraftDeleteToConvex,
  syncLabDraftSaveToConvex,
  syncPortfolioToConvex,
  syncProjectSubmissionToConvex,
} from '@/lib/server/convex-sync';
import { hydrateStoreLabFromConvex } from '@/lib/server/lab-catalog-sync';
import {
  getSessionUser,
  serializeClientState,
} from '@/lib/server/session';
import { loadStoreAsync, saveStoreAsync } from '@/lib/server/store';

function sanitizeFiles(input: unknown): WorkspaceFiles {
  const obj = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  return {
    html: typeof obj.html === 'string' ? obj.html.slice(0, 48_000) : '',
    css: typeof obj.css === 'string' ? obj.css.slice(0, 48_000) : '',
    js: typeof obj.js === 'string' ? obj.js.slice(0, 48_000) : '',
    ts: typeof obj.ts === 'string' ? obj.ts.slice(0, 48_000) : '',
  };
}

function sanitizeSafeHttpUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim().slice(0, 220);
  if (!trimmed) return '';
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

function sanitizeCourseWorkspaceFiles(
  rawList: unknown,
  nowIso: string
): CourseWorkspaceFile[] | null {
  if (!Array.isArray(rawList) || rawList.length === 0 || rawList.length > MAX_WORKSPACE_FILES) {
    return null;
  }

  const seen = new Set<string>();
  const cleaned: CourseWorkspaceFile[] = [];

  for (const item of rawList) {
    if (!item || typeof item !== 'object') return null;
    const obj = item as Record<string, unknown>;
    const rawPath = typeof obj.path === 'string' ? obj.path : '';
    const rawLang: WorkspaceFileLanguage =
      obj.language === 'html' ||
      obj.language === 'css' ||
      obj.language === 'javascript' ||
      obj.language === 'typescript' ||
      obj.language === 'jsx' ||
      obj.language === 'tsx' ||
      obj.language === 'json'
        ? obj.language
        : 'html';

    const normPath = normalizeWorkspaceFilePath(rawPath, rawLang);
    if (!normPath) return null;
    const lower = normPath.toLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);

    const content =
      typeof obj.content === 'string'
        ? obj.content.slice(0, MAX_WORKSPACE_FILE_CHARS)
        : '';
    const updatedAt =
      typeof obj.updatedAt === 'string' && obj.updatedAt.trim()
        ? obj.updatedAt.trim().slice(0, 40)
        : nowIso;

    cleaned.push({
      path: normPath,
      language: detectLanguageFromPath(normPath),
      content,
      updatedAt,
    });
  }

  return cleaned.length > 0 ? cleaned : null;
}

function sanitizeCourseSnapshot(
  rawSnap: unknown,
  nowIso: string
): CourseWorkspaceSnapshot | null {
  if (!rawSnap || typeof rawSnap !== 'object') return null;
  const obj = rawSnap as Record<string, unknown>;
  const files = sanitizeCourseWorkspaceFiles(obj.files, nowIso);
  if (!files) return null;
  return {
    label:
      typeof obj.label === 'string' && obj.label.trim()
        ? obj.label.trim().slice(0, 140)
        : 'Sauvegarde précédente',
    createdAt:
      typeof obj.createdAt === 'string' && obj.createdAt.trim()
        ? obj.createdAt.trim().slice(0, 40)
        : nowIso,
    files,
  };
}

export async function POST(req: NextRequest) {
  if (!verifySameOriginRequest(req)) {
    return NextResponse.json({ error: 'Origine de requête invalide.' }, { status: 403 });
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Requête JSON invalide.' }, { status: 400 });
  }

  const action = typeof body.action === 'string' ? body.action : '';
  const store = await loadStoreAsync();
  const sessionUser = await getSessionUser(store);
  if (!sessionUser) {
    return NextResponse.json({ error: 'Authentification requise.' }, { status: 401 });
  }
  const user = sessionUser;

  if (action === 'save_draft') {
    const targetId = typeof body.targetId === 'string' ? body.targetId : '';
    if (!targetId) {
      return NextResponse.json({ error: 'targetId requis.' }, { status: 400 });
    }
    const language: CodeLanguage =
      body.language === 'html' ||
      body.language === 'css' ||
      body.language === 'javascript' ||
      body.language === 'typescript'
        ? body.language
        : 'javascript';
    const files = sanitizeFiles(body.files);

    const userDrafts = store.labDrafts[user.id] ?? [];
    const idx = userDrafts.findIndex((d) => d.targetId === targetId);
    const entry = {
      targetId,
      language,
      files,
      updatedAt: new Date().toISOString(),
    };
    if (idx >= 0) userDrafts[idx] = entry;
    else userDrafts.push(entry);
    store.labDrafts[user.id] = userDrafts;

    await Promise.all([
      syncLabDraftSaveToConvex({ targetId, language, files }),
      saveStoreAsync(store),
    ]);
    return NextResponse.json({
      message: 'Brouillon enregistré.',
      state: serializeClientState(store, user),
    });
  }

  if (action === 'reset_workspace') {
    const targetId = typeof body.targetId === 'string' ? body.targetId : '';
    if (!targetId) {
      return NextResponse.json({ error: 'targetId requis.' }, { status: 400 });
    }
    store.labDrafts[user.id] = (store.labDrafts[user.id] ?? []).filter(
      (d) => d.targetId !== targetId
    );
    await Promise.all([
      syncLabDraftDeleteToConvex({ targetId }),
      saveStoreAsync(store),
    ]);
    return NextResponse.json({
      message: 'Environnement réinitialisé.',
      state: serializeClientState(store, user),
    });
  }

  if (action === 'save_project') {
    const projectSlug = typeof body.projectSlug === 'string' ? body.projectSlug : '';
    const isStaff = isStaffRole(user.role);
    await Promise.all([
      hydrateStoreLabFromConvex(store, { isStaff }),
      hydrateUserAiAndLabStateFromConvex(store, user),
    ]);
    let project = store.guidedProjects.find((p) => p.slug === projectSlug);
    if (!project) {
      await hydrateStoreLabFromConvex(store, { isStaff, force: true });
      project = store.guidedProjects.find((p) => p.slug === projectSlug);
    }
    if (!project) {
      return NextResponse.json({ error: 'Projet introuvable.' }, { status: 404 });
    }

    const title =
      typeof body.title === 'string' && body.title.trim()
        ? body.title.trim().slice(0, 120)
        : project.title;
    const summary =
      typeof body.summary === 'string' && body.summary.trim()
        ? body.summary.trim().slice(0, 320)
        : project.tagline;
    const skills = Array.isArray(body.skills)
      ? body.skills
          .filter((s): s is string => typeof s === 'string')
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 10)
      : project.skills;
    const files = sanitizeFiles(body.files);
    const publishToPortfolio = Boolean(body.publishToPortfolio);
    const nowIso = new Date().toISOString();

    const existing = store.projectSubmissions.find(
      (p) => p.userId === user.id && p.projectSlug === project.slug
    );

    if (existing) {
      existing.title = title;
      existing.summary = summary;
      existing.skills = skills.length > 0 ? skills : project.skills;
      existing.files = files;
      existing.publishedToPortfolio = publishToPortfolio;
      existing.updatedAt = nowIso;
      if (publishToPortfolio) {
        if (!existing.publishedAt) existing.publishedAt = nowIso;
      } else {
        existing.publishedAt = undefined;
      }
    } else {
      const created: ProjectSubmission = {
        id: `psub_${Date.now()}`,
        userId: user.id,
        projectId: project.id,
        projectSlug: project.slug,
        title,
        summary,
        skills: skills.length > 0 ? skills : project.skills,
        files,
        testsPassed: 0,
        totalTests: project.tests.length,
        publishedToPortfolio: publishToPortfolio,
        xpAwarded: 0,
        updatedAt: nowIso,
        publishedAt: publishToPortfolio ? nowIso : undefined,
      };
      store.projectSubmissions.push(created);
    }

    await saveStoreAsync(store);
    const savedSub = store.projectSubmissions.find(
      (p) => p.userId === user.id && p.projectSlug === project.slug
    );
    await syncProjectSubmissionToConvex({
      projectSlug: project.slug,
      title,
      summary,
      skills: skills.length > 0 ? skills : project.skills,
      files,
      testsPassed: savedSub?.testsPassed ?? 0,
      totalTests: savedSub?.totalTests ?? project.tests.length,
      allPassed:
        Boolean(savedSub) &&
        (savedSub!.totalTests > 0
          ? savedSub!.testsPassed >= savedSub!.totalTests
          : savedSub!.xpAwarded > 0),
      xpReward: project.xpReward,
      publishToPortfolio,
    });
    return NextResponse.json({
      message: publishToPortfolio
        ? 'Projet sauvegardé et publié dans ton portfolio.'
        : 'Projet sauvegardé.',
      state: serializeClientState(store, user),
    });
  }

  if (action === 'update_portfolio') {
    const current = store.portfolioProfiles[user.id];
    const customSkills = Array.isArray(body.customSkills)
      ? body.customSkills
          .filter((s): s is string => typeof s === 'string')
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 16)
      : (current?.customSkills ?? user.technologies);

    const rawPublicSlug =
      typeof body.publicSlug === 'string'
        ? body.publicSlug
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/-+/g, '-')
            .replace(/^-+|-+$/g, '')
            .slice(0, 48)
            .replace(/-+$/g, '')
        : undefined;
    const isPublic =
      typeof body.isPublic === 'boolean'
        ? body.isPublic
        : (current?.isPublic ?? false);
    const nextPublicSlug =
      rawPublicSlug !== undefined
        ? rawPublicSlug || undefined
        : current?.publicSlug;

    const updated: StudentPortfolioProfile = {
      userId: user.id,
      headline:
        typeof body.headline === 'string'
          ? body.headline.trim().slice(0, 140)
          : (current?.headline ?? user.goal),
      bio:
        typeof body.bio === 'string'
          ? body.bio.trim().slice(0, 600)
          : (current?.bio ?? ''),
      location:
        typeof body.location === 'string'
          ? body.location.trim().slice(0, 80)
          : (current?.location ?? 'Sénégal'),
      githubUrl: sanitizeSafeHttpUrl(body.githubUrl),
      linkedinUrl: sanitizeSafeHttpUrl(body.linkedinUrl),
      websiteUrl: sanitizeSafeHttpUrl(body.websiteUrl),
      availableForWork: Boolean(body.availableForWork),
      customSkills,
      publicSlug: nextPublicSlug,
      isPublic,
      viewCount: current?.viewCount ?? 0,
      updatedAt: new Date().toISOString(),
    };

    store.portfolioProfiles[user.id] = updated;
    await Promise.all([
      syncPortfolioToConvex({
        headline: updated.headline,
        bio: updated.bio,
        location: updated.location,
        githubUrl: updated.githubUrl || undefined,
        linkedinUrl: updated.linkedinUrl || undefined,
        websiteUrl: updated.websiteUrl || undefined,
        availableForWork: updated.availableForWork,
        customSkills: updated.customSkills,
        publicSlug:
          typeof body.publicSlug === 'string' ? body.publicSlug : undefined,
        isPublic: typeof body.isPublic === 'boolean' ? body.isPublic : undefined,
      }),
      saveStoreAsync(store),
    ]);

    return NextResponse.json({
      message: 'Portfolio mis à jour.',
      state: serializeClientState(store, user),
    });
  }

  if (action === 'save_course_workspace') {
    const nowIso = new Date().toISOString();
    const rawWs = (
      body.workspace && typeof body.workspace === 'object' ? body.workspace : body
    ) as Record<string, unknown>;

    const courseSlug =
      typeof rawWs.courseSlug === 'string' ? rawWs.courseSlug.trim().slice(0, 120) : '';
    const courseId =
      typeof rawWs.courseId === 'string' && rawWs.courseId.trim()
        ? rawWs.courseId.trim().slice(0, 120)
        : courseSlug;

    if (!courseSlug) {
      return NextResponse.json({ error: 'courseSlug requis.' }, { status: 400 });
    }

    const files = sanitizeCourseWorkspaceFiles(rawWs.files, nowIso);
    if (!files) {
      return NextResponse.json(
        { error: 'Liste de fichiers du projet invalide ou trop volumineuse.' },
        { status: 400 }
      );
    }

    const projectFolder =
      typeof rawWs.projectFolder === 'string' && rawWs.projectFolder.trim()
        ? rawWs.projectFolder.trim().slice(0, 48)
        : courseSlug.slice(0, 28);

    const activeFilePath =
      files.find((f) => f.path === rawWs.activeFilePath)?.path ?? files[0].path;
    const htmlFiles = files.filter((f) => f.language === 'html');
    const previewEntryPath =
      htmlFiles.find((f) => f.path === rawWs.previewEntryPath)?.path ??
      htmlFiles.find((f) => f.path === 'index.html')?.path ??
      htmlFiles[0]?.path ??
      'index.html';

    const useTailwind = Boolean(rawWs.useTailwind);
    const lastLessonId =
      typeof rawWs.lastLessonId === 'string' && rawWs.lastLessonId.trim()
        ? rawWs.lastLessonId.trim().slice(0, 120)
        : undefined;
    const previousSnapshot = sanitizeCourseSnapshot(rawWs.previousSnapshot, nowIso);

    const entry: CourseProjectWorkspace = {
      courseId,
      courseSlug,
      projectFolder,
      files,
      activeFilePath,
      previewEntryPath,
      useTailwind,
      lastLessonId,
      previousSnapshot,
      updatedAt: nowIso,
    };

    if (!store.courseWorkspaces) store.courseWorkspaces = {};
    const userWorkspaces = store.courseWorkspaces[user.id] ?? [];
    const existingIdx = userWorkspaces.findIndex((w) => w.courseSlug === courseSlug);
    if (existingIdx >= 0) userWorkspaces[existingIdx] = entry;
    else userWorkspaces.push(entry);
    store.courseWorkspaces[user.id] = userWorkspaces;
    await saveStoreAsync(store);

    if (isConvexAuthConfigured()) {
      const convexServer = getConvexAuthNextServer();
      if (convexServer) {
        await convexServer
          .fetchAuthMutation(api.courseWorkspaces.saveMyWorkspace, {
            courseId,
            courseSlug,
            projectFolder,
            files,
            activeFilePath,
            previewEntryPath,
            useTailwind,
            lastLessonId,
            previousSnapshot,
          })
          .catch(() => null);
      }
    }

    return NextResponse.json({
      message: 'Dossier projet sauvegardé.',
      workspace: entry,
      state: serializeClientState(store, user),
    });
  }

  return NextResponse.json({ error: 'Action lab non reconnue.' }, { status: 400 });
}
