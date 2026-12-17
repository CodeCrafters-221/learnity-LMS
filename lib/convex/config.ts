export function getConvexUrl(): string | null {
  const url = process.env.NEXT_PUBLIC_CONVEX_URL?.trim();
  return url && url.length > 0 ? url : null;
}

export function getConvexSiteUrl(): string | null {
  const siteUrl =
    process.env.NEXT_PUBLIC_CONVEX_SITE_URL?.trim() ||
    process.env.CONVEX_SITE_URL?.trim();
  if (!siteUrl || siteUrl.endsWith('.convex.cloud')) {
    return null;
  }
  return siteUrl;
}

export function isConvexConfigured(): boolean {
  return Boolean(getConvexUrl());
}

export function isConvexAuthConfigured(): boolean {
  return Boolean(getConvexUrl() && getConvexSiteUrl());
}
