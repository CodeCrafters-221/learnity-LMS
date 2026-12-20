export type ParsedVideoSource =
  | {
      kind: 'embed';
      provider: 'youtube' | 'vimeo' | 'loom' | 'google_drive';
      embedUrl: string;
      originalUrl: string;
    }
  | {
      kind: 'video';
      src: string;
      originalUrl: string;
    };

const INTERNAL_VIDEO_PATH_RE = /^\/api\/videos\/[a-zA-Z0-9._-]+$/;

/**
 * Validates a video URL (either an internal `/api/videos/<safe-file>` route
 * or an `http:` / `https:` URL). Rejects `javascript:`, `data:`, `#`, and invalid URLs.
 */
export function validateVideoUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  if (INTERNAL_VIDEO_PATH_RE.test(trimmed)) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Parses a validated video URL into either a safe iframe embed (YouTube, Vimeo, Loom)
 * or a direct HTML5 `<video>` stream URL.
 */
export function parseVideoSource(rawUrl: string | undefined | null): ParsedVideoSource | null {
  if (!rawUrl) return null;
  const safeUrl = validateVideoUrl(rawUrl);
  if (!safeUrl) return null;

  if (INTERNAL_VIDEO_PATH_RE.test(safeUrl)) {
    return {
      kind: 'video',
      src: safeUrl,
      originalUrl: safeUrl,
    };
  }

  try {
    const url = new URL(safeUrl);
    const host = url.hostname.toLowerCase().replace(/^www\./, '');

    // YouTube (watch, youtu.be, shorts, live, embed)
    if (
      host === 'youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'youtube-nocookie.com' ||
      host === 'youtu.be'
    ) {
      let videoId: string | null = null;
      if (host === 'youtu.be') {
        videoId = url.pathname.split('/').filter(Boolean)[0] ?? null;
      } else if (url.pathname.startsWith('/embed/')) {
        videoId = url.pathname.split('/')[2] ?? null;
      } else if (url.pathname.startsWith('/shorts/') || url.pathname.startsWith('/live/')) {
        videoId = url.pathname.split('/')[2] ?? null;
      } else {
        videoId = url.searchParams.get('v');
      }

      if (videoId && /^[a-zA-Z0-9_-]{6,20}$/.test(videoId)) {
        return {
          kind: 'embed',
          provider: 'youtube',
          embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}?rel=0`,
          originalUrl: safeUrl,
        };
      }
    }

    // Vimeo
    if (host === 'vimeo.com' || host === 'player.vimeo.com') {
      const parts = url.pathname.split('/').filter(Boolean);
      const vimeoId = parts.find((part) => /^\d{4,15}$/.test(part));
      if (vimeoId) {
        return {
          kind: 'embed',
          provider: 'vimeo',
          embedUrl: `https://player.vimeo.com/video/${vimeoId}`,
          originalUrl: safeUrl,
        };
      }
    }

    // Loom
    if (host === 'loom.com') {
      const parts = url.pathname.split('/').filter(Boolean);
      if ((parts[0] === 'share' || parts[0] === 'embed') && parts[1] && /^[a-zA-Z0-9]{10,48}$/.test(parts[1])) {
        return {
          kind: 'embed',
          provider: 'loom',
          embedUrl: `https://www.loom.com/embed/${parts[1]}`,
          originalUrl: safeUrl,
        };
      }
    }

    // Google Drive (file/d/<id>/view, file/d/<id>/preview, open?id=<id>, uc?id=<id>)
    if (host === 'drive.google.com') {
      const parts = url.pathname.split('/').filter(Boolean);
      let fileId: string | null = null;
      if (parts[0] === 'file' && parts[1] === 'd' && parts[2]) {
        fileId = parts[2];
      } else if (parts[0] === 'open' || parts[0] === 'uc') {
        fileId = url.searchParams.get('id');
      }
      if (fileId && /^[a-zA-Z0-9_-]{10,80}$/.test(fileId)) {
        return {
          kind: 'embed',
          provider: 'google_drive',
          embedUrl: `https://drive.google.com/file/d/${fileId}/preview`,
          originalUrl: safeUrl,
        };
      }
    }

    return {
      kind: 'video',
      src: safeUrl,
      originalUrl: safeUrl,
    };
  } catch {
    return null;
  }
}

export function formatVideoDuration(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) return '';
  const rounded = Math.round(totalSeconds);
  const hours = Math.floor(rounded / 3600);
  const mins = Math.floor((rounded % 3600) / 60);
  const secs = rounded % 60;
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function inferLabelFromVideoUrl(rawUrl: string): string {
  const safeUrl = validateVideoUrl(rawUrl);
  if (!safeUrl) return 'video.mp4';
  if (INTERNAL_VIDEO_PATH_RE.test(safeUrl)) {
    return safeUrl.split('/').pop() ?? 'video.mp4';
  }
  try {
    const url = new URL(safeUrl);
    const host = url.hostname.toLowerCase().replace(/^www\./, '');
    if (host.includes('youtube') || host === 'youtu.be') {
      return 'Vidéo YouTube';
    }
    if (host.includes('vimeo')) {
      return 'Vidéo Vimeo';
    }
    if (host.includes('loom')) {
      return 'Vidéo Loom';
    }
    if (host === 'drive.google.com') {
      return 'Vidéo Google Drive';
    }
    const lastSegment = url.pathname.split('/').filter(Boolean).pop();
    return lastSegment || url.hostname;
  } catch {
    return 'video.mp4';
  }
}
