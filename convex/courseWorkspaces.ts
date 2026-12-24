import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import { throwAppError } from './lib/errors';
import { getOptionalAuthUser, requireAuthUser } from './lib/rbac';
import {
  courseWorkspaceFileValidator,
  courseWorkspaceSnapshotValidator,
} from './schema';
import {
  MAX_WORKSPACE_FILES,
  MAX_WORKSPACE_FILE_CHARS,
  detectLanguageFromPath,
  normalizeWorkspaceFilePath,
} from '../lib/core/lesson-workspace';

const courseWorkspaceDocValidator = v.object({
  _id: v.id('courseWorkspaces'),
  _creationTime: v.number(),
  userId: v.id('users'),
  courseId: v.string(),
  courseSlug: v.string(),
  projectFolder: v.string(),
  files: v.array(courseWorkspaceFileValidator),
  activeFilePath: v.string(),
  previewEntryPath: v.string(),
  useTailwind: v.boolean(),
  lastLessonId: v.optional(v.string()),
  previousSnapshot: v.optional(
    v.union(courseWorkspaceSnapshotValidator, v.null())
  ),
  version: v.optional(v.number()),
  updatedAt: v.number(),
});

function sanitizeIncomingFiles(
  files: {
    path: string;
    language: 'html' | 'css' | 'javascript' | 'typescript' | 'jsx' | 'tsx' | 'json';
    content: string;
    updatedAt: string;
  }[],
  nowIso: string
) {
  if (files.length === 0) {
    throwAppError(
      'VALIDATION_ERROR',
      'Le dossier projet doit contenir au moins un fichier.'
    );
  }
  if (files.length > MAX_WORKSPACE_FILES) {
    throwAppError(
      'VALIDATION_ERROR',
      `Maximum ${MAX_WORKSPACE_FILES} fichiers autorisés par projet.`
    );
  }

  const seen = new Set<string>();
  return files.map((file) => {
    const cleanPath = normalizeWorkspaceFilePath(file.path, file.language);
    if (!cleanPath) {
      throwAppError(
        'VALIDATION_ERROR',
        `Chemin de fichier invalide : ${file.path}`
      );
    }
    const lower = cleanPath.toLowerCase();
    if (seen.has(lower)) {
      throwAppError(
        'VALIDATION_ERROR',
        `Fichier en doublon détecté : ${cleanPath}`
      );
    }
    seen.add(lower);

    return {
      path: cleanPath,
      language: detectLanguageFromPath(cleanPath),
      content: file.content.slice(0, MAX_WORKSPACE_FILE_CHARS),
      updatedAt: file.updatedAt || nowIso,
    };
  });
}

export const listMyWorkspaces = query({
  args: {},
  returns: v.array(courseWorkspaceDocValidator),
  handler: async (ctx) => {
    const auth = await getOptionalAuthUser(ctx);
    if (!auth) {
      return [];
    }

    return await ctx.db
      .query('courseWorkspaces')
      .withIndex('by_user', (q) => q.eq('userId', auth.appUser._id))
      .take(100);
  },
});

export const getMyWorkspaceByCourse = query({
  args: {
    courseSlug: v.string(),
  },
  returns: v.union(courseWorkspaceDocValidator, v.null()),
  handler: async (ctx, args) => {
    const auth = await getOptionalAuthUser(ctx);
    if (!auth) {
      return null;
    }

    return await ctx.db
      .query('courseWorkspaces')
      .withIndex('by_user_course', (q) =>
        q.eq('userId', auth.appUser._id).eq('courseSlug', args.courseSlug)
      )
      .unique();
  },
});

export const saveMyWorkspace = mutation({
  args: {
    courseId: v.string(),
    courseSlug: v.string(),
    projectFolder: v.string(),
    files: v.array(courseWorkspaceFileValidator),
    activeFilePath: v.string(),
    previewEntryPath: v.string(),
    useTailwind: v.boolean(),
    lastLessonId: v.optional(v.string()),
    previousSnapshot: v.optional(
      v.union(courseWorkspaceSnapshotValidator, v.null())
    ),
    expectedVersion: v.optional(v.number()),
    forceOverwrite: v.optional(v.boolean()),
  },
  returns: v.object({
    id: v.id('courseWorkspaces'),
    version: v.number(),
    updatedAt: v.number(),
    conflict: v.boolean(),
    serverWorkspace: v.optional(courseWorkspaceDocValidator),
  }),
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const now = Date.now();
    const nowIso = new Date(now).toISOString();

    const courseSlug = args.courseSlug.trim().slice(0, 120);
    if (!courseSlug) {
      throwAppError('VALIDATION_ERROR', 'courseSlug requis.');
    }

    const sanitizedFiles = sanitizeIncomingFiles(args.files, nowIso);
    const sanitizedSnapshot = args.previousSnapshot
      ? {
          label: args.previousSnapshot.label.slice(0, 140),
          createdAt: args.previousSnapshot.createdAt || nowIso,
          files: sanitizeIncomingFiles(args.previousSnapshot.files, nowIso),
        }
      : null;

    const activeFilePath =
      sanitizedFiles.find((f) => f.path === args.activeFilePath)?.path ??
      sanitizedFiles[0].path;
    const htmlFiles = sanitizedFiles.filter((f) => f.language === 'html');
    const previewEntryPath =
      htmlFiles.find((f) => f.path === args.previewEntryPath)?.path ??
      htmlFiles.find((f) => f.path === 'index.html')?.path ??
      htmlFiles[0]?.path ??
      'index.html';

    const existing = await ctx.db
      .query('courseWorkspaces')
      .withIndex('by_user_course', (q) =>
        q.eq('userId', auth.appUser._id).eq('courseSlug', courseSlug)
      )
      .unique();

    if (existing) {
      const currentVersion = existing.version ?? 0;
      if (
        !args.forceOverwrite &&
        args.expectedVersion !== undefined &&
        currentVersion > args.expectedVersion
      ) {
        return {
          id: existing._id,
          version: currentVersion,
          updatedAt: existing.updatedAt,
          conflict: true,
          serverWorkspace: existing,
        };
      }

      const nextVersion = currentVersion + 1;
      await ctx.db.patch('courseWorkspaces', existing._id, {
        courseId: args.courseId.slice(0, 120),
        projectFolder: args.projectFolder.trim().slice(0, 48) || courseSlug,
        files: sanitizedFiles,
        activeFilePath,
        previewEntryPath,
        useTailwind: args.useTailwind,
        lastLessonId: args.lastLessonId?.slice(0, 120),
        previousSnapshot: sanitizedSnapshot,
        version: nextVersion,
        updatedAt: now,
      });
      return {
        id: existing._id,
        version: nextVersion,
        updatedAt: now,
        conflict: false,
      };
    }

    const insertedId = await ctx.db.insert('courseWorkspaces', {
      userId: auth.appUser._id,
      courseId: args.courseId.slice(0, 120),
      courseSlug,
      projectFolder: args.projectFolder.trim().slice(0, 48) || courseSlug,
      files: sanitizedFiles,
      activeFilePath,
      previewEntryPath,
      useTailwind: args.useTailwind,
      lastLessonId: args.lastLessonId?.slice(0, 120),
      previousSnapshot: sanitizedSnapshot,
      version: 1,
      updatedAt: now,
    });
    return {
      id: insertedId,
      version: 1,
      updatedAt: now,
      conflict: false,
    };
  },
});
