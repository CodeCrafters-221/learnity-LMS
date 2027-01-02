import fs from 'node:fs';
import { Readable } from 'node:stream';
import { NextRequest, NextResponse } from 'next/server';
import { resolveLabAudioFile } from '@/lib/server/lab-audio-storage';
import { getSessionUser } from '@/lib/server/session';
import { loadStoreAsync } from '@/lib/server/store';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ filename: string }> }
) {
  const store = await loadStoreAsync();
  const sessionUser = await getSessionUser(store);
  if (!sessionUser) {
    return NextResponse.json({ error: 'Authentification requise.' }, { status: 401 });
  }

  const { filename } = await context.params;
  const resolved = await resolveLabAudioFile(filename);
  if (!resolved) {
    return NextResponse.json({ error: 'Audio introuvable.' }, { status: 404 });
  }

  const rangeHeader = req.headers.get('range');
  if (rangeHeader && rangeHeader.startsWith('bytes=')) {
    const parts = rangeHeader.slice('bytes='.length).split('-');
    const start = Number.parseInt(parts[0] || '0', 10);
    const end = parts[1]
      ? Number.parseInt(parts[1], 10)
      : resolved.size - 1;

    if (
      Number.isNaN(start) ||
      Number.isNaN(end) ||
      start < 0 ||
      end >= resolved.size ||
      start > end
    ) {
      return new NextResponse(null, {
        status: 416,
        headers: {
          'Content-Range': `bytes */${resolved.size}`,
        },
      });
    }

    const chunkSize = end - start + 1;
    const nodeStream = fs.createReadStream(resolved.filePath, { start, end });
    const webStream = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>;

    return new NextResponse(webStream, {
      status: 206,
      headers: {
        'Content-Type': resolved.contentType,
        'Content-Length': String(chunkSize),
        'Content-Range': `bytes ${start}-${end}/${resolved.size}`,
        'Accept-Ranges': 'bytes',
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
      'Content-Type': resolved.contentType,
      'Content-Length': String(resolved.size),
      'Accept-Ranges': 'bytes',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, max-age=3600',
    },
  });
}
