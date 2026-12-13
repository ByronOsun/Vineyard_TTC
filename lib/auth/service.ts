/**
 * Authentication and administrator management on the database (no Next.js APIs here, so it is unit-testable).
 * The Next.js layer (lib/auth/dal.ts, lib/auth/actions.ts) handles cookies, redirects and request data.
 */
import { createHash, randomBytes } from "node:crypto";
import { and, count, eq, gt, isNotNull, lt, ne, sql } from "drizzle-orm";
import type { Database } from "@/lib/db/client";
import { adminSessions, adminUsers, loginAttempts } from "@/lib/db/schema";
import { logActivity } from "@/lib/cms/activity";
import { dummyHash, hashPassword, verifyPassword, DEFAULT_COST } from "./password";
import { PIN_UNSUITABLE_MESSAGE, pinProblem } from "./pin";
import type { Role } from "./permissions";

// ------------------------------------------------------------------------------------------ policy

export const SESSION_IDLE_MS = 30 * 60 * 1000; // 30 minutes without activity
export const SESSION_ABSOLUTE_MS = 8 * 60 * 60 * 1000; // 8 hours after sign-in, whatever the activity
const SESSION_TOUCH_MS = 60 * 1000; // last_seen_at is refreshed at most once a minute

const HOUR_MS = 60 * 60 * 1000;
/**
 * Limits on wrong PINs. An attempt is not tied to an account (only a PIN is typed), so the limits are per network and
 * for the whole site. The site-wide one slows an attacker who uses many networks; networks that signed in successfully
 * in the last 30 days are exempt from it, so such an attack does not lock the real administrators out.
 */
export const LOGIN_WINDOW_MS = 15 * 60 * 1000;
export const MAX_FAILURES_PER_IP = 5;
export const MAX_FAILURES_PER_IP_PER_DAY = 20;
export const MAX_FAILURES_SITE_PER_HOUR = 50;
const KNOWN_NETWORK_MS = 30 * 24 * HOUR_MS;

export type AdminIdentity = {
  id: string;
  email: string;
  name: string;
  role: Role;
  /** Signed in with a temporary PIN: must choose their own before anything else. */
  mustChangePassword: boolean;
  hasPin: boolean;
};

const identity = (u: typeof adminUsers.$inferSelect): AdminIdentity => ({
  id: u.id,
  email: u.email,
  name: u.name,
  role: u.role,
  mustChangePassword: u.mustChangePassword,
  hasPin: u.pinHash !== null,
});

export const normaliseEmail = (email: string) => email.trim().toLowerCase();
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

// ------------------------------------------------------------------------------------------ login

export type LoginResult = { ok: true; admin: AdminIdentity } | { ok: false; reason: "invalid" | "rate_limited" };

/**
 * Finds the administrator whose PIN this is. A wrong PIN, a deactivated account and an account without a PIN all give
 * "invalid". The attempt is recorded BEFORE the limits are read and the PIN is checked, so simultaneous guesses count
 * against each other and cannot slip past the limit together.
 */
export async function authenticate(db: Database, input: { pin: string; ipHash: string }, now = new Date()): Promise<LoginResult> {
  const { ipHash } = input;
  const [attempt] = await db.insert(loginAttempts).values({ email: "", ipHash, succeeded: false, createdAt: now }).returning({ id: loginAttempts.id });
  const ago = (ms: number) => new Date(now.getTime() - ms);
  const n = (condition: ReturnType<typeof and>) => sql<number>`count(*) filter (where ${condition})`.mapWith(Number);
  const mine = eq(loginAttempts.ipHash, ipHash);
  const wrong = eq(loginAttempts.succeeded, false);
  const [recent] = await db
    .select({
      network: n(and(mine, wrong, gt(loginAttempts.createdAt, ago(LOGIN_WINDOW_MS)))),
      networkDay: n(and(mine, wrong, gt(loginAttempts.createdAt, ago(24 * HOUR_MS)))),
      site: n(and(wrong, gt(loginAttempts.createdAt, ago(HOUR_MS)))),
      known: n(and(mine, eq(loginAttempts.succeeded, true))),
    })
    .from(loginAttempts)
    .where(and(ne(loginAttempts.id, attempt.id), gt(loginAttempts.createdAt, ago(KNOWN_NETWORK_MS))));

  if (recent.network >= MAX_FAILURES_PER_IP || recent.networkDay >= MAX_FAILURES_PER_IP_PER_DAY || (recent.site >= MAX_FAILURES_SITE_PER_HOUR && !recent.known)) {
    // Blocked before the PIN was looked at: not a guess, so it does not count towards (or prolong) any limit.
    await db.delete(loginAttempts).where(eq(loginAttempts.id, attempt.id));
    await logActivity(db, { actorId: null, action: "auth.login_blocked", summary: "Sign-in blocked: too many wrong PINs", ipHash });
    return { ok: false, reason: "rate_limited" };
  }

  // Each hash has its own salt, so the PIN is checked against every active account, always all of them (the time taken
  // does not depend on which one matches) and one at a time (scrypt needs 128 MB each).
  const users = await db.select().from(adminUsers).where(and(eq(adminUsers.isActive, true), isNotNull(adminUsers.pinHash))).orderBy(adminUsers.createdAt);
  const matches: typeof users = [];
  for (const u of users) if (await verifyPassword(input.pin, u.pinHash!)) matches.push(u);
  if (!users.length) await verifyPassword(input.pin, await dummyHash());

  // PINs are unique (pinInUse), so more than one match cannot happen; if it ever did, nobody is signed in.
  if (matches.length !== 1) {
    await logActivity(db, { actorId: null, action: "auth.login_failed", summary: "Failed sign-in: wrong PIN", ipHash });
    return { ok: false, reason: "invalid" };
  }
  const [user] = matches;
  await db.update(loginAttempts).set({ succeeded: true }).where(eq(loginAttempts.id, attempt.id));
  await db.update(adminUsers).set({ lastLoginAt: now, updatedAt: now }).where(eq(adminUsers.id, user.id));
  await logActivity(db, { actorId: user.id, action: "auth.login", summary: `${user.name} signed in`, ipHash });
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
 * before the last PIN change, or the account is deactivated. Invalid sessions are deleted.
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

/** Signs a user out everywhere (optionally keeping one session, e.g. the one that changed the PIN). */
export async function revokeUserSessions(db: Database, userId: string, keepSessionId?: string) {
  await db.delete(adminSessions).where(keepSessionId ? and(eq(adminSessions.userId, userId), ne(adminSessions.id, keepSessionId)) : eq(adminSessions.userId, userId));
}

// ------------------------------------------------------------------------------------------ administrators

export class AdminError extends Error {}

export async function countActiveAdmins(db: Database) {
  const [{ n }] = await db.select({ n: count() }).from(adminUsers).where(eq(adminUsers.isActive, true));
  return n;
}

/** Whether another administrator already has this PIN (two people sharing one could not be told apart at sign-in). */
async function pinInUse(db: Database, pin: string, exceptId?: string) {
  const others = await db.select({ id: adminUsers.id, pinHash: adminUsers.pinHash }).from(adminUsers).where(isNotNull(adminUsers.pinHash));
  let used = false;
  for (const o of others) if (o.id !== exceptId && (await verifyPassword(pin, o.pinHash!))) used = true;
  return used;
}

/** Throws when a new PIN breaks the rules or is taken (with the same message as a predictable one). */
async function assertNewPin(db: Database, pin: string, exceptId?: string) {
  const problem = pinProblem(pin) ?? ((await pinInUse(db, pin, exceptId)) ? PIN_UNSUITABLE_MESSAGE : null);
  if (problem) throw new AdminError(problem);
}

/** Creates an administrator. `mustChangePin` is set for PINs chosen by someone else. */
export async function createAdmin(
  db: Database,
  input: { email: string; name: string; pin: string; mustChangePin?: boolean },
  actorId: string | null,
  cost = DEFAULT_COST,
): Promise<AdminIdentity> {
  const email = normaliseEmail(input.email);
  const name = input.name.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new AdminError("Enter a valid email address.");
  if (!name) throw new AdminError("Enter a name.");
  const [exists] = await db.select({ id: adminUsers.id }).from(adminUsers).where(eq(adminUsers.email, email));
  if (exists) throw new AdminError("An administrator with this email already exists.");
  await assertNewPin(db, input.pin);
  const [user] = await db
    .insert(adminUsers)
    .values({ email, name, role: "admin", passwordHash: "none", pinHash: await hashPassword(input.pin, cost), mustChangePassword: input.mustChangePin ?? false })
    .returning();
  await logActivity(db, { actorId, action: "admin.create", entityType: "admin_users", entityId: user.id, summary: `Created administrator ${email}` });
  return identity(user);
}

/** Changes the name or active state. Never leaves the site without an active administrator. */
export async function updateAdmin(db: Database, actor: AdminIdentity, id: string, changes: { name?: string; isActive?: boolean }) {
  const [user] = await db.select().from(adminUsers).where(eq(adminUsers.id, id));
  if (!user) throw new AdminError("Administrator not found.");
  if (id === actor.id && changes.isActive === false) throw new AdminError("You cannot deactivate yourself.");
  if (user.isActive && changes.isActive === false && (await countActiveAdmins(db)) <= 1)
    throw new AdminError("There must always be at least one active administrator.");
  const name = changes.name?.trim();
  if (changes.name !== undefined && !name) throw new AdminError("Enter a name.");
  await db
    .update(adminUsers)
    .set({ ...(name ? { name } : {}), ...(changes.isActive !== undefined ? { isActive: changes.isActive } : {}), updatedAt: new Date() })
    .where(eq(adminUsers.id, id));
  if (changes.isActive === false) await revokeUserSessions(db, id);
  const what = [
    name && name !== user.name ? "name" : null,
    changes.isActive !== undefined && changes.isActive !== user.isActive ? (changes.isActive ? "reactivated" : "deactivated") : null,
  ].filter(Boolean);
  await logActivity(db, { actorId: actor.id, action: "admin.update", entityType: "admin_users", entityId: id, summary: `Updated ${user.email}: ${what.join(", ") || "no change"}` });
}

async function storePin(db: Database, id: string, pin: string, mustChange: boolean, cost: typeof DEFAULT_COST) {
  const now = new Date();
  await db
    .update(adminUsers)
    .set({ pinHash: await hashPassword(pin, cost), mustChangePassword: mustChange, passwordChangedAt: now, failedLoginCount: 0, lockedUntil: null, updatedAt: now })
    .where(eq(adminUsers.id, id));
  await revokeUserSessions(db, id);
}

/** Sets a temporary PIN for ANOTHER administrator; they must change it at next sign-in and are signed out. */
export async function resetAdminPin(db: Database, actor: AdminIdentity, id: string, temporaryPin: string, cost = DEFAULT_COST) {
  if (id === actor.id) throw new AdminError("Change your own PIN under My account.");
  const [user] = await db.select().from(adminUsers).where(eq(adminUsers.id, id));
  if (!user) throw new AdminError("Administrator not found.");
  await assertNewPin(db, temporaryPin);
  await storePin(db, id, temporaryPin, true, cost);
  await logActivity(db, { actorId: actor.id, action: "admin.reset_pin", entityType: "admin_users", entityId: id, summary: `Issued a temporary PIN for ${user.email}` });
}

/**
 * Changes one's own PIN (current PIN required; for an account that has none yet, its current password). Every session
 * of the account ends, including the current one; the caller signs the user straight back in with a fresh session,
 * so no old token stays valid.
 */
export async function changeOwnPin(db: Database, actor: AdminIdentity, input: { current: string; next: string }, cost = DEFAULT_COST) {
  const [user] = await db.select().from(adminUsers).where(eq(adminUsers.id, actor.id));
  if (!user || !(await verifyPassword(input.current, user.pinHash ?? user.passwordHash))) throw new AdminError(`Your current ${user?.pinHash === null ? "password" : "PIN"} is not correct.`);
  if (input.current === input.next) throw new AdminError("Choose a PIN different from the current one.");
  await assertNewPin(db, input.next, user.id);
  await storePin(db, user.id, input.next, false, cost);
  await logActivity(db, { actorId: user.id, action: "account.pin_change", entityType: "admin_users", entityId: user.id, summary: `${user.email} ${user.pinHash ? "changed their PIN" : "set their PIN"}` });
}

/**
 * Sets an existing administrator's PIN from the command line (scripts/cms/set-pin.ts): the first PIN of an account made
 * before PIN sign-in, or recovery of a forgotten one. Nothing else about the account changes, the password included.
 */
export async function setPinFromCommandLine(db: Database, email: string, pin: string, cost = DEFAULT_COST) {
  const [user] = await db.select().from(adminUsers).where(eq(adminUsers.email, normaliseEmail(email)));
  if (!user) throw new AdminError("There is no administrator with this email address.");
  if (!user.isActive) throw new AdminError("This administrator is deactivated.");
  await assertNewPin(db, pin, user.id);
  await storePin(db, user.id, pin, false, cost);
  await logActivity(db, { actorId: null, action: "admin.set_pin", entityType: "admin_users", entityId: user.id, summary: `PIN set from the command line for ${user.email}` });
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
      hasPin: sql<boolean>`${adminUsers.pinHash} is not null`,
      mustChangePassword: adminUsers.mustChangePassword,
      createdAt: adminUsers.createdAt,
    })
    .from(adminUsers)
    .orderBy(adminUsers.createdAt);
}

