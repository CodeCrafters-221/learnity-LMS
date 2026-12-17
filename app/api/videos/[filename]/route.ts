import fs from 'node:fs';
import { Readable } from 'node:stream';
import { NextRequest, NextResponse } from 'next/server';
import { getAccess } from '@/lib/core/access';
import { loadStoreAsync } from '@/lib/server/store';
import { getSessionUser } from '@/lib/server/session';
import { isStaffRole } from '@/lib/core/rbac';
import { resolveLocalVideoFile } from '@/lib/server/video-storage';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ filename: string }> }
) {
  const { filename } = await context.params;
  const resolved = await resolveLocalVideoFile(filename);

  if (!resolved) {
    return NextResponse.json({ error: 'Vidéo introuvable.' }, { status: 404 });
  }

  const store = await loadStoreAsync();
  const user = await getSessionUser(store);

  if (!isStaffRole(user?.role)) {
    const targetPath = `/api/videos/${filename}`;
    let allowed = false;

    const allCourses = [...store.courses, ...store.renforcementCourses];
    for (const course of allCourses) {
      const access = getAccess(user, store.entitlements, course);
      for (const ch of course.chapters) {
        for (const lesson of ch.lessons) {
          if (lesson.videoUrl === targetPath && access.canAccessLesson(lesson)) {
            allowed = true;
            break;
          }
        }
        if (allowed) break;
      }
      if (allowed) break;
    }

    if (!allowed) {
      const matchingReplay = store.liveSessions.find(
        (s) => s.replayUrl === targetPath
      );
      if (matchingReplay) {
        const renfoCourse = store.renforcementCourses[0];
        if (renfoCourse) {
          const renfoAccess = getAccess(user, store.entitlements, renfoCourse);
          allowed = renfoAccess.hasPaidEntitlement;
        }
      }
    }

    if (!allowed) {
      return NextResponse.json(
        { error: 'Accès réservé aux membres autorisés.' },
        { status: 403 }
      );
    }
  }

  const rangeHeader = req.headers.get('range');
  const totalSize = resolved.size;

  if (rangeHeader) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
    if (!match) {
      return new NextResponse(null, {
        status: 416,
        headers: { 'Content-Range': `bytes */${totalSize}` },
      });
    }

    const start = match[1] ? Number(match[1]) : 0;
    const end = match[2]
      ? Math.min(Number(match[2]), totalSize - 1)
      : totalSize - 1;

    if (
      !Number.isInteger(start) ||
      !Number.isInteger(end) ||
      start < 0 ||
      end >= totalSize ||
      start > end
    ) {
      return new NextResponse(null, {
        status: 416,
        headers: { 'Content-Range': `bytes */${totalSize}` },
      });
    }

    const chunkSize = end - start + 1;
    const nodeStream = fs.createReadStream(resolved.filePath, { start, end });
    const webStream = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>;

    return new NextResponse(webStream, {
      status: 206,
      headers: {
        'Content-Range': `bytes ${start}-${end}/${totalSize}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': String(chunkSize),
        'Content-Type': resolved.contentType,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, max-age=3600',
      },
    });
  }

  const nodeStream = fs.createReadStream(resolved.filePath);
  const webStream = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>;

  return new NextResponse(webStream, {
    status: 200,
    headers: {
      'Accept-Ranges': 'bytes',
      'Content-Length': String(totalSize),
      'Content-Type': resolved.contentType,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, max-age=3600',
    },
  });
}
