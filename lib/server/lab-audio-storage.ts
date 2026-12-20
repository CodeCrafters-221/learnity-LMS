import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const MAX_LAB_AUDIO_BYTES = 10 * 1024 * 1024; // 10 MB

const PRIMARY_AUDIO_DIR = path.resolve(process.cwd(), 'uploads', 'lab-audio');
const FALLBACK_AUDIO_DIR = path.resolve('/tmp', 'learnity-uploads', 'lab-audio');
const SAFE_FILENAME_RE = /^[a-zA-Z0-9._-]+$/;

const EXT_TO_CONTENT_TYPE: Record<string, string> = {
  '.webm': 'audio/webm',
  '.ogg': 'audio/ogg',
  '.mp3': 'audio/mpeg',
  '.mp4': 'audio/mp4',
  '.m4a': 'audio/mp4',
  '.wav': 'audio/wav',
};

export interface DetectedAudioFormat {
  ext: string;
  contentType: string;
}

/**
 * Validates audio payloads using magic bytes and safe extensions/MIME types.
 */
export function detectAudioFormat(
  buffer: Buffer,
  originalName: string,
  mimeType: string
): DetectedAudioFormat | null {
  if (buffer.length < 12) return null;

  const lowerExt = path.extname(originalName).toLowerCase();
  const lowerMime = mimeType.toLowerCase().split(';')[0].trim();

  // WebM / Matroska: 1A 45 DF A3
  if (
    buffer[0] === 0x1a &&
    buffer[1] === 0x45 &&
    buffer[2] === 0xdf &&
    buffer[3] === 0xa3
  ) {
    return { ext: '.webm', contentType: 'audio/webm' };
  }

  // OGG: "OggS"
  if (buffer.subarray(0, 4).toString('ascii') === 'OggS') {
    return { ext: '.ogg', contentType: 'audio/ogg' };
  }

  // WAV: "RIFF"...."WAVE"
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WAVE'
  ) {
    return { ext: '.wav', contentType: 'audio/wav' };
  }

  // MP4 / M4A: "ftyp" at offset 4
  if (buffer.subarray(4, 8).toString('ascii') === 'ftyp') {
    const ext = lowerExt === '.m4a' ? '.m4a' : '.mp4';
    return { ext, contentType: 'audio/mp4' };
  }

  // MP3: "ID3" or frame sync 0xFF 0xE0+
  if (
    buffer.subarray(0, 3).toString('ascii') === 'ID3' ||
    (buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0)
  ) {
    return { ext: '.mp3', contentType: 'audio/mpeg' };
  }

  // Fallback check if caller declared valid audio MIME + ext
  if (lowerExt in EXT_TO_CONTENT_TYPE && lowerMime.startsWith('audio/')) {
    return { ext: lowerExt, contentType: EXT_TO_CONTENT_TYPE[lowerExt] };
  }

  return null;
}

function getWritableAudioDir(): string {
  for (const dir of [PRIMARY_AUDIO_DIR, FALLBACK_AUDIO_DIR]) {
    try {
      fs.mkdirSync(dir, { recursive: true });
      fs.accessSync(dir, fs.constants.W_OK);
      return dir;
    } catch {
      // Try next dir
    }
  }
  throw new Error('Aucun répertoire accessible pour enregistrer le fichier audio.');
}

export async function saveLabAudioFile(params: {
  buffer: Buffer;
  format: DetectedAudioFormat;
}): Promise<{ storedName: string; size: number; contentType: string }> {
  const dir = getWritableAudioDir();
  const id = crypto.randomBytes(12).toString('hex');
  const storedName = `step_${Date.now()}_${id}${params.format.ext}`;
  const destPath = path.join(dir, storedName);

  await fs.promises.writeFile(destPath, params.buffer);
  return {
    storedName,
    size: params.buffer.length,
    contentType: params.format.contentType,
  };
}

export async function resolveLabAudioFile(
  filename: string
): Promise<{ filePath: string; size: number; contentType: string } | null> {
  if (!filename || !SAFE_FILENAME_RE.test(filename) || filename.includes('..')) {
    return null;
  }
  const ext = path.extname(filename).toLowerCase();
  const contentType = EXT_TO_CONTENT_TYPE[ext];
  if (!contentType) return null;

  for (const dir of [PRIMARY_AUDIO_DIR, FALLBACK_AUDIO_DIR]) {
    const candidate = path.resolve(dir, filename);
    if (!candidate.startsWith(dir + path.sep)) continue;
    try {
      const stat = await fs.promises.stat(/*turbopackIgnore: true*/ candidate);
      if (stat.isFile()) {
        return { filePath: candidate, size: stat.size, contentType };
      }
    } catch {
      // Try fallback dir
    }
  }

  return null;
}
