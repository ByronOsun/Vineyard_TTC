"use server";

import { cookies, draftMode } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { logActivity } from "@/lib/cms/activity";
import { getDatabase } from "@/lib/db";
import { safeAdminPath, SESSION_COOKIE, sessionCookieOptions } from "./cookie";
import { authorise } from "./authorise";
import { getSession, requestMeta } from "./dal";
import type { FormState } from "./form-state";
import { isPinShaped, normalisePin, PIN_MAX, PIN_MIN } from "./pin";
import { AdminError, authenticate, changeOwnPin, createAdmin, createSession, resetAdminPin, revokeSession, updateAdmin } from "./service";

z.config({ jitless: true });

const WRONG_PIN = "That PIN is not correct.";
const RATE_LIMIT_ERROR = "Too many sign-in attempts. Please wait at least 15 minutes and try again.";

/** Database errors list the query's values after "params:" (a PIN hash, for example): keep those out of the log. */
const forLog = (e: unknown) => (e instanceof Error ? e.message.split(/\s*params:/)[0] : "unknown error");

const failure = (e: unknown): FormState => {
  if (e instanceof AdminError) return { status: "error", message: e.message };
  console.error("[admin]", forLog(e));
  return { status: "error", message: "Something went wrong. Please try again." };
};

// ------------------------------------------------------------------------------------------ sign in / out

export async function loginAction(_prev: FormState, form: FormData): Promise<FormState> {
  const pin = normalisePin(form.get("pin"));
  // Not a possible PIN (the rule is public): says nothing about any account, and does not use up an attempt.
  if (!isPinShaped(pin)) return { status: "error", message: `Enter your PIN (${PIN_MIN} to ${PIN_MAX} digits).` };

  let destination: string;
  try {
    const db = getDatabase();
    const { ipHash, userAgent } = await requestMeta();
    const result = await authenticate(db, { pin, ipHash });
    if (!result.ok) return { status: "error", message: result.reason === "rate_limited" ? RATE_LIMIT_ERROR : WRONG_PIN };
    const { token, expiresAt } = await createSession(db, result.admin.id, { ipHash, userAgent });
    (await cookies()).set(SESSION_COOKIE, token, sessionCookieOptions(expiresAt));
    destination = result.admin.mustChangePassword ? "/admin/account?required=1" : safeAdminPath(form.get("next"));
  } catch (e) {
    // Database down or configuration missing (e.g. CMS_SECRET): fail closed with a calm message; details go to the log.
    console.error("[admin] sign-in unavailable:", forLog(e));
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
  // Signing out also ends any preview, so drafts are never left visible in this browser.
  (await draftMode()).disable();
  redirect("/admin/login");
}

// ------------------------------------------------------------------------------------------ own account

export async function changePinAction(_prev: FormState, form: FormData): Promise<FormState> {
  const session = await getSession();
  if (!session) return { status: "error", message: "Your session has ended. Please sign in again." };
  // An account without a PIN yet confirms with its password, which is taken as typed.
  const current = session.admin.hasPin ? normalisePin(form.get("current")) : String(form.get("current") ?? "").slice(0, 128);
  const next = normalisePin(form.get("next"));
  if (next !== normalisePin(form.get("confirm"))) return { status: "error", message: "The new PINs do not match.", fieldErrors: { confirm: "Does not match." } };
  const db = getDatabase();
  try {
    await changeOwnPin(db, session.admin, { current, next });
  } catch (e) {
    return failure(e);
  }
  // All sessions ended; sign this browser back in with a fresh session.
  const { ipHash, userAgent } = await requestMeta();
  const { token, expiresAt } = await createSession(db, session.admin.id, { ipHash, userAgent });
  (await cookies()).set(SESSION_COOKIE, token, sessionCookieOptions(expiresAt));
  redirect("/admin/dashboard?pin=changed");
}

// ------------------------------------------------------------------------------------------ administrators

export async function createAdminAction(_prev: FormState, form: FormData): Promise<FormState> {
  const auth = await authorise("admins.manage");
  if (!auth.ok) return auth.state;
  try {
    const admin = await createAdmin(
      getDatabase(),
      { email: String(form.get("email") ?? ""), name: String(form.get("name") ?? ""), pin: normalisePin(form.get("pin")), mustChangePin: true },
      auth.session.admin.id,
    );
    return { status: "success", message: `${admin.email} can now sign in with the temporary PIN, and must change it first.` };
  } catch (e) {
    return failure(e);
  }
}

export async function updateAdminAction(_prev: FormState, form: FormData): Promise<FormState> {
  const auth = await authorise("admins.manage");
  if (!auth.ok) return auth.state;
  const id = z.uuid().safeParse(form.get("id"));
  if (!id.success) return { status: "error", message: "Invalid request." };
  try {
    await updateAdmin(getDatabase(), auth.session.admin, id.data, { name: String(form.get("name") ?? ""), isActive: form.get("isActive") === "on" });
    return { status: "success", message: "Saved." };
  } catch (e) {
    return failure(e);
  }
}

export async function resetPinAction(_prev: FormState, form: FormData): Promise<FormState> {
  const auth = await authorise("admins.manage");
  if (!auth.ok) return auth.state;
  const id = z.uuid().safeParse(form.get("id"));
  if (!id.success) return { status: "error", message: "Invalid request." };
  try {
    await resetAdminPin(getDatabase(), auth.session.admin, id.data, normalisePin(form.get("pin")));
    return { status: "success", message: "Temporary PIN set. The administrator has been signed out and must change it at next sign-in." };
  } catch (e) {
    return failure(e);
  }
}
