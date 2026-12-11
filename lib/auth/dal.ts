import "server-only";
import { cookies, headers } from "next/headers";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getDatabase } from "@/lib/db";
import { SESSION_COOKIE } from "./cookie";
import { can, type Permission } from "./permissions";
import { hashIp } from "./secret";
import { validateSession, type ValidSession } from "./service";

/**
 * Data Access Layer for the admin area: the only place that turns the session cookie into an administrator.
 * Every admin page and Server Action goes through it; nothing trusts the client or the proxy.
 */

/** The signed-in administrator for this request, or null. Cached for the duration of one request. */
export const getSession = cache(async (): Promise<ValidSession | null> => {
  // Session checks compare against the current time, so they always run at request time (never prerendered).
  await connection();
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return validateSession(getDatabase(), token);
});

/**
 * For admin pages: the session, or a redirect to the login page. Accounts with a temporary password are sent to
 * the account page until they change it.
 */
export async function requireSession(options: { allowPasswordChange?: boolean } = {}): Promise<ValidSession> {
  const session = await getSession();
  if (!session) redirect("/admin/login");
  if (session.admin.mustChangePassword && !options.allowPasswordChange) redirect("/admin/account?required=1");
  return session;
}

export async function hasPermission(permission: Permission): Promise<boolean> {
  const session = await getSession();
  return Boolean(session && !session.admin.mustChangePassword && can(session.admin.role, permission));
}

export async function requestMeta() {
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
  return { ipHash: hashIp(ip), userAgent: h.get("user-agent") ?? undefined };
}
