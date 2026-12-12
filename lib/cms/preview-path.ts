/**
 * Paths that may be previewed: public site paths only ("/", "/about", "/vineyard-insights/x#y"), never the admin
 * area, API routes, other sites or protocol-relative URLs (no open redirect). The path is checked as a browser would
 * resolve it, so dot segments ("/./admin", "/x/%2e%2e/admin") cannot reach a forbidden area either.
 */
export function safePreviewPath(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 300) return null;
  if (!/^\/(?!\/)[\w\-./#?=&%]*$/.test(value)) return null;
  if (value.includes("..") || /%2e/i.test(value) || /(^|\/)\.(\/|$|\?|#)/.test(value)) return null;
  let resolved: URL;
  try {
    resolved = new URL(value, "http://preview.invalid");
  } catch {
    return null;
  }
  if (resolved.host !== "preview.invalid") return null;
  if (/^\/(admin|api|_next)(\/|$)/i.test(resolved.pathname)) return null;
  return value;
}
