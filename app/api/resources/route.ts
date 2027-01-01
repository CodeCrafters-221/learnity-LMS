import fs from 'node:fs';
import { Readable } from 'node:stream';
import { NextRequest, NextResponse } from 'next/server';
import { getAccess } from '@/lib/core/access';
import { isStaffRole } from '@/lib/core/rbac';
import { validateResourceUrl } from '@/lib/core/resource';
import { canAccessUnchk } from '@/lib/core/unchk-access';
import { hydrateUserSubscriptionsFromConvex } from '@/lib/server/convex-sync';
import { hydrateStoreCoursesFromConvex } from '@/lib/server/course-catalog-sync';
import { loadStoreAsync } from '@/lib/server/store';
import { getSessionUser } from '@/lib/server/session';
import { resolveLocalResourceFile } from '@/lib/server/resource-storage';

function sanitizeDownloadName(raw: string, fallback: string): string {
  const cleaned = raw
    .replace(/\.[^.]+$/, '')
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${cleaned || fallback}.md`;
}

export async function GET(req: NextRequest) {
  const store = await loadStoreAsync();
  const user = await getSessionUser(store);

  const allowUnchk = canAccessUnchk(user);
  await hydrateStoreCoursesFromConvex(store, {
    isStaff: isStaffRole(user?.role),
    canAccessUnchk: allowUnchk,
  });
  await hydrateUserSubscriptionsFromConvex(store, user);

  const courseId = req.nextUrl.searchParams.get('courseId')?.trim() ?? '';
  const lessonId = req.nextUrl.searchParams.get('lessonId')?.trim() ?? '';
  const resourceId = req.nextUrl.searchParams.get('resourceId')?.trim() ?? '';
  const ueCode = req.nextUrl.searchParams.get('ueCode')?.trim().toUpperCase() ?? '';

  const allCourses = allowUnchk
    ? [...store.courses, ...store.renforcementCourses]
    : [...store.courses];
  const course = courseId
    ? allCourses.find((c) => c.id === courseId)
    : ueCode
      ? allCourses.find((c) => c.ueCode?.toUpperCase() === ueCode)
      : undefined;

  if (!course) {
    return NextResponse.json({ error: 'Cours ou UE introuvable.' }, { status: 404 });
  }

  const access = getAccess(user, store.entitlements, course);
  if (!access.canDownloadResources) {
    return NextResponse.json(
      { error: 'Téléchargement réservé aux membres disposant d’un accès actif.' },
      { status: 403 }
    );
  }

  if (lessonId) {
    const lesson = course.chapters.flatMap((ch) => ch.lessons).find((l) => l.id === lessonId);
    if (!lesson) {
      return NextResponse.json({ error: 'Leçon introuvable.' }, { status: 404 });
    }
    const resource = resourceId
      ? lesson.resources?.find((r) => r.id === resourceId)
      : lesson.resources?.[0];

    if (resource?.fileUrl) {
      const safeFileUrl = validateResourceUrl(resource.fileUrl);
      if (safeFileUrl?.startsWith('/api/resources/files/')) {
        const storedName = safeFileUrl.slice('/api/resources/files/'.length);
        const resolved = await resolveLocalResourceFile(storedName);
        if (resolved) {
          const attachmentName = (resource.fileName || storedName).replace(/["\r\n/\\]/g, '_');
          const nodeStream = fs.createReadStream(resolved.filePath);
          const webStream = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>;
          return new NextResponse(webStream, {
            status: 200,
            headers: {
              'Content-Type': resolved.contentType,
              'Content-Length': String(resolved.size),
              'Content-Disposition': `attachment; filename="${attachmentName}"`,
              'X-Content-Type-Options': 'nosniff',
              'Cache-Control': 'private, max-age=3600',
            },
          });
        }
      } else if (safeFileUrl) {
        return NextResponse.redirect(safeFileUrl);
      }
    }

    const lines: string[] = [
      `# ${course.title} — ${lesson.title}`,
      '',
      `- Domaine : ${course.domain} (${course.technology})`,
      `- Niveau : ${course.level} · Durée : ${lesson.duration}`,
      resource ? `- Support : ${resource.title} (${resource.size})` : '',
      '',
      '## Résumé de la leçon',
      lesson.summary,
      '',
    ];

    if (lesson.keyTakeaway) {
      lines.push('## À retenir', lesson.keyTakeaway, '');
    }

    if (lesson.codeSnippet) {
      lines.push(
        `## Exemple de code (${lesson.codeLanguage ?? 'code'})`,
        '```' + (lesson.codeLanguage ?? ''),
        lesson.codeSnippet,
        '```',
        ''
      );
    }

    if (lesson.exercise) {
      lines.push(
        '## Exercice guidé',
        lesson.exercise.prompt,
        '',
        `Indice : ${lesson.exercise.hint}`,
        '',
        '### Solution proposée',
        '```' + (lesson.codeLanguage ?? ''),
        lesson.exercise.solutionCode,
        '```',
        ''
      );
    }

    const fileName = sanitizeDownloadName(
      resource?.fileName ?? lesson.title,
      `support-${lesson.id}`
    );

    return new NextResponse(lines.filter((l) => l !== undefined).join('\n'), {
      status: 200,
      headers: {
        'Content-Type': 'text/markdown; charset=utf-8',
        'Content-Disposition': `attachment; filename="${fileName}"`,
        'Cache-Control': 'no-store',
      },
    });
  }

  // Full UE study sheet download
  const ue = ueCode
    ? store.ueDirectory.find((u) => u.code.toUpperCase() === ueCode)
    : undefined;
  const probableQs = ueCode
    ? store.probableQuestions.filter((q) => q.ueCode.toUpperCase() === ueCode)
    : [];
  const flashcards = ueCode
    ? store.flashcards.filter((f) => f.ueCode.toUpperCase() === ueCode)
    : [];

  const lines: string[] = [
    `# Fiche de révision ${ue ? `${ue.code} — ${ue.title}` : course.title}`,
    '',
    ue
      ? `- Université : ${ue.university} · Filière : ${ue.filiere} · ${ue.level} ${ue.semester} (${ue.credits} crédits)`
      : `- Domaine : ${course.domain}`,
    '',
    '## Programme de révision',
    ...course.chapters.flatMap((ch) => [
      `### ${ch.order}. ${ch.title}`,
      ...ch.lessons.map((l) => `- ${l.title} (${l.duration}) : ${l.summary}`),
      '',
    ]),
  ];

  if (probableQs.length > 0) {
    lines.push('## Questions probables d’examen', '');
    probableQs.forEach((pq, idx) => {
      lines.push(`**Q${idx + 1}. ${pq.question}**`, `Réponse type : ${pq.modelAnswer}`, '');
    });
  }

  if (flashcards.length > 0) {
    lines.push('## Flashcards clés', '');
    flashcards.forEach((fc) => {
      lines.push(`- **${fc.front}** → ${fc.back}`);
    });
  }

  const fileName = sanitizeDownloadName(
    ue ? `fiche-revision-${ue.code}` : course.slug,
    'fiche-learnity'
  );

  return new NextResponse(lines.join('\n'), {
    status: 200,
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      'Content-Disposition': `attachment; filename="${fileName}"`,
      'Cache-Control': 'no-store',
    },
  });
}
