export type ResourceKind = 'pdf' | 'zip' | 'code';

const INTERNAL_RESOURCE_PATH_RE = /^\/api\/resources\/files\/[a-zA-Z0-9._-]+$/;

export const ALLOWED_CODE_EXTENSIONS = [
  '.js',
  '.mjs',
  '.cjs',
  '.jsx',
  '.ts',
  '.tsx',
  '.html',
  '.css',
  '.scss',
  '.json',
  '.py',
  '.sql',
  '.dart',
  '.java',
  '.c',
  '.cpp',
  '.h',
  '.php',
  '.rb',
  '.go',
  '.rs',
  '.sh',
  '.md',
  '.txt',
  '.yml',
  '.yaml',
  '.xml',
  '.csv',
] as const;

export function validateResourceUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  if (INTERNAL_RESOURCE_PATH_RE.test(trimmed)) {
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

export function inferResourceType(fileNameOrUrl: string): ResourceKind {
  const clean = fileNameOrUrl.split('?')[0].split('#')[0].trim().toLowerCase();
  if (clean.endsWith('.pdf')) return 'pdf';
  if (clean.endsWith('.zip')) return 'zip';
  if (ALLOWED_CODE_EXTENSIONS.some((ext) => clean.endsWith(ext))) {
    return 'code';
  }
  return 'pdf';
}

export function formatResourceSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 o';
  if (bytes < 1024) return `${Math.round(bytes)} o`;
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} Ko`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} Mo`;
}

export function inferTitleFromResourceName(fileName: string): string {
  const withoutExt = fileName.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim();
  if (!withoutExt) return 'Support de cours';
  return withoutExt.charAt(0).toUpperCase() + withoutExt.slice(1);
}
