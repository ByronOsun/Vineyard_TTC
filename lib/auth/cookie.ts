/**
 * Session cookie: HttpOnly (no script access), SameSite=Strict (never sent on cross-site requests), Secure in
 * production with the __Host- prefix (bound to this host, path /). Holds only a random token; the database stores
 * its SHA-256 hash.
 */
const production = process.env.NODE_ENV === "production";

export const SESSION_COOKIE = production ? "__Host-vtc_admin" : "vtc_admin";

export function sessionCookieOptions(expires: Date) {
  return { httpOnly: true, secure: production, sameSite: "strict" as const, path: "/", expires };
}

/** Only same-site admin paths may be used as the post-login destination (no open redirects). */
export function safeAdminPath(value: unknown): string {
  return typeof value === "string" && /^\/admin(\/[\w\-/]*)?(\?[\w=&%-]*)?$/.test(value) && !value.startsWith("/admin/login") ? value : "/admin/dashboard";
}
