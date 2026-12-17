import { NextRequest, NextResponse } from 'next/server';
import { isConvexAuthConfigured } from '@/lib/convex/config';
import type {
  CodeLanguage,
  ProjectSubmission,
  StudentPortfolioProfile,
  WorkspaceFiles,
} from '@/lib/core/lab-types';
import { verifySameOriginRequest } from '@/lib/server/security';
import {
  ensureDemoLearner,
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
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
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
  if (!sessionUser && isConvexAuthConfigured()) {
    return NextResponse.json({ error: 'Authentification requise.' }, { status: 401 });
  }
  const user = ensureDemoLearner(store, sessionUser);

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

    await saveStoreAsync(store);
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
    await saveStoreAsync(store);
    return NextResponse.json({
      message: 'Environnement réinitialisé.',
      state: serializeClientState(store, user),
    });
  }

  if (action === 'save_project') {
    const projectSlug = typeof body.projectSlug === 'string' ? body.projectSlug : '';
    const project = store.guidedProjects.find((p) => p.slug === projectSlug);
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
      if (publishToPortfolio && !existing.publishedAt) {
        existing.publishedAt = nowIso;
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
      updatedAt: new Date().toISOString(),
    };

    store.portfolioProfiles[user.id] = updated;
    await saveStoreAsync(store);

    return NextResponse.json({
      message: 'Portfolio mis à jour.',
      state: serializeClientState(store, user),
    });
  }

  return NextResponse.json({ error: 'Action lab non reconnue.' }, { status: 400 });
}
