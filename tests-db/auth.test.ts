import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  authenticate,
  changeOwnPassword,
  countActiveSuperAdmins,
  createAdmin,
  createSession,
  LOGIN_WINDOW_MS,
  MAX_FAILURES_PER_EMAIL,
  MAX_FAILURES_PER_IP,
  resetAdminPassword,
  revokeSession,
  SESSION_ABSOLUTE_MS,
  SESSION_IDLE_MS,
  updateAdmin,
  validateSession,
  type AdminIdentity,
} from "@/lib/auth/service";
import type { Database } from "@/lib/db/client";
import { activityLogs, adminSessions, adminUsers, loginAttempts } from "@/lib/db/schema";
import { resetTestDatabase, testDatabaseUrl } from "./helpers";

// The Server Actions read cookies/headers through next/headers: give them a fake request.
const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    has: (name: string) => jar.has(name),
    set: (name: string, value: string) => void jar.set(name, value),
    delete: (name: string) => void jar.delete(name),
  }),
  headers: async () => new Headers({ "x-forwarded-for": "198.51.100.20", "user-agent": "vitest" }),
}));
vi.mock("next/server", async (importOriginal) => ({ ...(await importOriginal<object>()), connection: async () => {} }));

const FAST = { log2N: 12, r: 8, p: 1 };
const PASSWORD = "river stones sing at dawn";
const IP = "ip-hash-test";

let db: Database;
let sql: Awaited<ReturnType<typeof resetTestDatabase>>["sql"];
let superAdmin: AdminIdentity;
let editor: AdminIdentity;

beforeAll(async () => {
  process.env.DATABASE_URL = testDatabaseUrl(); // getDatabase() in the Server Actions uses the test database
  ({ db, sql } = await resetTestDatabase());
  superAdmin = await createAdmin(db, { email: "Owner@Example.com", name: "Owner", password: PASSWORD, role: "super_admin" }, null, FAST);
  editor = await createAdmin(db, { email: "editor@example.com", name: "Eddie Editor", password: PASSWORD, role: "editor" }, superAdmin.id, FAST);
});
afterAll(async () => {
  await sql?.end();
});
beforeEach(async () => {
  await db.delete(loginAttempts);
  await db.update(adminUsers).set({ failedLoginCount: 0, lockedUntil: null });
});

describe("bootstrap", () => {
  it("stores emails in lower case and counts active Super Administrators", async () => {
    expect(superAdmin.email).toBe("owner@example.com");
    expect(await countActiveSuperAdmins(db)).toBe(1);
  });
  it("rejects duplicate emails and weak passwords", async () => {
    await expect(createAdmin(db, { email: "owner@example.com", name: "X", password: PASSWORD, role: "editor" }, null, FAST)).rejects.toThrow(/already exists/);
    await expect(createAdmin(db, { email: "new@example.com", name: "X", password: "short", role: "editor" }, null, FAST)).rejects.toThrow(/12 characters/);
  });
});

describe("login", () => {
  it("accepts the right password (case-insensitive email) and records the sign-in", async () => {
    const r = await authenticate(db, { email: "  OWNER@example.com ", password: PASSWORD, ipHash: IP });
    expect(r.ok).toBe(true);
    const [u] = await db.select().from(adminUsers).where(eq(adminUsers.id, superAdmin.id));
    expect(u.lastLoginAt).not.toBeNull();
  });
  it("gives the same answer for a wrong password and an unknown email", async () => {
    expect(await authenticate(db, { email: "owner@example.com", password: "wrong password!!", ipHash: IP })).toEqual({ ok: false, reason: "invalid" });
    expect(await authenticate(db, { email: "nobody@example.com", password: PASSWORD, ipHash: IP })).toEqual({ ok: false, reason: "invalid" });
  });
  it("refuses deactivated accounts with the same generic answer", async () => {
    const temp = await createAdmin(db, { email: "temp@example.com", name: "Temp", password: PASSWORD, role: "editor" }, null, FAST);
    await db.update(adminUsers).set({ isActive: false }).where(eq(adminUsers.id, temp.id));
    expect(await authenticate(db, { email: "temp@example.com", password: PASSWORD, ipHash: IP })).toEqual({ ok: false, reason: "invalid" });
  });
  it(`locks an email after ${MAX_FAILURES_PER_EMAIL} failures, even against the right password`, async () => {
    for (let i = 0; i < MAX_FAILURES_PER_EMAIL; i++) await authenticate(db, { email: "editor@example.com", password: "wrong password!!", ipHash: `ip-${i}` });
    expect(await authenticate(db, { email: "editor@example.com", password: PASSWORD, ipHash: "fresh-ip" })).toEqual({ ok: false, reason: "rate_limited" });
    const [u] = await db.select().from(adminUsers).where(eq(adminUsers.id, editor.id));
    expect(u.lockedUntil!.getTime()).toBeGreaterThan(Date.now());
  });
  it("applies the same limit to unknown emails (no account enumeration)", async () => {
    for (let i = 0; i < MAX_FAILURES_PER_EMAIL; i++) await authenticate(db, { email: "ghost@example.com", password: "x", ipHash: `g-${i}` });
    expect((await authenticate(db, { email: "ghost@example.com", password: "x", ipHash: "g-new" })).ok).toBe(false);
    expect(await authenticate(db, { email: "ghost@example.com", password: "x", ipHash: "g-new" })).toEqual({ ok: false, reason: "rate_limited" });
  });
  it(`blocks an IP after ${MAX_FAILURES_PER_IP} failures across emails`, async () => {
    for (let i = 0; i < MAX_FAILURES_PER_IP; i++) await authenticate(db, { email: `spray${i}@example.com`, password: "x", ipHash: "spray-ip" });
    expect(await authenticate(db, { email: "owner@example.com", password: PASSWORD, ipHash: "spray-ip" })).toEqual({ ok: false, reason: "rate_limited" });
    expect((await authenticate(db, { email: "owner@example.com", password: PASSWORD, ipHash: "other-ip" })).ok).toBe(true);
  });
  it("forgets failures after the window", async () => {
    const past = new Date(Date.now() - LOGIN_WINDOW_MS - 1000);
    for (let i = 0; i < MAX_FAILURES_PER_EMAIL; i++) await db.insert(loginAttempts).values({ email: "owner@example.com", ipHash: "old", succeeded: false, createdAt: past });
    expect((await authenticate(db, { email: "owner@example.com", password: PASSWORD, ipHash: IP })).ok).toBe(true);
  });
  it("never writes the password into the activity log", async () => {
    await authenticate(db, { email: "owner@example.com", password: "my-secret-guess-123", ipHash: IP });
    const logs = await db.select().from(activityLogs);
    expect(JSON.stringify(logs)).not.toContain("my-secret-guess-123");
    expect(JSON.stringify(logs)).not.toContain(PASSWORD);
  });
});

describe("sessions", () => {
  it("stores only a hash of the token and validates it", async () => {
    const { token } = await createSession(db, superAdmin.id, { ipHash: IP });
    const rows = await db.select().from(adminSessions);
    expect(JSON.stringify(rows)).not.toContain(token);
    expect((await validateSession(db, token))?.admin.id).toBe(superAdmin.id);
    expect(await validateSession(db, token + "x")).toBeNull();
    expect(await validateSession(db, undefined)).toBeNull();
  });
  it("expires after 30 minutes without activity", async () => {
    const t0 = new Date();
    const { token } = await createSession(db, superAdmin.id, {}, t0);
    expect(await validateSession(db, token, new Date(t0.getTime() + SESSION_IDLE_MS - 1000))).not.toBeNull();
    // The check above touched the session; idle time counts from there.
    expect(await validateSession(db, token, new Date(t0.getTime() + 2 * SESSION_IDLE_MS + 1000))).toBeNull();
  });
  it("expires 8 hours after sign-in even when active", async () => {
    const t0 = new Date();
    const { token } = await createSession(db, superAdmin.id, {}, t0);
    let t = t0.getTime();
    while (t < t0.getTime() + SESSION_ABSOLUTE_MS - SESSION_IDLE_MS) {
      t += SESSION_IDLE_MS - 60_000;
      expect(await validateSession(db, token, new Date(t))).not.toBeNull();
    }
    expect(await validateSession(db, token, new Date(t0.getTime() + SESSION_ABSOLUTE_MS + 1))).toBeNull();
  });
  it("ends on logout", async () => {
    const { token } = await createSession(db, superAdmin.id, {});
    await revokeSession(db, token);
    expect(await validateSession(db, token)).toBeNull();
  });
  it("ends all sessions when the password changes", async () => {
    const a = await createSession(db, editor.id, {}, new Date(Date.now() - 5000));
    const b = await createSession(db, editor.id, {}, new Date(Date.now() - 5000));
    await changeOwnPassword(db, editor, { current: PASSWORD, next: "a new and different phrase" }, FAST);
    expect(await validateSession(db, a.token)).toBeNull();
    expect(await validateSession(db, b.token)).toBeNull();
    expect((await authenticate(db, { email: "editor@example.com", password: "a new and different phrase", ipHash: IP })).ok).toBe(true);
    await changeOwnPassword(db, editor, { current: "a new and different phrase", next: PASSWORD }, FAST);
  });
  it("ends when the account is deactivated", async () => {
    const other = await createAdmin(db, { email: "deact@example.com", name: "Deact", password: PASSWORD, role: "editor" }, null, FAST);
    const { token } = await createSession(db, other.id, {});
    await updateAdmin(db, superAdmin, other.id, { isActive: false });
    expect(await validateSession(db, token)).toBeNull();
  });
});

describe("administrator management", () => {
  it("does not let an administrator deactivate themselves or change their own role", async () => {
    await expect(updateAdmin(db, superAdmin, superAdmin.id, { isActive: false })).rejects.toThrow(/yourself/);
    await expect(updateAdmin(db, superAdmin, superAdmin.id, { role: "editor" })).rejects.toThrow(/yourself/);
  });
  it("always keeps one active Super Administrator", async () => {
    const second = await createAdmin(db, { email: "second@example.com", name: "Second", password: PASSWORD, role: "super_admin" }, null, FAST);
    await updateAdmin(db, second, superAdmin.id, { role: "content_admin" });
    await expect(updateAdmin(db, superAdmin, second.id, { isActive: false })).rejects.toThrow(/at least one/);
    await updateAdmin(db, second, superAdmin.id, { role: "super_admin" });
  });
  it("a temporary password requires a change and signs the account out", async () => {
    const { token } = await createSession(db, editor.id, {}, new Date(Date.now() - 5000));
    await resetAdminPassword(db, superAdmin, editor.id, "temporary pass phrase", FAST);
    expect(await validateSession(db, token)).toBeNull();
    const r = await authenticate(db, { email: "editor@example.com", password: "temporary pass phrase", ipHash: IP });
    expect(r.ok && r.admin.mustChangePassword).toBe(true);
    await db.update(adminUsers).set({ mustChangePassword: false }).where(eq(adminUsers.id, editor.id));
    await resetAdminPassword(db, superAdmin, superAdmin.id, PASSWORD, FAST); // own reset: no forced change
    const [self] = await db.select().from(adminUsers).where(eq(adminUsers.id, superAdmin.id));
    expect(self.mustChangePassword).toBe(false);
    await changeOwnPassword(db, editor, { current: "temporary pass phrase", next: PASSWORD }, FAST);
  });
});

describe("Server Actions check the session and role on the server", () => {
  const form = (o: Record<string, string>) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(o)) f.set(k, v);
    return f;
  };
  const signIn = async (id: string) => {
    const { SESSION_COOKIE } = await import("@/lib/auth/cookie");
    const { token } = await createSession(db, id, {});
    jar.clear();
    jar.set(SESSION_COOKIE, token);
  };

  it("refuses everything without a session", async () => {
    jar.clear();
    const { createAdminAction } = await import("@/lib/auth/actions");
    const r = await createAdminAction({ status: "idle" }, form({ email: "x@example.com", name: "X", password: PASSWORD, role: "super_admin" }));
    expect(r).toMatchObject({ status: "error", message: expect.stringMatching(/session has ended/) });
  });

  it("refuses an Editor creating administrators, and logs the denial", async () => {
    await signIn(editor.id);
    const { createAdminAction } = await import("@/lib/auth/actions");
    const r = await createAdminAction({ status: "idle" }, form({ email: "sneaky@example.com", name: "Sneaky", password: PASSWORD, role: "super_admin" }));
    expect(r).toMatchObject({ status: "error", message: expect.stringMatching(/permission/) });
    expect(await db.select().from(adminUsers).where(eq(adminUsers.email, "sneaky@example.com"))).toHaveLength(0);
    const denied = await db.select().from(activityLogs).where(eq(activityLogs.action, "access.denied"));
    expect(denied.some((d) => d.actorId === editor.id)).toBe(true);
  });

  it("refuses an Editor changing another administrator's role (cross-user access)", async () => {
    await signIn(editor.id);
    const { updateAdminAction } = await import("@/lib/auth/actions");
    const r = await updateAdminAction({ status: "idle" }, form({ id: superAdmin.id, name: "Hacked", role: "editor", isActive: "on" }));
    expect(r.status).toBe("error");
    const [u] = await db.select().from(adminUsers).where(eq(adminUsers.id, superAdmin.id));
    expect([u.name, u.role]).toEqual(["Owner", "super_admin"]);
  });

  it("lets a Super Administrator create an administrator with a forced password change", async () => {
    await signIn(superAdmin.id);
    const { createAdminAction } = await import("@/lib/auth/actions");
    const r = await createAdminAction({ status: "idle" }, form({ email: "content@example.com", name: "Content Admin", password: PASSWORD, role: "content_admin" }));
    expect(r.status).toBe("success");
    const [u] = await db.select().from(adminUsers).where(eq(adminUsers.email, "content@example.com"));
    expect([u.role, u.mustChangePassword]).toEqual(["content_admin", true]);
  });

  it("login sets a session cookie and redirects; wrong passwords get the generic message", async () => {
    jar.clear();
    const { loginAction } = await import("@/lib/auth/actions");
    const bad = await loginAction({ status: "idle" }, form({ email: "owner@example.com", password: "nope nope nope" }));
    expect(bad).toEqual({ status: "error", message: "The email address or password is not correct." });
    await expect(loginAction({ status: "idle" }, form({ email: "owner@example.com", password: PASSWORD, next: "https://evil.example" }))).rejects.toMatchObject({
      digest: expect.stringContaining("/admin/dashboard"),
    });
    expect(jar.size).toBe(1);
  });
});
