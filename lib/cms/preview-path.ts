/**
 * Paths that may be previewed: public site paths only ("/", "/about", "/vineyard-insights/x#y"), never the admin
 * area, API routes, other sites or protocol-relative URLs (no open redirect).
 */
export function safePreviewPath(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 300) return null;
  if (!/^\/(?!\/)[\w\-./#?=&%]*$/.test(value)) return null;
  if (/^\/(admin|api|_next)(\/|$|\?|#)/.test(value) || value.includes("..")) return null;
  return value;
}
