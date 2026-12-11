/**
 * Authentication and administrator management on the database (no Next.js APIs here, so it is unit-testable).
 * The Next.js layer (lib/auth/dal.ts, lib/auth/actions.ts) handles cookies, redirects and request data.
 */
import { createHash, randomBytes } from "node:crypto";
import { and, count, eq, gt, lt, ne } from "drizzle-orm";
import type { Database } from "@/lib/db/client";
import { adminSessions, adminUsers, loginAttempts } from "@/lib/db/schema";
import { logActivity } from "@/lib/cms/activity";
import { dummyHash, hashPassword, passwordProblem, verifyPassword, DEFAULT_COST } from "./password";
import type { Role } from "./permissions";

// ------------------------------------------------------------------------------------------ policy

export const SESSION_IDLE_MS = 30 * 60 * 1000; // 30 minutes without activity
export const SESSION_ABSOLUTE_MS = 8 * 60 * 60 * 1000; // 8 hours after sign-in, whatever the activity
const SESSION_TOUCH_MS = 60 * 1000; // last_seen_at is refreshed at most once a minute

export const LOGIN_WINDOW_MS = 15 * 60 * 1000;
/** Failed attempts allowed per email address in the window (known or unknown address alike). */
export const MAX_FAILURES_PER_EMAIL = 5;
/** Failed attempts allowed per client IP in the window. */
export const MAX_FAILURES_PER_IP = 20;

export type AdminIdentity = {
  id: string;
  email: string;
  name: string;
  role: Role;
  mustChangePassword: boolean;
};

const identity = (u: typeof adminUsers.$inferSelect): AdminIdentity => ({
  id: u.id,
  email: u.email,
  name: u.name,
  role: u.role,
  mustChangePassword: u.mustChangePassword,
});

export const normaliseEmail = (email: string) => email.trim().toLowerCase();
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

// ------------------------------------------------------------------------------------------ login

export type LoginResult = { ok: true; admin: AdminIdentity } | { ok: false; reason: "invalid" | "rate_limited" };

/**
 * Verifies an email and password. Unknown email, wrong password and deactivated account all give "invalid"
 * (same message, comparable timing). Too many recent failures for the email or the IP give "rate_limited"
 * before the password is even checked.
 */
export async function authenticate(
  db: Database,
  input: { email: string; password: string; ipHash: string },
  now = new Date(),
): Promise<LoginResult> {
  const email = normaliseEmail(input.email).slice(0, 254);
  const since = new Date(now.getTime() - LOGIN_WINDOW_MS);

  const [{ byEmail }] = await db
    .select({ byEmail: count() })
    .from(loginAttempts)
    .where(and(eq(loginAttempts.email, email), eq(loginAttempts.succeeded, false), gt(loginAttempts.createdAt, since)));
  const [{ byIp }] = await db
    .select({ byIp: count() })
    .from(loginAttempts)
    .where(and(eq(loginAttempts.ipHash, input.ipHash), eq(loginAttempts.succeeded, false), gt(loginAttempts.createdAt, since)));

  const [user] = await db.select().from(adminUsers).where(eq(adminUsers.email, email));

  if (byEmail >= MAX_FAILURES_PER_EMAIL || byIp >= MAX_FAILURES_PER_IP || (user?.lockedUntil && user.lockedUntil > now)) {
    await db.insert(loginAttempts).values({ email, ipHash: input.ipHash, succeeded: false, createdAt: now });
    // No actor: the attempt was not made by the account holder (as far as we know); the email is in the summary.
    await logActivity(db, { actorId: null, action: "auth.login_blocked", entityType: user ? "admin_users" : null, entityId: user?.id ?? null, summary: `Sign-in blocked by rate limit for ${email}`, ipHash: input.ipHash });
    return { ok: false, reason: "rate_limited" };
  }

  const valid = await verifyPassword(input.password, user?.passwordHash ?? (await dummyHash()));
  if (!user || !valid || !user.isActive) {
    await db.insert(loginAttempts).values({ email, ipHash: input.ipHash, succeeded: false, createdAt: now });
    if (user) {
      const failures = user.failedLoginCount + 1;
      await db
        .update(adminUsers)
        .set({
          failedLoginCount: failures,
          // Lock the account for the window once the per-email limit is reached.
          lockedUntil: failures >= MAX_FAILURES_PER_EMAIL ? new Date(now.getTime() + LOGIN_WINDOW_MS) : user.lockedUntil,
          updatedAt: now,
        })
        .where(eq(adminUsers.id, user.id));
    }
    await logActivity(db, { actorId: null, action: "auth.login_failed", entityType: user ? "admin_users" : null, entityId: user?.id ?? null, summary: `Failed sign-in for ${email}`, ipHash: input.ipHash });
    return { ok: false, reason: "invalid" };
  }

  await db.insert(loginAttempts).values({ email, ipHash: input.ipHash, succeeded: true, createdAt: now });
  await db.update(adminUsers).set({ failedLoginCount: 0, lockedUntil: null, lastLoginAt: now, updatedAt: now }).where(eq(adminUsers.id, user.id));
  await logActivity(db, { actorId: user.id, action: "auth.login", summary: `${user.name} signed in`, ipHash: input.ipHash });
  return { ok: true, admin: identity(user) };
}

// ------------------------------------------------------------------------------------------ sessions

export async function createSession(db: Database, userId: string, meta: { ipHash?: string; userAgent?: string }, now = new Date()) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(now.getTime() + SESSION_ABSOLUTE_MS);
  // Housekeeping: drop this user's expired sessions.
  await db.delete(adminSessions).where(and(eq(adminSessions.userId, userId), lt(adminSessions.expiresAt, now)));
  await db.insert(adminSessions).values({
    userId,
    tokenHash: hashToken(token),
    createdAt: now,
    lastSeenAt: now,
    expiresAt,
    ipHash: meta.ipHash ?? null,
    userAgent: meta.userAgent?.slice(0, 300) ?? null,
  });
  return { token, expiresAt };
}

export type ValidSession = { sessionId: string; admin: AdminIdentity; expiresAt: Date };

/**
 * Returns the session's administrator, or null when the token is unknown, expired (idle or absolute), issued
 * before the last password change, or the account is deactivated. Invalid sessions are deleted.
 */
export async function validateSession(db: Database, token: string | undefined, now = new Date()): Promise<ValidSession | null> {
  if (!token || token.length > 100) return null;
  const [row] = await db
    .select({ session: adminSessions, user: adminUsers })
    .from(adminSessions)
    .innerJoin(adminUsers, eq(adminSessions.userId, adminUsers.id))
    .where(eq(adminSessions.tokenHash, hashToken(token)));
  if (!row) return null;
  const { session, user } = row;
  const expired =
    session.expiresAt <= now ||
    now.getTime() - session.lastSeenAt.getTime() > SESSION_IDLE_MS ||
    session.createdAt < user.passwordChangedAt ||
    !user.isActive;
  if (expired) {
    await db.delete(adminSessions).where(eq(adminSessions.id, session.id));
    return null;
  }
  if (now.getTime() - session.lastSeenAt.getTime() > SESSION_TOUCH_MS) {
    await db.update(adminSessions).set({ lastSeenAt: now }).where(eq(adminSessions.id, session.id));
  }
  return { sessionId: session.id, admin: identity(user), expiresAt: session.expiresAt };
}

export async function revokeSession(db: Database, token: string) {
  await db.delete(adminSessions).where(eq(adminSessions.tokenHash, hashToken(token)));
}

/** Signs a user out everywhere (optionally keeping one session, e.g. the one that changed the password). */
export async function revokeUserSessions(db: Database, userId: string, keepSessionId?: string) {
  await db.delete(adminSessions).where(keepSessionId ? and(eq(adminSessions.userId, userId), ne(adminSessions.id, keepSessionId)) : eq(adminSessions.userId, userId));
}

// ------------------------------------------------------------------------------------------ administrators

export class AdminError extends Error {}

export async function countActiveSuperAdmins(db: Database) {
  const [{ n }] = await db.select({ n: count() }).from(adminUsers).where(and(eq(adminUsers.role, "super_admin"), eq(adminUsers.isActive, true)));
  return n;
}

/** Creates an administrator. `mustChangePassword` is set for passwords chosen by someone else. */
export async function createAdmin(
  db: Database,
  input: { email: string; name: string; password: string; role: Role; mustChangePassword?: boolean },
  actorId: string | null,
  cost = DEFAULT_COST,
): Promise<AdminIdentity> {
  const email = normaliseEmail(input.email);
  const name = input.name.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new AdminError("Enter a valid email address.");
  if (!name) throw new AdminError("Enter a name.");
  const problem = passwordProblem(input.password, email);
  if (problem) throw new AdminError(problem);
  const [exists] = await db.select({ id: adminUsers.id }).from(adminUsers).where(eq(adminUsers.email, email));
  if (exists) throw new AdminError("An administrator with this email already exists.");
  const [user] = await db
    .insert(adminUsers)
    .values({ email, name, role: input.role, passwordHash: await hashPassword(input.password, cost), mustChangePassword: input.mustChangePassword ?? false })
    .returning();
  await logActivity(db, { actorId, action: "admin.create", entityType: "admin_users", entityId: user.id, summary: `Created administrator ${email} (${input.role})` });
  return identity(user);
}

/** Changes name, role or active state. Never leaves the site without an active Super Administrator. */
export async function updateAdmin(db: Database, actor: AdminIdentity, id: string, changes: { name?: string; role?: Role; isActive?: boolean }) {
  const [user] = await db.select().from(adminUsers).where(eq(adminUsers.id, id));
  if (!user) throw new AdminError("Administrator not found.");
  if (id === actor.id && (changes.isActive === false || (changes.role && changes.role !== user.role)))
    throw new AdminError("You cannot deactivate yourself or change your own role.");
  const losesSuper = user.role === "super_admin" && user.isActive && ((changes.role && changes.role !== "super_admin") || changes.isActive === false);
  if (losesSuper && (await countActiveSuperAdmins(db)) <= 1) throw new AdminError("There must always be at least one active Super Administrator.");
  const name = changes.name?.trim();
  if (changes.name !== undefined && !name) throw new AdminError("Enter a name.");
  await db
    .update(adminUsers)
    .set({ ...(name ? { name } : {}), ...(changes.role ? { role: changes.role } : {}), ...(changes.isActive !== undefined ? { isActive: changes.isActive } : {}), updatedAt: new Date() })
    .where(eq(adminUsers.id, id));
  if (changes.isActive === false || (changes.role && changes.role !== user.role)) await revokeUserSessions(db, id);
  const what = [
    name && name !== user.name ? "name" : null,
    changes.role && changes.role !== user.role ? `role ${user.role} → ${changes.role}` : null,
    changes.isActive !== undefined && changes.isActive !== user.isActive ? (changes.isActive ? "reactivated" : "deactivated") : null,
  ].filter(Boolean);
  await logActivity(db, { actorId: actor.id, action: "admin.update", entityType: "admin_users", entityId: id, summary: `Updated ${user.email}: ${what.join(", ") || "no change"}` });
}

/** Sets a temporary password chosen by a Super Administrator; the account must change it and is signed out. */
export async function resetAdminPassword(db: Database, actor: AdminIdentity, id: string, temporaryPassword: string, cost = DEFAULT_COST) {
  const [user] = await db.select().from(adminUsers).where(eq(adminUsers.id, id));
  if (!user) throw new AdminError("Administrator not found.");
  const problem = passwordProblem(temporaryPassword, user.email);
  if (problem) throw new AdminError(problem);
  const now = new Date();
  await db
    .update(adminUsers)
    .set({ passwordHash: await hashPassword(temporaryPassword, cost), mustChangePassword: id !== actor.id, passwordChangedAt: now, failedLoginCount: 0, lockedUntil: null, updatedAt: now })
    .where(eq(adminUsers.id, id));
  await revokeUserSessions(db, id);
  await logActivity(db, { actorId: actor.id, action: "admin.reset_password", entityType: "admin_users", entityId: id, summary: `Issued a temporary password for ${user.email}` });
}

/**
 * Changes one's own password (current password required). Every session of the account ends, including the
 * current one; the caller signs the user straight back in with a fresh session, so no old token stays valid.
 */
export async function changeOwnPassword(db: Database, actor: AdminIdentity, input: { current: string; next: string }, cost = DEFAULT_COST) {
  const [user] = await db.select().from(adminUsers).where(eq(adminUsers.id, actor.id));
  if (!user || !(await verifyPassword(input.current, user.passwordHash))) throw new AdminError("Your current password is not correct.");
  if (input.current === input.next) throw new AdminError("Choose a password different from the current one.");
  const problem = passwordProblem(input.next, user.email);
  if (problem) throw new AdminError(problem);
  const now = new Date();
  await db
    .update(adminUsers)
    .set({ passwordHash: await hashPassword(input.next, cost), mustChangePassword: false, passwordChangedAt: now, updatedAt: now })
    .where(eq(adminUsers.id, user.id));
  await revokeUserSessions(db, user.id);
  await logActivity(db, { actorId: user.id, action: "account.password_change", entityType: "admin_users", entityId: user.id, summary: `${user.email} changed their password` });
}

export async function listAdmins(db: Database) {
  return db
    .select({
      id: adminUsers.id,
      email: adminUsers.email,
      name: adminUsers.name,
      role: adminUsers.role,
      isActive: adminUsers.isActive,
      lastLoginAt: adminUsers.lastLoginAt,
      lockedUntil: adminUsers.lockedUntil,
      mustChangePassword: adminUsers.mustChangePassword,
      createdAt: adminUsers.createdAt,
    })
    .from(adminUsers)
    .orderBy(adminUsers.createdAt);
}

