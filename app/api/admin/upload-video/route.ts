import { NextRequest, NextResponse } from 'next/server';
import { isStaffRole } from '@/lib/core/rbac';
import { loadStoreAsync, saveStoreAsync } from '@/lib/server/store';
import { verifySameOriginRequest } from '@/lib/server/security';
import { getSessionUser } from '@/lib/server/session';
import {
  MAX_VIDEO_SIZE_BYTES,
  saveUploadedVideo,
} from '@/lib/server/video-storage';

export async function POST(req: NextRequest) {
  if (!verifySameOriginRequest(req)) {
    return NextResponse.json(
      { error: 'Origine de requête non autorisée.' },
      { status: 403 }
    );
  }

  const store = await loadStoreAsync();
  const sessionUser = await getSessionUser(store);

  if (!sessionUser || !isStaffRole(sessionUser.role)) {
    return NextResponse.json(
      { error: 'Accès réservé aux administrateurs.' },
      { status: sessionUser ? 403 : 401 }
    );
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json(
      { error: 'Formulaire multipart invalide ou fichier trop volumineux.' },
      { status: 400 }
    );
  }

  const entry = formData.get('file');
  if (!(entry instanceof File)) {
    return NextResponse.json(
      { error: 'Aucun fichier vidéo reçu.' },
      { status: 400 }
    );
  }

  if (entry.size === 0) {
    return NextResponse.json(
      { error: 'Le fichier vidéo est vide.' },
      { status: 400 }
    );
  }

  if (entry.size > MAX_VIDEO_SIZE_BYTES) {
    return NextResponse.json(
      { error: 'La vidéo dépasse la taille maximale autorisée (100 Mo).' },
      { status: 413 }
    );
  }

  try {
    const arrayBuffer = await entry.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const saved = await saveUploadedVideo({
      buffer,
      originalName: entry.name || 'video-lecon.mp4',
      mimeType: entry.type || 'video/mp4',
    });

    store.auditLogs.unshift({
      id: `audit_${Date.now()}`,
      actor: sessionUser.name,
      action: 'Upload vidéo',
      target: `${saved.fileName} (${saved.storage})`,
      date: "Aujourd'hui",
    });
    await saveStoreAsync(store);

    return NextResponse.json(saved, { status: 201 });
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : 'Impossible de téléverser cette vidéo.';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
