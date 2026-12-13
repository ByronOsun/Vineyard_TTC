import { eq, ne } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  authenticate,
  changeOwnPin,
  countActiveAdmins,
  createAdmin,
  createSession,
  LOGIN_WINDOW_MS,
  MAX_FAILURES_PER_IP,
  MAX_FAILURES_PER_IP_PER_DAY,
  MAX_FAILURES_SITE_PER_HOUR,
  resetAdminPin,
  revokeSession,
  SESSION_ABSOLUTE_MS,
  SESSION_IDLE_MS,
  setPinFromCommandLine,
  updateAdmin,
  validateSession,
  type AdminIdentity,
} from "@/lib/auth/service";
import { hashPassword } from "@/lib/auth/password";
import { PIN_UNSUITABLE_MESSAGE } from "@/lib/auth/pin";
import type { Database } from "@/lib/db/client";
import { activityLogs, adminSessions, adminUsers, loginAttempts } from "@/lib/db/schema";
import { resetTestDatabase, testDatabaseUrl, uniquePin } from "./helpers";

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
const OWNER_PIN = "48205913";
const COLLEAGUE_PIN = "7302958146";
const WRONG = "60417259";
const IP = "ip-hash-test";

let db: Database;
let sql: Awaited<ReturnType<typeof resetTestDatabase>>["sql"];
let owner: AdminIdentity;
let colleague: AdminIdentity;

beforeAll(async () => {
  process.env.DATABASE_URL = testDatabaseUrl(); // getDatabase() in the Server Actions uses the test database
  ({ db, sql } = await resetTestDatabase());
  owner = await createAdmin(db, { email: "Owner@Example.com", name: "Owner", pin: OWNER_PIN }, null, FAST);
  colleague = await createAdmin(db, { email: "editor@example.com", name: "Second Admin", pin: COLLEAGUE_PIN }, owner.id, FAST);
});
afterAll(async () => {
  await sql?.end();
});
beforeEach(async () => {
  await db.delete(loginAttempts);
  await db.update(adminUsers).set({ failedLoginCount: 0, lockedUntil: null });
});

describe("bootstrap", () => {
  it("stores emails in lower case, gives every account the one Administrator role, and counts active administrators", async () => {
    expect(owner.email).toBe("owner@example.com");
    expect([owner.role, colleague.role]).toEqual(["admin", "admin"]);
    expect(await countActiveAdmins(db)).toBe(2);
  });
  it("rejects duplicate emails and weak PINs", async () => {
    await expect(createAdmin(db, { email: "owner@example.com", name: "X", pin: uniquePin() }, null, FAST)).rejects.toThrow(/already exists/);
    await expect(createAdmin(db, { email: "new@example.com", name: "X", pin: "1234" }, null, FAST)).rejects.toThrow(/8 to 12 digits/);
    await expect(createAdmin(db, { email: "new@example.com", name: "X", pin: "14021985" }, null, FAST)).rejects.toThrow(PIN_UNSUITABLE_MESSAGE);
  });
  it("does not let two administrators share a PIN, and does not say that it is taken", async () => {
    await expect(createAdmin(db, { email: "new@example.com", name: "X", pin: OWNER_PIN }, null, FAST)).rejects.toThrow(PIN_UNSUITABLE_MESSAGE);
    await expect(changeOwnPin(db, colleague, { current: COLLEAGUE_PIN, next: OWNER_PIN }, FAST)).rejects.toThrow(PIN_UNSUITABLE_MESSAGE);
  });
});

describe("login", () => {
  const signIn = (pin: string, ipHash = IP, now?: Date) => authenticate(db, { pin, ipHash }, now);
  const fail = async (times: number, ipHash: (i: number) => string, createdAt = new Date()) => {
    for (let i = 0; i < times; i++) await db.insert(loginAttempts).values({ email: "", ipHash: ipHash(i), succeeded: false, createdAt });
  };

  it("the PIN alone identifies the administrator, and the sign-in is recorded", async () => {
    expect(await signIn(OWNER_PIN)).toMatchObject({ ok: true, admin: { id: owner.id } });
    expect(await signIn(COLLEAGUE_PIN)).toMatchObject({ ok: true, admin: { id: colleague.id } });
    const [u] = await db.select().from(adminUsers).where(eq(adminUsers.id, owner.id));
    expect(u.lastLoginAt).not.toBeNull();
    expect(u.pinHash).toMatch(/^scrypt\$/);
    expect(u.pinHash).not.toContain(OWNER_PIN);
  });
  it("gives the same answer for a wrong PIN, a deactivated account and an account's old password", async () => {
    const pin = uniquePin();
    const temp = await createAdmin(db, { email: "temp@example.com", name: "Temp", pin }, null, FAST);
    await db.update(adminUsers).set({ isActive: false }).where(eq(adminUsers.id, temp.id));
    for (const p of [WRONG, pin, "river stones sing at dawn"]) expect(await signIn(p)).toEqual({ ok: false, reason: "invalid" });
  });
  it(`locks a network after ${MAX_FAILURES_PER_IP} wrong PINs, even with the right PIN, for 15 minutes`, async () => {
    for (let i = 0; i < MAX_FAILURES_PER_IP; i++) expect(await signIn(WRONG)).toEqual({ ok: false, reason: "invalid" });
    expect(await signIn(OWNER_PIN)).toEqual({ ok: false, reason: "rate_limited" });
    expect((await signIn(OWNER_PIN, "other-network")).ok).toBe(true);
    expect((await signIn(OWNER_PIN, IP, new Date(Date.now() + LOGIN_WINDOW_MS + 1000))).ok).toBe(true);
  });
  it("simultaneous guesses cannot slip past the limit", async () => {
    const results = await Promise.all(Array.from({ length: 30 }, () => signIn(WRONG, "burst")));
    expect(results.filter((r) => !r.ok && r.reason === "invalid").length).toBeLessThanOrEqual(MAX_FAILURES_PER_IP);
  });
  it(`allows a network ${MAX_FAILURES_PER_IP_PER_DAY} wrong PINs a day however slowly they come`, async () => {
    await fail(MAX_FAILURES_PER_IP_PER_DAY, () => "slow", new Date(Date.now() - 2 * 60 * 60 * 1000));
    expect(await signIn(OWNER_PIN, "slow")).toEqual({ ok: false, reason: "rate_limited" });
  });
  it(`after ${MAX_FAILURES_SITE_PER_HOUR} wrong PINs in an hour from many networks, only networks that signed in before may try`, async () => {
    expect((await signIn(OWNER_PIN, "office")).ok).toBe(true);
    await fail(MAX_FAILURES_SITE_PER_HOUR, (i) => `botnet-${i}`);
    expect(await signIn(OWNER_PIN, "never-seen")).toEqual({ ok: false, reason: "rate_limited" });
    expect((await signIn(OWNER_PIN, "office")).ok).toBe(true);
  });
  it("blocked attempts do not count as guesses, so hammering from one network does not lock the whole site", async () => {
    for (let i = 0; i < MAX_FAILURES_SITE_PER_HOUR + 5; i++) await signIn(WRONG, "hammer");
    expect((await db.select().from(loginAttempts)).length).toBe(MAX_FAILURES_PER_IP);
    expect((await signIn(OWNER_PIN, "never-seen")).ok).toBe(true);
  });
  it("never writes a PIN, right or wrong, to the attempts or the activity log", async () => {
    await signIn(WRONG);
    await signIn(OWNER_PIN);
    const stored = JSON.stringify([await db.select().from(activityLogs), await db.select().from(loginAttempts), await db.select().from(adminUsers)]);
    for (const pin of [WRONG, OWNER_PIN, COLLEAGUE_PIN]) expect(stored).not.toContain(pin);
  });
});

describe("an account from before PIN sign-in", () => {
  const PASSWORD = "river stones sing at dawn";
  const legacy = async (email: string) => {
    const [u] = await db.insert(adminUsers).values({ email, name: "Existing Admin", role: "admin", passwordHash: await hashPassword(PASSWORD, FAST) }).returning();
    return u;
  };
  it("keeps everything when its first PIN is set from the command line, and its sessions end", async () => {
    const before = await legacy("existing@example.com");
    const { token } = await createSession(db, before.id, {}, new Date(Date.now() - 5000));
    await expect(setPinFromCommandLine(db, "nobody@example.com", uniquePin(), FAST)).rejects.toThrow(/no administrator/);
    await expect(setPinFromCommandLine(db, before.email, "12345678", FAST)).rejects.toThrow(PIN_UNSUITABLE_MESSAGE);
    const pin = uniquePin();
    await setPinFromCommandLine(db, " Existing@Example.com ", pin, FAST);
    const [after] = await db.select().from(adminUsers).where(eq(adminUsers.id, before.id));
    const kept = ({ id, email, name, role, isActive, passwordHash, createdAt, mustChangePassword }: typeof before) => ({ id, email, name, role, isActive, passwordHash, createdAt, mustChangePassword });
    expect(kept(after)).toEqual(kept(before));
    expect(await validateSession(db, token)).toBeNull();
    expect(await authenticate(db, { pin, ipHash: IP })).toMatchObject({ ok: true, admin: { id: before.id, mustChangePassword: false } });
  });
  it("can also set it while still signed in, confirming with its password", async () => {
    const u = await legacy("signed-in@example.com");
    const { token } = await createSession(db, u.id, {});
    const me = (await validateSession(db, token))!.admin;
    expect(me.hasPin).toBe(false);
    const pin = uniquePin();
    await expect(changeOwnPin(db, me, { current: "not my password", next: pin }, FAST)).rejects.toThrow(/password is not correct/);
    await changeOwnPin(db, me, { current: PASSWORD, next: pin }, FAST);
    expect((await authenticate(db, { pin, ipHash: IP })).ok).toBe(true);
    // From then on the password proves nothing.
    await expect(changeOwnPin(db, { ...me, hasPin: true }, { current: PASSWORD, next: uniquePin() }, FAST)).rejects.toThrow(/PIN is not correct/);
  });
});

describe("sessions", () => {
  it("stores only a hash of the token and validates it", async () => {
    const { token } = await createSession(db, owner.id, { ipHash: IP });
    const rows = await db.select().from(adminSessions);
    expect(JSON.stringify(rows)).not.toContain(token);
    expect((await validateSession(db, token))?.admin.id).toBe(owner.id);
    expect(await validateSession(db, token + "x")).toBeNull();
    expect(await validateSession(db, undefined)).toBeNull();
  });
  it("expires after 30 minutes without activity", async () => {
    const t0 = new Date();
    const { token } = await createSession(db, owner.id, {}, t0);
    expect(await validateSession(db, token, new Date(t0.getTime() + SESSION_IDLE_MS - 1000))).not.toBeNull();
    // The check above touched the session; idle time counts from there.
    expect(await validateSession(db, token, new Date(t0.getTime() + 2 * SESSION_IDLE_MS + 1000))).toBeNull();
  });
  it("expires 8 hours after sign-in even when active", async () => {
    const t0 = new Date();
    const { token } = await createSession(db, owner.id, {}, t0);
    let t = t0.getTime();
    while (t < t0.getTime() + SESSION_ABSOLUTE_MS - SESSION_IDLE_MS) {
      t += SESSION_IDLE_MS - 60_000;
      expect(await validateSession(db, token, new Date(t))).not.toBeNull();
    }
    expect(await validateSession(db, token, new Date(t0.getTime() + SESSION_ABSOLUTE_MS + 1))).toBeNull();
  });
  it("ends on logout", async () => {
    const { token } = await createSession(db, owner.id, {});
    await revokeSession(db, token);
    expect(await validateSession(db, token)).toBeNull();
  });
  it("ends all sessions when the PIN changes; the old PIN stops working", async () => {
    const a = await createSession(db, colleague.id, {}, new Date(Date.now() - 5000));
    const b = await createSession(db, colleague.id, {}, new Date(Date.now() - 5000));
    const next = uniquePin();
    await expect(changeOwnPin(db, colleague, { current: WRONG, next }, FAST)).rejects.toThrow(/PIN is not correct/);
    await changeOwnPin(db, colleague, { current: COLLEAGUE_PIN, next }, FAST);
    expect(await validateSession(db, a.token)).toBeNull();
    expect(await validateSession(db, b.token)).toBeNull();
    expect((await authenticate(db, { pin: COLLEAGUE_PIN, ipHash: IP })).ok).toBe(false);
    expect((await authenticate(db, { pin: next, ipHash: IP })).ok).toBe(true);
    await changeOwnPin(db, colleague, { current: next, next: COLLEAGUE_PIN }, FAST);
  });
  it("ends when the account is deactivated", async () => {
    const other = await createAdmin(db, { email: "deact@example.com", name: "Deact", pin: uniquePin() }, null, FAST);
    const { token } = await createSession(db, other.id, {});
    await updateAdmin(db, owner, other.id, { isActive: false });
    expect(await validateSession(db, token)).toBeNull();
  });
});

describe("administrator management", () => {
  it("does not let an administrator deactivate themselves", async () => {
    await expect(updateAdmin(db, owner, owner.id, { isActive: false })).rejects.toThrow(/yourself/);
  });
  it("always keeps one active administrator", async () => {
    // Deactivate everyone except the owner, then try to deactivate the owner from another identity.
    await db.update(adminUsers).set({ isActive: false }).where(ne(adminUsers.id, owner.id));
    await expect(updateAdmin(db, colleague, owner.id, { isActive: false })).rejects.toThrow(/at least one/);
    await db.update(adminUsers).set({ isActive: true });
  });
  it("a temporary PIN requires a change and signs the account out; one's own PIN is never reset this way", async () => {
    const { token } = await createSession(db, colleague.id, {}, new Date(Date.now() - 5000));
    const temporary = uniquePin();
    await resetAdminPin(db, owner, colleague.id, temporary, FAST);
    expect(await validateSession(db, token)).toBeNull();
    expect(await authenticate(db, { pin: temporary, ipHash: IP })).toMatchObject({ ok: true, admin: { id: colleague.id, mustChangePassword: true } });
    await expect(resetAdminPin(db, owner, owner.id, uniquePin(), FAST)).rejects.toThrow(/My account/);
    await changeOwnPin(db, colleague, { current: temporary, next: COLLEAGUE_PIN }, FAST);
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
    const r = await createAdminAction({ status: "idle" }, form({ email: "x@example.com", name: "X", pin: uniquePin() }));
    expect(r).toMatchObject({ status: "error", message: expect.stringMatching(/session has ended/) });
  });

  it("refuses an administrator who has not yet replaced a temporary PIN, and logs the denial", async () => {
    await db.update(adminUsers).set({ mustChangePassword: true }).where(eq(adminUsers.id, colleague.id));
    await signIn(colleague.id);
    const { createAdminAction } = await import("@/lib/auth/actions");
    const r = await createAdminAction({ status: "idle" }, form({ email: "sneaky@example.com", name: "Sneaky", pin: uniquePin() }));
    expect(r).toMatchObject({ status: "error", message: expect.stringMatching(/permission/) });
    expect(await db.select().from(adminUsers).where(eq(adminUsers.email, "sneaky@example.com"))).toHaveLength(0);
    const denied = await db.select().from(activityLogs).where(eq(activityLogs.action, "access.denied"));
    expect(denied.some((d) => d.actorId === colleague.id)).toBe(true);
    await db.update(adminUsers).set({ mustChangePassword: false }).where(eq(adminUsers.id, colleague.id));
  });

  it("refuses a deactivated administrator's session, even for changes to someone else", async () => {
    const gone = await createAdmin(db, { email: "gone@example.com", name: "Gone", pin: uniquePin() }, null, FAST);
    await signIn(gone.id);
    await db.update(adminUsers).set({ isActive: false }).where(eq(adminUsers.id, gone.id));
    const { updateAdminAction } = await import("@/lib/auth/actions");
    const r = await updateAdminAction({ status: "idle" }, form({ id: owner.id, name: "Hacked", isActive: "on" }));
    expect(r).toMatchObject({ status: "error", message: expect.stringMatching(/session has ended/) });
    const [u] = await db.select().from(adminUsers).where(eq(adminUsers.id, owner.id));
    expect(u.name).toBe("Owner");
  });

  it("lets an administrator create another administrator with a forced PIN change", async () => {
    await signIn(owner.id);
    const { createAdminAction } = await import("@/lib/auth/actions");
    const r = await createAdminAction({ status: "idle" }, form({ email: "colleague@example.com", name: "Colleague", pin: uniquePin() }));
    expect(r.status).toBe("success");
    const [u] = await db.select().from(adminUsers).where(eq(adminUsers.email, "colleague@example.com"));
    expect([u.role, u.mustChangePassword]).toEqual(["admin", true]);
  });

  it("login sets a session cookie and redirects; a wrong PIN gets a plain message and no cookie", async () => {
    jar.clear();
    const { loginAction } = await import("@/lib/auth/actions");
    const bad = await loginAction({ status: "idle" }, form({ pin: WRONG }));
    expect(bad).toEqual({ status: "error", message: "That PIN is not correct." });
    expect(jar.size).toBe(0);
    await expect(loginAction({ status: "idle" }, form({ pin: " 4820 5913 ", next: "https://evil.example" }))).rejects.toMatchObject({
      digest: expect.stringContaining("/admin/dashboard"),
    });
    expect(jar.size).toBe(1);
    expect(JSON.stringify([...jar])).not.toContain(OWNER_PIN);
  });

  it("an impossible PIN, or an email and password, is refused without using up an attempt", async () => {
    const { loginAction } = await import("@/lib/auth/actions");
    for (const f of [form({ pin: "123" }), form({ pin: "abcdefgh" }), form({ email: "owner@example.com", password: OWNER_PIN })])
      expect(await loginAction({ status: "idle" }, f)).toEqual({ status: "error", message: "Enter your PIN (8 to 12 digits)." });
    expect(await db.select().from(loginAttempts)).toHaveLength(0);
  });

  it("the lock-out message says to wait and nothing about accounts", async () => {
    const { loginAction } = await import("@/lib/auth/actions");
    for (let i = 0; i < MAX_FAILURES_PER_IP; i++) await loginAction({ status: "idle" }, form({ pin: WRONG }));
    expect(await loginAction({ status: "idle" }, form({ pin: OWNER_PIN }))).toEqual({ status: "error", message: "Too many sign-in attempts. Please wait at least 15 minutes and try again." });
  });

  it("changing the PIN signs this browser back in; the list of administrators carries no hashes", async () => {
    await signIn(colleague.id);
    const { changePinAction } = await import("@/lib/auth/actions");
    const next = uniquePin();
    expect(await changePinAction({ status: "idle" }, form({ current: COLLEAGUE_PIN, next, confirm: WRONG }))).toMatchObject({ status: "error", message: "The new PINs do not match." });
    const old = [...jar.values()][0];
    await expect(changePinAction({ status: "idle" }, form({ current: COLLEAGUE_PIN, next, confirm: next }))).rejects.toMatchObject({ digest: expect.stringContaining("/admin/dashboard?pin=changed") });
    expect(await validateSession(db, old)).toBeNull();
    expect((await validateSession(db, [...jar.values()][0]))?.admin.id).toBe(colleague.id);
    const { listAdmins } = await import("@/lib/auth/service");
    const listed = await listAdmins(db);
    expect(listed.every((a) => typeof a.hasPin === "boolean")).toBe(true);
    expect(JSON.stringify(listed)).not.toMatch(/scrypt|hash/i);
  });
});
