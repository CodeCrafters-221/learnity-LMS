import { headers } from 'next/headers';
import { convexBetterAuthNextJs } from '@convex-dev/better-auth/nextjs';
import { getConvexSiteUrl, getConvexUrl } from './config';

type ConvexBetterAuthServer = ReturnType<typeof convexBetterAuthNextJs>;

let cachedKey: string | null = null;
let cachedServer: ConvexBetterAuthServer | null = null;

async function hasIncomingCookieHeader(): Promise<boolean> {
  try {
    const reqHeaders = await headers();
    const cookie = reqHeaders.get('cookie');
    return Boolean(cookie && cookie.trim().length > 0);
  } catch {
    return false;
  }
}

export function getConvexAuthNextServer(): ConvexBetterAuthServer | null {
  const convexUrl = getConvexUrl();
  const convexSiteUrl = getConvexSiteUrl();
  if (!convexUrl || !convexSiteUrl) {
    return null;
  }

  const key = `${convexUrl}|${convexSiteUrl}`;
  if (cachedServer && cachedKey === key) {
    return cachedServer;
  }

  const primary = convexBetterAuthNextJs({
    convexUrl,
    convexSiteUrl,
    basePath: '/api/better-auth',
  });

  const legacyBasePath = convexBetterAuthNextJs({
    convexUrl,
    convexSiteUrl,
    basePath: '/api/auth',
  });

  const resolveActiveAndToken = async (): Promise<{
    active: ConvexBetterAuthServer;
    token: string | undefined;
  }> => {
    if (!(await hasIncomingCookieHeader())) {
      return { active: primary, token: undefined };
    }
    try {
      const token = await primary.getToken();
      if (token) return { active: primary, token };
    } catch {
      // fall through to /api/auth
    }
    try {
      const token = await legacyBasePath.getToken();
      if (token) return { active: legacyBasePath, token };
    } catch {
      // ignore
    }
    return { active: primary, token: undefined };
  };

  cachedKey = key;
  cachedServer = {
    handler: primary.handler,
    getToken: async () => {
      const { token } = await resolveActiveAndToken();
      return token;
    },
    isAuthenticated: async () => {
      const { token } = await resolveActiveAndToken();
      return Boolean(token);
    },
    preloadAuthQuery: (async (...args: unknown[]) => {
      const { active } = await resolveActiveAndToken();
      return (active.preloadAuthQuery as (...a: unknown[]) => Promise<unknown>)(...args);
    }) as typeof primary.preloadAuthQuery,
    fetchAuthQuery: (async (...args: unknown[]) => {
      const { active } = await resolveActiveAndToken();
      return (active.fetchAuthQuery as (...a: unknown[]) => Promise<unknown>)(...args);
    }) as typeof primary.fetchAuthQuery,
    fetchAuthMutation: (async (...args: unknown[]) => {
      const { active } = await resolveActiveAndToken();
      return (active.fetchAuthMutation as (...a: unknown[]) => Promise<unknown>)(...args);
    }) as typeof primary.fetchAuthMutation,
    fetchAuthAction: (async (...args: unknown[]) => {
      const { active } = await resolveActiveAndToken();
      return (active.fetchAuthAction as (...a: unknown[]) => Promise<unknown>)(...args);
    }) as typeof primary.fetchAuthAction,
  };

  return cachedServer;
}
