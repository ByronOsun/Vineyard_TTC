"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { logActivity } from "@/lib/cms/activity";
import { getDatabase } from "@/lib/db";
import { safeAdminPath, SESSION_COOKIE, sessionCookieOptions } from "./cookie";
import { getSession, requestMeta } from "./dal";
import type { FormState } from "./form-state";
import { can, roles, type Permission } from "./permissions";
import { AdminError, authenticate, changeOwnPassword, createAdmin, createSession, resetAdminPassword, revokeSession, updateAdmin, type ValidSession } from "./service";

z.config({ jitless: true });

const GENERIC_LOGIN_ERROR = "The email address or password is not correct.";
const RATE_LIMIT_ERROR = "Too many sign-in attempts. Please wait 15 minutes and try again.";

/**
 * Every action checks the session and the permission itself (never trusting the page that rendered the form).
 * Denied attempts are logged.
 */
async function authorise(permission: Permission): Promise<{ ok: true; session: ValidSession } | { ok: false; state: FormState }> {
  const session = await getSession();
  if (!session) return { ok: false, state: { status: "error", message: "Your session has ended. Please sign in again." } };
  if (session.admin.mustChangePassword || !can(session.admin.role, permission)) {
    const { ipHash } = await requestMeta();
    await logActivity(getDatabase(), { actorId: session.admin.id, action: "access.denied", summary: `Denied: ${permission}`, ipHash });
    return { ok: false, state: { status: "error", message: "You do not have permission to do this." } };
  }
  return { ok: true, session };
}

const failure = (e: unknown): FormState => {
  if (e instanceof AdminError) return { status: "error", message: e.message };
  console.error("[admin]", e instanceof Error ? e.message : e);
  return { status: "error", message: "Something went wrong. Please try again." };
};

// ------------------------------------------------------------------------------------------ sign in / out

export async function loginAction(_prev: FormState, form: FormData): Promise<FormState> {
  const email = String(form.get("email") ?? "");
  const password = String(form.get("password") ?? "");
  if (!email.trim() || !password) return { status: "error", message: "Enter your email address and password." };
  if (password.length > 128 || email.length > 254) return { status: "error", message: GENERIC_LOGIN_ERROR };

  let destination: string;
  try {
    const db = getDatabase();
    const { ipHash, userAgent } = await requestMeta();
    const result = await authenticate(db, { email, password, ipHash });
    if (!result.ok) return { status: "error", message: result.reason === "rate_limited" ? RATE_LIMIT_ERROR : GENERIC_LOGIN_ERROR };
    const { token, expiresAt } = await createSession(db, result.admin.id, { ipHash, userAgent });
    (await cookies()).set(SESSION_COOKIE, token, sessionCookieOptions(expiresAt));
    destination = result.admin.mustChangePassword ? "/admin/account?required=1" : safeAdminPath(form.get("next"));
  } catch (e) {
    // Database down or configuration missing (e.g. CMS_SECRET): fail closed with a calm message; details go to the log.
    console.error("[admin] sign-in unavailable:", e instanceof Error ? e.message : e);
    return { status: "error", message: "Sign-in is temporarily unavailable. Please try again later." };
  }
  redirect(destination);
}

export async function logoutAction(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  const session = await getSession();
  if (token) await revokeSession(getDatabase(), token);
  if (session) {
    const { ipHash } = await requestMeta();
    await logActivity(getDatabase(), { actorId: session.admin.id, action: "auth.logout", summary: `${session.admin.name} signed out`, ipHash });
  }
  // Expire the cookie with the same attributes it was set with (a __Host- cookie can only be replaced by a Secure one).
  jar.set(SESSION_COOKIE, "", { ...sessionCookieOptions(new Date(0)), maxAge: 0 });
  redirect("/admin/login");
}

// ------------------------------------------------------------------------------------------ own account

export async function changePasswordAction(_prev: FormState, form: FormData): Promise<FormState> {
  const session = await getSession();
  if (!session) return { status: "error", message: "Your session has ended. Please sign in again." };
  const current = String(form.get("current") ?? "");
  const next = String(form.get("next") ?? "");
  if (next !== String(form.get("confirm") ?? "")) return { status: "error", message: "The new passwords do not match.", fieldErrors: { confirm: "Does not match." } };
  const db = getDatabase();
  try {
    await changeOwnPassword(db, session.admin, { current, next });
  } catch (e) {
    return failure(e);
  }
  // All sessions ended; sign this browser back in with a fresh session.
  const { ipHash, userAgent } = await requestMeta();
  const { token, expiresAt } = await createSession(db, session.admin.id, { ipHash, userAgent });
  (await cookies()).set(SESSION_COOKIE, token, sessionCookieOptions(expiresAt));
  redirect("/admin/dashboard?password=changed");
}

// ------------------------------------------------------------------------------------------ administrators

const roleSchema = z.enum(roles);

export async function createAdminAction(_prev: FormState, form: FormData): Promise<FormState> {
  const auth = await authorise("admins.manage");
  if (!auth.ok) return auth.state;
  const role = roleSchema.safeParse(form.get("role"));
  if (!role.success) return { status: "error", message: "Choose a role." };
  try {
    const admin = await createAdmin(
      getDatabase(),
      { email: String(form.get("email") ?? ""), name: String(form.get("name") ?? ""), password: String(form.get("password") ?? ""), role: role.data, mustChangePassword: true },
      auth.session.admin.id,
    );
    return { status: "success", message: `${admin.email} can now sign in with the temporary password, and must change it first.` };
  } catch (e) {
    return failure(e);
  }
}

export async function updateAdminAction(_prev: FormState, form: FormData): Promise<FormState> {
  const auth = await authorise("admins.manage");
  if (!auth.ok) return auth.state;
  const id = z.uuid().safeParse(form.get("id"));
  const role = roleSchema.safeParse(form.get("role"));
  if (!id.success || !role.success) return { status: "error", message: "Invalid request." };
  try {
    await updateAdmin(getDatabase(), auth.session.admin, id.data, { name: String(form.get("name") ?? ""), role: role.data, isActive: form.get("isActive") === "on" });
    return { status: "success", message: "Saved." };
  } catch (e) {
    return failure(e);
  }
}

export async function resetPasswordAction(_prev: FormState, form: FormData): Promise<FormState> {
  const auth = await authorise("admins.manage");
  if (!auth.ok) return auth.state;
  const id = z.uuid().safeParse(form.get("id"));
  if (!id.success) return { status: "error", message: "Invalid request." };
  try {
    await resetAdminPassword(getDatabase(), auth.session.admin, id.data, String(form.get("password") ?? ""));
    return { status: "success", message: "Temporary password set. The administrator has been signed out and must change it at next sign-in." };
  } catch (e) {
    return failure(e);
  }
}
