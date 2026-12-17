import { NextRequest, NextResponse } from 'next/server';
import { isStaffRole } from '@/lib/core/rbac';
import { loadStoreAsync, saveStoreAsync } from '@/lib/server/store';
import { verifySameOriginRequest } from '@/lib/server/security';
import { getSessionUser } from '@/lib/server/session';
import {
  MAX_RESOURCE_SIZE_BYTES,
  saveUploadedResource,
} from '@/lib/server/resource-storage';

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
      { error: 'Aucun fichier support reçu.' },
      { status: 400 }
    );
  }

  if (entry.size === 0) {
    return NextResponse.json(
      { error: 'Le fichier support est vide.' },
      { status: 400 }
    );
  }

  if (entry.size > MAX_RESOURCE_SIZE_BYTES) {
    return NextResponse.json(
      { error: 'Le fichier dépasse la taille maximale autorisée (50 Mo).' },
      { status: 413 }
    );
  }

  try {
    const arrayBuffer = await entry.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const saved = await saveUploadedResource({
      buffer,
      originalName: entry.name || 'support-learnity.pdf',
      mimeType: entry.type || 'application/octet-stream',
    });

    store.auditLogs.unshift({
      id: `audit_${Date.now()}`,
      actor: sessionUser.name,
      action: 'Upload support',
      target: `${saved.fileName} (${saved.type.toUpperCase()} · ${saved.storage})`,
      date: "Aujourd'hui",
    });
    await saveStoreAsync(store);

    return NextResponse.json(saved, { status: 201 });
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : 'Impossible de téléverser ce support.';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
