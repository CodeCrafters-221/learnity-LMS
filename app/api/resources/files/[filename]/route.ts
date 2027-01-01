import fs from 'node:fs';
import { Readable } from 'node:stream';
import { NextRequest, NextResponse } from 'next/server';
import { getAccess } from '@/lib/core/access';
import { isStaffRole } from '@/lib/core/rbac';
import { canAccessUnchk } from '@/lib/core/unchk-access';
import { hydrateUserSubscriptionsFromConvex } from '@/lib/server/convex-sync';
import { hydrateStoreCoursesFromConvex } from '@/lib/server/course-catalog-sync';
import { loadStoreAsync } from '@/lib/server/store';
import { getSessionUser } from '@/lib/server/session';
import { resolveLocalResourceFile } from '@/lib/server/resource-storage';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ filename: string }> }
) {
  const { filename } = await context.params;
  const store = await loadStoreAsync();
  const user = await getSessionUser(store);

  if (!user) {
    return NextResponse.json(
      { error: 'Authentification requise.' },
      { status: 401 }
    );
  }

  const isStaff = isStaffRole(user.role);
  const allowUnchk = canAccessUnchk(user);

  await Promise.all([
    hydrateStoreCoursesFromConvex(store, {
      isStaff,
      canAccessUnchk: allowUnchk,
    }),
    hydrateUserSubscriptionsFromConvex(store, user),
  ]);

  let downloadName = filename;
  let matched = isStaff;
  let allowed = isStaff;

  const targetPath = `/api/resources/files/${filename}`;
  const visibleCourses = allowUnchk
    ? [...store.courses, ...store.renforcementCourses]
    : [...store.courses];

  for (const course of visibleCourses) {
    const access = getAccess(user, store.entitlements, course);
    for (const ch of course.chapters) {
      for (const lesson of ch.lessons) {
        const matchedResource = lesson.resources?.find((r) => r.fileUrl === targetPath);
        if (matchedResource) {
          matched = true;
          downloadName = matchedResource.fileName || filename;
          if (access.canDownloadResources) {
            allowed = true;
          }
          break;
        }
      }
      if (allowed) break;
    }
    if (allowed) break;
  }

  if (!matched) {
    return NextResponse.json({ error: 'Support introuvable.' }, { status: 404 });
  }

  if (!allowed) {
    return NextResponse.json(
      { error: 'Téléchargement réservé aux membres disposant d’un accès actif.' },
      { status: 403 }
    );
  }

  const resolved = await resolveLocalResourceFile(filename);

  if (!resolved) {
    return NextResponse.json({ error: 'Support introuvable.' }, { status: 404 });
  }

  const safeAttachmentName = downloadName.replace(/["\r\n/\\]/g, '_');
  const nodeStream = fs.createReadStream(resolved.filePath);
  const webStream = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>;

  return new NextResponse(webStream, {
    status: 200,
    headers: {
      'Content-Type': resolved.contentType,
      'Content-Length': String(resolved.size),
      'Content-Disposition': `attachment; filename="${safeAttachmentName}"`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, max-age=3600',
    },
  });
}
