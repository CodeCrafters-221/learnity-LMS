export type ExternalSandboxProvider = 'codesandbox' | 'stackblitz';

export interface ResolvedExternalSandbox {
  provider: ExternalSandboxProvider;
  embedUrl: string;
  openUrl: string;
  label: string;
}

const CODESANDBOX_HOSTS = new Set(['codesandbox.io', 'www.codesandbox.io']);
const GITHUB_HOSTS = new Set(['github.com', 'www.github.com']);
const STACKBLITZ_HOSTS = new Set(['stackblitz.com', 'www.stackblitz.com']);

/**
 * Validates and normalizes an external sandbox URL (CodeSandbox Devbox/Sandbox,
 * GitHub starter repository, or StackBlitz) into safe `embedUrl` and `openUrl` values.
 * Returns `null` for empty, non-HTTPS, or untrusted URLs.
 */
export function normalizeExternalSandboxUrl(
  rawUrl: string | undefined | null
): ResolvedExternalSandbox | null {
  const trimmed = (rawUrl ?? '').trim();
  if (!trimmed) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:') return null;
  const host = parsed.hostname.toLowerCase();

  // 1. CodeSandbox direct links (/p/devbox/..., /p/sandbox/..., /p/github/..., /s/..., /embed/...)
  if (CODESANDBOX_HOSTS.has(host)) {
    const pathname = parsed.pathname.replace(/\/+$/, '');
    if (!pathname || pathname === '/') return null;

    if (pathname.startsWith('/p/')) {
      const openUrl = new URL(`https://codesandbox.io${pathname}`);
      const embedUrl = new URL(`https://codesandbox.io${pathname}`);
      embedUrl.searchParams.set('embed', '1');
      if (!embedUrl.searchParams.has('view')) {
        embedUrl.searchParams.set('view', 'split');
      }
      return {
        provider: 'codesandbox',
        embedUrl: embedUrl.toString(),
        openUrl: openUrl.toString(),
        label: pathname.startsWith('/p/devbox/')
          ? 'CodeSandbox Devbox'
          : pathname.startsWith('/p/github/')
            ? 'CodeSandbox · GitHub'
            : 'CodeSandbox',
      };
    }

    if (pathname.startsWith('/s/') || pathname.startsWith('/embed/')) {
      const id = pathname.replace(/^\/(s|embed)\//, '');
      if (!id) return null;
      const openUrl = `https://codesandbox.io/s/${id}`;
      const embedUrl = new URL(`https://codesandbox.io/embed/${id}`);
      embedUrl.searchParams.set('fontsize', '14');
      embedUrl.searchParams.set('hidenavigation', '1');
      embedUrl.searchParams.set('theme', 'dark');
      return {
        provider: 'codesandbox',
        embedUrl: embedUrl.toString(),
        openUrl,
        label: 'CodeSandbox',
      };
    }

    return null;
  }

  // 2. GitHub repository URL -> CodeSandbox Cloud Devbox (/p/github/owner/repo[/tree/branch/...])
  if (GITHUB_HOSTS.has(host)) {
    const segments = parsed.pathname
      .replace(/\/+$/, '')
      .split('/')
      .filter(Boolean);
    if (segments.length < 2) return null;
    const owner = segments[0];
    const repo = segments[1].replace(/\.git$/i, '');
    if (!owner || !repo) return null;

    const rest = segments.slice(2);
    const csbPath =
      rest.length > 0
        ? `/p/github/${owner}/${repo}/${rest.join('/')}`
        : `/p/github/${owner}/${repo}`;

    const openUrl = `https://codesandbox.io${csbPath}`;
    const embedUrl = new URL(openUrl);
    embedUrl.searchParams.set('embed', '1');
    embedUrl.searchParams.set('view', 'split');

    return {
      provider: 'codesandbox',
      embedUrl: embedUrl.toString(),
      openUrl,
      label: 'CodeSandbox · GitHub',
    };
  }

  // 3. StackBlitz links (/edit/..., /github/...)
  if (STACKBLITZ_HOSTS.has(host)) {
    const pathname = parsed.pathname.replace(/\/+$/, '');
    if (!pathname.startsWith('/edit/') && !pathname.startsWith('/github/')) {
      return null;
    }
    const openUrl = `https://stackblitz.com${pathname}`;
    const embedUrl = new URL(openUrl);
    embedUrl.searchParams.set('embed', '1');
    embedUrl.searchParams.set('theme', 'dark');
    return {
      provider: 'stackblitz',
      embedUrl: embedUrl.toString(),
      openUrl,
      label: 'StackBlitz',
    };
  }

  return null;
}
