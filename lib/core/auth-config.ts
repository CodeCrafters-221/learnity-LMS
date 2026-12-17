export type AuthProviderMode = 'google_oauth' | 'demo';

export function isConfiguredSecret(value: string | undefined | null): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (
    trimmed.startsWith('MY_') ||
    trimmed.startsWith('YOUR_') ||
    trimmed.includes('example.com')
  ) {
    return false;
  }
  return true;
}

export function isGoogleOAuthConfigured(
  env: Record<string, string | undefined> = process.env
): boolean {
  return (
    isConfiguredSecret(env.GOOGLE_CLIENT_ID) &&
    isConfiguredSecret(env.GOOGLE_CLIENT_SECRET)
  );
}

export function resolveAuthProviderMode(
  env: Record<string, string | undefined> = process.env
): AuthProviderMode {
  if (isGoogleOAuthConfigured(env)) {
    return 'google_oauth';
  }
  return 'demo';
}

export function buildOAuthCallbackUrl(
  appUrl?: string | null,
  originFallback?: string | null
): string {
  const base = isConfiguredSecret(appUrl)
    ? String(appUrl).trim().replace(/\/+$/, '')
    : (originFallback ?? '').trim().replace(/\/+$/, '');
  if (!base) return '/auth/callback';
  return `${base}/auth/callback`;
}
