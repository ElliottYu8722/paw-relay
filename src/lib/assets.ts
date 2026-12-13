/**
 * Prefixes public static asset paths with NEXT_PUBLIC_BASE_PATH
 * so images (/bcs/*, /stool/*) and workers (/pdf.worker.min.mjs)
 * work identically on GitHub Pages (/paw-relay/...), Cloudflare Workers (/...), and local dev.
 */
export function assetPath(path: string): string {
  const base = process.env.NEXT_PUBLIC_BASE_PATH || "";
  if (!path) return base;
  if (/^(https?:|data:|blob:)/i.test(path)) return path;
  const normalized = path.startsWith("/") ? path : `/${path}`;
  if (base && normalized.startsWith(`${base}/`)) return normalized;
  return `${base}${normalized}`;
}
