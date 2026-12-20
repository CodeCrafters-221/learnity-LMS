import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  ALLOWED_CODE_EXTENSIONS,
  formatResourceSize,
  type ResourceKind,
} from '@/lib/core/resource';
export const MAX_RESOURCE_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB

const PRIMARY_UPLOAD_DIR = path.resolve(process.cwd(), 'uploads', 'resources');
const FALLBACK_UPLOAD_DIR = path.resolve('/tmp', 'learnity-uploads', 'resources');

const SAFE_FILENAME_RE = /^[a-zA-Z0-9._-]+$/;

export interface DetectedResourceFormat {
  ext: string;
  contentType: string;
  type: ResourceKind;
}

function getContentTypeForExtension(ext: string): string | null {
  if (ext === '.pdf') return 'application/pdf';
  if (ext === '.zip') return 'application/zip';
  if ((ALLOWED_CODE_EXTENSIONS as readonly string[]).includes(ext)) {
    return 'text/plain; charset=utf-8';
  }
  return null;
}

/**
 * Verifies uploaded PDF, ZIP, or plain-text source code files using magic bytes
 * or UTF-8/text verification (blocking disguised binary payloads).
 */
export function detectResourceFormat(
  buffer: Buffer,
  originalName: string,
  mimeType: string
): DetectedResourceFormat | null {
  if (buffer.length === 0) return null;

  const lowerExt = path.extname(originalName).toLowerCase();
  const lowerMime = mimeType.toLowerCase().split(';')[0].trim();

  // PDF: "%PDF-"
  if (
    (lowerExt === '.pdf' || lowerMime === 'application/pdf') &&
    buffer.length >= 5 &&
    buffer.subarray(0, 5).toString('ascii') === '%PDF-'
  ) {
    return { ext: '.pdf', contentType: 'application/pdf', type: 'pdf' };
  }

  // ZIP: PK\x03\x04 or empty PK\x05\x06
  const isZipHeader =
    buffer.length >= 4 &&
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    ((buffer[2] === 0x03 && buffer[3] === 0x04) ||
      (buffer[2] === 0x05 && buffer[3] === 0x06));
  if (
    isZipHeader &&
    (lowerExt === '.zip' ||
      lowerMime === 'application/zip' ||
      lowerMime === 'application/x-zip-compressed')
  ) {
    return { ext: '.zip', contentType: 'application/zip', type: 'zip' };
  }

  // Source code file (strict extension allowlist + no NUL binary bytes)
  if ((ALLOWED_CODE_EXTENSIONS as readonly string[]).includes(lowerExt)) {
    if (buffer.includes(0)) {
      return null;
    }
    return {
      ext: lowerExt,
      contentType: 'text/plain; charset=utf-8',
      type: 'code',
    };
  }

  return null;
}

function sanitizeDisplayFileName(originalName: string, ext: string): string {
  const base = path
    .basename(originalName, path.extname(originalName))
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);

  return `${base || 'support-learnity'}${ext}`;
}

async function ensureDirWritable(dirPath: string): Promise<boolean> {
  try {
    await fs.promises.mkdir(dirPath, { recursive: true });
    await fs.promises.access(dirPath, fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

export async function saveUploadedResource(params: {
  buffer: Buffer;
  originalName: string;
  mimeType: string;
}): Promise<{
  fileUrl: string;
  fileName: string;
  type: ResourceKind;
  sizeLabel: string;
  sizeBytes: number;
  storage: 'local';
}> {
  const format = detectResourceFormat(params.buffer, params.originalName, params.mimeType);
  if (!format) {
    throw new Error(
      'Format non pris en charge. Importe un fichier PDF, une archive ZIP ou un fichier de code source valide.'
    );
  }

  const displayFileName = sanitizeDisplayFileName(params.originalName, format.ext);
  const storedFileName = `res_${Date.now()}_${crypto.randomUUID().slice(0, 8)}${format.ext}`;
  const sizeLabel = formatResourceSize(params.buffer.length);

  const baseDir = (await ensureDirWritable(PRIMARY_UPLOAD_DIR))
    ? PRIMARY_UPLOAD_DIR
    : FALLBACK_UPLOAD_DIR;
  await fs.promises.mkdir(baseDir, { recursive: true });

  const resolvedPath = path.resolve(baseDir, storedFileName);
  if (!resolvedPath.startsWith(baseDir + path.sep)) {
    throw new Error('Chemin de stockage invalide.');
  }

  await fs.promises.writeFile(resolvedPath, params.buffer);

  return {
    fileUrl: `/api/resources/files/${storedFileName}`,
    fileName: displayFileName,
    type: format.type,
    sizeLabel,
    sizeBytes: params.buffer.length,
    storage: 'local',
  };
}

export async function resolveLocalResourceFile(
  rawFileName: string
): Promise<{ filePath: string; size: number; contentType: string } | null> {
  const fileName = rawFileName.trim();
  if (!SAFE_FILENAME_RE.test(fileName)) return null;

  const ext = path.extname(fileName).toLowerCase();
  const contentType = getContentTypeForExtension(ext);
  if (!contentType) return null;

  for (const baseDir of [PRIMARY_UPLOAD_DIR, FALLBACK_UPLOAD_DIR]) {
    const resolvedPath = path.resolve(baseDir, fileName);
    if (!resolvedPath.startsWith(baseDir + path.sep)) {
      continue;
    }
    try {
      const stat = await fs.promises.stat(/*turbopackIgnore: true*/ resolvedPath);
      if (stat.isFile()) {
        return {
          filePath: resolvedPath,
          size: stat.size,
          contentType,
        };
      }
    } catch {
      // Check fallback directory
    }
  }

  return null;
}
