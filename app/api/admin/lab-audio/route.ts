import { NextRequest, NextResponse } from 'next/server';
import { isStaffRole } from '@/lib/core/rbac';
import {
  detectAudioFormat,
  MAX_LAB_AUDIO_BYTES,
  saveLabAudioFile,
} from '@/lib/server/lab-audio-storage';
import { verifySameOriginRequest } from '@/lib/server/security';
import { getSessionUser } from '@/lib/server/session';
import { loadStoreAsync } from '@/lib/server/store';

export async function POST(req: NextRequest) {
  if (!verifySameOriginRequest(req)) {
    return NextResponse.json({ error: 'Origine de requête invalide.' }, { status: 403 });
  }

  const store = await loadStoreAsync();
  const user = await getSessionUser(store);
  if (!user || !isStaffRole(user.role)) {
    return NextResponse.json({ error: 'Accès réservé à l’équipe pédagogique.' }, { status: 403 });
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json({ error: 'Formulaire multipart invalide.' }, { status: 400 });
  }

  const entry = formData.get('file');
  if (!(entry instanceof File)) {
    return NextResponse.json({ error: 'Aucun fichier audio fourni.' }, { status: 400 });
  }

  if (entry.size === 0) {
    return NextResponse.json({ error: 'Le fichier audio est vide.' }, { status: 400 });
  }

  if (entry.size > MAX_LAB_AUDIO_BYTES) {
    return NextResponse.json(
      { error: 'La note vocale dépasse la taille maximale autorisée (10 Mo).' },
      { status: 413 }
    );
  }

  const arrayBuffer = await entry.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  const format = detectAudioFormat(buffer, entry.name || 'note.webm', entry.type || '');
  if (!format) {
    return NextResponse.json(
      { error: 'Format audio non pris en charge (WebM, MP4/M4A, OGG, MP3, WAV).' },
      { status: 400 }
    );
  }

  const saved = await saveLabAudioFile({ buffer, format });
  return NextResponse.json({
    audioUrl: `/api/lab/audio/${saved.storedName}`,
    filename: saved.storedName,
    contentType: saved.contentType,
    size: saved.size,
  });
}
