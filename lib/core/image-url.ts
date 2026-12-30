/**
 * Returns true if the URL is eligible for Next.js Image Optimization
 * (relative path, picsum.photos, or Convex storage domains configured in next.config.ts).
 * Other external URLs or data URIs safely fall back to `unoptimized`.
 */
export function isNextImageOptimizable(src: string | null | undefined): boolean {
  if (!src) return false;
  const trimmed = src.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/')) return true;
  if (trimmed.startsWith('data:') || trimmed.startsWith('blob:')) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'picsum.photos' ||
      host.endsWith('.convex.cloud') ||
      host.endsWith('.convex.site')
    );
  } catch {
    return false;
  }
}
