import { convexBetterAuthNextJs } from '@convex-dev/better-auth/nextjs';
import { getConvexSiteUrl, getConvexUrl } from './config';

export function getConvexAuthNextServer() {
  const convexUrl = getConvexUrl();
  const convexSiteUrl = getConvexSiteUrl();
  if (!convexUrl || !convexSiteUrl) {
    return null;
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

  const resolveActiveServer = async () => {
    try {
      const token = await primary.getToken();
      if (token) return primary;
    } catch {
      // fall through to /api/auth
    }
    try {
      const token = await legacyBasePath.getToken();
      if (token) return legacyBasePath;
    } catch {
      // ignore
    }
    return primary;
  };

  return {
    handler: primary.handler,
    getToken: async () => {
      const active = await resolveActiveServer();
      return active.getToken();
    },
    isAuthenticated: async () => {
      const active = await resolveActiveServer();
      return active.isAuthenticated();
    },
    preloadAuthQuery: (async (...args: unknown[]) => {
      const active = await resolveActiveServer();
      return (active.preloadAuthQuery as (...a: unknown[]) => Promise<unknown>)(...args);
    }) as typeof primary.preloadAuthQuery,
    fetchAuthQuery: (async (...args: unknown[]) => {
      const active = await resolveActiveServer();
      return (active.fetchAuthQuery as (...a: unknown[]) => Promise<unknown>)(...args);
    }) as typeof primary.fetchAuthQuery,
    fetchAuthMutation: (async (...args: unknown[]) => {
      const active = await resolveActiveServer();
      return (active.fetchAuthMutation as (...a: unknown[]) => Promise<unknown>)(...args);
    }) as typeof primary.fetchAuthMutation,
    fetchAuthAction: (async (...args: unknown[]) => {
      const active = await resolveActiveServer();
      return (active.fetchAuthAction as (...a: unknown[]) => Promise<unknown>)(...args);
    }) as typeof primary.fetchAuthAction,
  };
}
