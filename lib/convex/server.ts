import { convexBetterAuthNextJs } from '@convex-dev/better-auth/nextjs';
import { getConvexSiteUrl, getConvexUrl } from './config';

export function getConvexAuthNextServer() {
  const convexUrl = getConvexUrl();
  const convexSiteUrl = getConvexSiteUrl();
  if (!convexUrl || !convexSiteUrl) {
    return null;
  }
  return convexBetterAuthNextJs({
    convexUrl,
    convexSiteUrl,
  });
}
