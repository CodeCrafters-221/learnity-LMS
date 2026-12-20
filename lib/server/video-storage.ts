import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
export const MAX_VIDEO_SIZE_BYTES = 100 * 1024 * 1024; // 100 MB

const PRIMARY_UPLOAD_DIR = path.resolve(process.cwd(), 'uploads', 'videos');
const FALLBACK_UPLOAD_DIR = path.resolve('/tmp', 'learnity-uploads', 'videos');

const EXTENSION_TO_MIME: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.ogg': 'video/ogg',
  '.ogv': 'video/ogg',
};

const SAFE_FILENAME_RE = /^[a-zA-Z0-9._-]+$/;

export interface DetectedVideoFormat {
  ext: string;
  contentType: string;
}

/**
 * Verifies the uploaded file matches supported video container magic bytes
 * (MP4/MOV/M4V ISO BMFF `ftyp`, WebM EBML header, or Ogg `OggS`).
 */
export function detectVideoFormat(
  buffer: Buffer,
  originalName: string,
  mimeType: string
): DetectedVideoFormat | null {
  if (buffer.length < 12) return null;

  const lowerExt = path.extname(originalName).toLowerCase();
  const lowerMime = mimeType.toLowerCase().split(';')[0].trim();

  // ISO BMFF (MP4 / MOV / M4V): "ftyp" at offset 4
  const isFtyp = buffer.subarray(4, 8).toString('ascii') === 'ftyp';
  if (isFtyp) {
    if (lowerExt === '.mov' || lowerMime === 'video/quicktime') {
      return { ext: '.mov', contentType: 'video/quicktime' };
    }
    if (lowerExt === '.m4v' || lowerMime === 'video/x-m4v') {
      return { ext: '.m4v', contentType: 'video/mp4' };
    }
    return { ext: '.mp4', contentType: 'video/mp4' };
  }

  // WebM (EBML header 0x1A 0x45 0xDF 0xA3)
  const isEbml =
    buffer[0] === 0x1a &&
    buffer[1] === 0x45 &&
    buffer[2] === 0xdf &&
    buffer[3] === 0xa3;
  if (isEbml && (lowerExt === '.webm' || lowerMime === 'video/webm')) {
    return { ext: '.webm', contentType: 'video/webm' };
  }

  // Ogg Video ("OggS")
  const isOgg = buffer.subarray(0, 4).toString('ascii') === 'OggS';
  if (
    isOgg &&
    (lowerExt === '.ogv' ||
      lowerExt === '.ogg' ||
      lowerMime === 'video/ogg' ||
      lowerMime === 'application/ogg')
  ) {
    return { ext: lowerExt === '.ogg' ? '.ogg' : '.ogv', contentType: 'video/ogg' };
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

  return `${base || 'video-lecon'}${ext}`;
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

export async function saveUploadedVideo(params: {
  buffer: Buffer;
  originalName: string;
  mimeType: string;
}): Promise<{
  videoUrl: string;
  fileName: string;
  sizeBytes: number;
  storage: 'local';
}> {
  const format = detectVideoFormat(params.buffer, params.originalName, params.mimeType);
  if (!format) {
    throw new Error(
      'Format vidéo non pris en charge. Utilise un fichier MP4, WebM, MOV ou OGG valide.'
    );
  }

  const displayFileName = sanitizeDisplayFileName(params.originalName, format.ext);
  const storedFileName = `vid_${Date.now()}_${crypto.randomUUID().slice(0, 8)}${format.ext}`;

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
    videoUrl: `/api/videos/${storedFileName}`,
    fileName: displayFileName,
    sizeBytes: params.buffer.length,
    storage: 'local',
  };
}

export async function resolveLocalVideoFile(
  rawFileName: string
): Promise<{ filePath: string; size: number; contentType: string } | null> {
  const fileName = rawFileName.trim();
  if (!SAFE_FILENAME_RE.test(fileName)) return null;

  const ext = path.extname(fileName).toLowerCase();
  const contentType = EXTENSION_TO_MIME[ext];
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
      // Check next directory
    }
  }

  return null;
}
