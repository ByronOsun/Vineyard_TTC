import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createAdmin, createSession, type AdminIdentity } from "@/lib/auth/service";
import type { Mailer, SendResult } from "@/lib/contact/mailer";
import { RateLimiter } from "@/lib/contact/rate-limit";
import { issueFormToken } from "@/lib/contact/spam";
import { submitContact } from "@/lib/contact/submit";
import { getDashboardStats, getLatestMessages } from "@/lib/cms/dashboard";
import { importContent } from "@/lib/cms/migration/import";
import { contactStore, orderStore } from "@/lib/inbox/store";
import type { Database } from "@/lib/db/client";
import * as t from "@/lib/db/schema";
import type { OrderMailer } from "@/lib/orders/mailer";
import { submitOrder } from "@/lib/orders/submit";
import { resetTestDatabase, testDatabaseUrl } from "./helpers";

const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    has: (name: string) => jar.has(name),
    set: (name: string, value: string) => void jar.set(name, value),
    delete: (name: string) => void jar.delete(name),
  }),
  headers: async () => new Headers({ "x-forwarded-for": "198.51.100.43" }),
  draftMode: async () => ({ isEnabled: false, enable: () => {}, disable: () => {} }),
}));
vi.mock("next/server", async (importOriginal) => ({ ...(await importOriginal<object>()), connection: async () => {} }));
vi.mock("next/cache", async (importOriginal) => ({ ...(await importOriginal<object>()), updateTag: () => {} }));
// Resend is never called for real: the retry test switches this fake between failing and succeeding.
const resendSend = vi.fn(async () => ({ data: { id: "re_retry_1" }, error: null }) as { data: { id: string } | null; error: { name: string; message: string } | null });
vi.mock("resend", () => ({ Resend: class { emails = { send: resendSend }; } }));

let db: Database;
let sql: Awaited<ReturnType<typeof resetTestDatabase>>["sql"];
let admin: AdminIdentity;
const idle = { status: "idle" } as const;
const T0 = 1_800_000_000_000;
const fd = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};
const contactForm = (o: Record<string, string> = {}) =>
  fd({ name: "Jane Doe", email: "jane@example.com", subject: "Booking", message: "Hello,\nI would like a session.\n<script>alert(1)</script>", consent: "on", website: "", token: issueFormToken(T0), idempotencyKey: randomUUID(), ...o });
const orderForm = (o: Record<string, string> = {}) =>
  fd({ slug: "the-inspired-and-indispensable-secretary", format: "ebook", quantity: "2", name: "John Otieno", email: "john@example.com", phone: "0700 000 000", address: "Should not be kept", notes: "Please call", website: "", token: issueFormToken(T0), idempotencyKey: randomUUID(), ...o });
const ok: SendResult = { ok: true, id: "re_msg_1" };
const contactDeps = (mailer: Mailer, store = contactStore(() => db)) => ({ mailer, limiter: new RateLimiter(100, 3_600_000), clientKey: "203.0.113.9", now: T0 + 10_000, log: () => {}, store });

beforeAll(async () => {
  process.env.DATABASE_URL = testDatabaseUrl();
  ({ db, sql } = await resetTestDatabase());
  expect((await importContent(db)).errors).toEqual([]);
  admin = await createAdmin(db, { email: "admin@example.com", name: "Admin", password: "river stones sing at dawn" }, null, { log2N: 12, r: 8, p: 1 });
});
afterAll(async () => {
  await sql?.end();
});
beforeEach(async () => {
  const { SESSION_COOKIE } = await import("@/lib/auth/cookie");
  jar.clear();
  jar.set(SESSION_COOKIE, (await createSession(db, admin.id, {})).token);
});

describe("contact messages are saved before the email", () => {
  it("saves the message and records the sent email", async () => {
    const mailer = vi.fn<Mailer>(async () => ok);
    const f = contactForm();
    expect(await submitContact(f, contactDeps(mailer))).toMatchObject({ status: "success" });
    const [row] = await db.select().from(t.contactEnquiries).where(eq(t.contactEnquiries.submissionKey, String(f.get("idempotencyKey"))));
    expect(row).toMatchObject({ name: "Jane Doe", email: "jane@example.com", subject: "Booking", consent: true, status: "unread", emailStatus: "sent", emailMessageId: "re_msg_1", emailError: null });
    expect(row.message).toBe("Hello,\nI would like a session.\n<script>alert(1)</script>"); // kept as text; shown as text
    expect(row.ipHash).toBeTruthy();
    expect(row.ipHash).not.toContain("203.0.113.9");
  });

  it("keeps the message and reports success when the email fails or is not configured", async () => {
    const f1 = contactForm({ subject: "Email down" });
    expect(await submitContact(f1, contactDeps(async () => ({ ok: false, error: "rate_limit_exceeded: Too many requests" })))).toMatchObject({ status: "success" });
    const f2 = contactForm({ subject: "No email set up" });
    expect(await submitContact(f2, contactDeps(async () => ({ ok: false, error: "Email is not configured", notConfigured: true })))).toMatchObject({ status: "success" });
    const [r1] = await db.select().from(t.contactEnquiries).where(eq(t.contactEnquiries.subject, "Email down"));
    const [r2] = await db.select().from(t.contactEnquiries).where(eq(t.contactEnquiries.subject, "No email set up"));
    expect(r1).toMatchObject({ emailStatus: "failed", emailError: "rate_limit_exceeded: Too many requests" });
    expect(r2).toMatchObject({ emailStatus: "not_configured" });
  });

  it("stores and emails a repeated submission once", async () => {
    const mailer = vi.fn<Mailer>(async () => ok);
    const key = randomUUID();
    // A second server instance: a fresh copy of the module (its own in-memory cache), the same database.
    vi.resetModules();
    const { submitContact: submitAgain } = await import("@/lib/contact/submit");
    expect(submitAgain).not.toBe(submitContact);
    await submitContact(contactForm({ idempotencyKey: key, subject: "Once" }), contactDeps(mailer));
    await submitAgain(contactForm({ idempotencyKey: key, subject: "Once" }), contactDeps(mailer));
    expect(await db.select().from(t.contactEnquiries).where(eq(t.contactEnquiries.subject, "Once"))).toHaveLength(1);
    expect(mailer).toHaveBeenCalledTimes(1);
  });

  it("falls back to email alone when the database is unavailable", async () => {
    const broken = { save: async () => Promise.reject(new Error("connection refused")), recordDelivery: async () => {} };
    expect(await submitContact(contactForm(), contactDeps(async () => ok, broken))).toMatchObject({ status: "success" });
    expect(await submitContact(contactForm(), contactDeps(async () => ({ ok: false, error: "down" }), broken))).toMatchObject({ status: "error" });
  });

  it("real mailer (Resend mocked): stored first, then one email to the configured recipient; a Resend failure keeps the message", async () => {
    const { resendMailer } = await import("@/lib/contact/mailer");
    vi.stubEnv("RESEND_API_KEY", "re_test_not_real");
    vi.stubEnv("RESEND_FROM_EMAIL", "Website <website@example.com>");
    vi.stubEnv("CONTACT_TO_EMAIL", "owner@example.org");
    try {
      resendSend.mockClear();
      // When Resend is called, the message is already in the database.
      let storedFirst = false;
      resendSend.mockImplementationOnce(async () => {
        storedFirst = (await db.select().from(t.contactEnquiries).where(eq(t.contactEnquiries.subject, "Through Resend"))).length === 1;
        return { data: { id: "re_live_path" }, error: null };
      });
      const key = randomUUID();
      const f = () => contactForm({ subject: "Through Resend", idempotencyKey: key });
      expect(await submitContact(f(), contactDeps(resendMailer))).toMatchObject({ status: "success" });
      expect(await submitContact(f(), contactDeps(resendMailer))).toMatchObject({ status: "success" });
      expect(storedFirst).toBe(true);
      expect(resendSend).toHaveBeenCalledTimes(1);
      expect((resendSend.mock.calls as unknown[][])[0]).toMatchObject([{ from: "Website <website@example.com>", to: "owner@example.org", replyTo: "jane@example.com" }, { idempotencyKey: `contact-form/${key}` }]);
      const saved = async (subject: string) => (await db.select().from(t.contactEnquiries).where(eq(t.contactEnquiries.subject, subject)))[0];
      expect(await saved("Through Resend")).toMatchObject({ emailStatus: "sent", emailMessageId: "re_live_path" });

      resendSend.mockResolvedValueOnce({ data: null, error: { name: "validation_error", message: "The example.com domain is not verified" } });
      const reply = await submitContact(contactForm({ subject: "Resend refuses" }), contactDeps(resendMailer));
      expect(reply).toMatchObject({ status: "success" });
      expect(JSON.stringify(reply)).not.toMatch(/deliver|notif|sent/i); // received, with no claim about the email
      expect(await saved("Resend refuses")).toMatchObject({ status: "unread", emailStatus: "failed", emailError: "validation_error: The example.com domain is not verified" });
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("stores nothing for spam (honeypot) or invalid input", async () => {
    const before = (await db.select().from(t.contactEnquiries)).length;
    await submitContact(contactForm({ website: "http://spam.example" }), contactDeps(async () => ok));
    await submitContact(contactForm({ email: "not-an-email" }), contactDeps(async () => ok));
    expect((await db.select().from(t.contactEnquiries)).length).toBe(before);
  });
});

describe("book orders are saved before the email", () => {
  it("saves the order with the book, and no address for an ebook (always one copy)", async () => {
    const mailer = vi.fn<OrderMailer>(async () => ok);
    const f = orderForm();
    const r = await submitOrder(f, { mailer, limiter: new RateLimiter(100, 3_600_000), clientKey: "203.0.113.9", now: T0 + 10_000, log: () => {}, store: orderStore(() => db) });
    expect(r).toMatchObject({ status: "success" });
    const [row] = await db.select().from(t.bookOrders).where(eq(t.bookOrders.submissionKey, String(f.get("idempotencyKey"))));
    const [book] = await db.select().from(t.books).where(eq(t.books.slug, "the-inspired-and-indispensable-secretary"));
    expect(row).toMatchObject({ bookId: book.id, bookTitle: book.title, format: "ebook", quantity: 1, name: "John Otieno", phone: "0700 000 000", address: "", notes: "Please call", emailStatus: "sent" });
  });

  it("keeps a hard-copy order when the email fails", async () => {
    const f = orderForm({ format: "hardcopy", address: "PO Box 1, Nairobi", name: "Hard Copy Buyer" });
    const r = await submitOrder(f, { mailer: async () => ({ ok: false, error: "boom" }), limiter: new RateLimiter(100, 3_600_000), clientKey: "x", now: T0 + 10_000, log: () => {}, store: orderStore(() => db) });
    expect(r).toMatchObject({ status: "success" });
    const [row] = await db.select().from(t.bookOrders).where(eq(t.bookOrders.name, "Hard Copy Buyer"));
    expect(row).toMatchObject({ address: "PO Box 1, Nairobi", emailStatus: "failed", emailError: "boom" });
  });
});

describe("inbox actions", () => {
  const actions = () => import("@/lib/inbox/actions");
  const one = async (subject: string) => (await db.select().from(t.contactEnquiries).where(eq(t.contactEnquiries.subject, subject)))[0];

  it("marks read, unread, archives and restores, logging deliberate changes only", async () => {
    const { setInboxStatusAction } = await actions();
    const m = await one("Booking");
    expect(await setInboxStatusAction(idle, fd({ kind: "contact", id: m.id, to: "read", quiet: "1" }))).toMatchObject({ status: "success" });
    expect(await one("Booking")).toMatchObject({ status: "read", readAt: expect.any(Date) });
    expect(await db.select().from(t.activityLogs).where(eq(t.activityLogs.entityId, m.id))).toHaveLength(0);
    await setInboxStatusAction(idle, fd({ kind: "contact", id: m.id, to: "unread" }));
    expect(await one("Booking")).toMatchObject({ status: "unread", readAt: null });
    const both = [m.id, (await one("Email down")).id].join(",");
    expect(await setInboxStatusAction(idle, fd({ kind: "contact", ids: both, to: "archived" }))).toMatchObject({ status: "success", message: "Archived 2." });
    expect(await one("Email down")).toMatchObject({ status: "archived", archivedAt: expect.any(Date) });
    await setInboxStatusAction(idle, fd({ kind: "contact", id: m.id, to: "restore" }));
    expect(await one("Booking")).toMatchObject({ status: "read", archivedAt: null });
    const logs = await db.select().from(t.activityLogs).where(eq(t.activityLogs.entityId, m.id));
    expect(logs.map((l) => l.action).sort()).toEqual(["inbox.archived", "inbox.restore", "inbox.unread"]);
    // The log does not repeat the sender's personal details.
    expect(JSON.stringify(logs)).not.toMatch(/Jane|jane@example/);
  });

  it("sends a failed email again: not configured, then failing, then sent", async () => {
    const { retryEmailAction } = await actions();
    const m = await one("No email set up");
    const env = { key: process.env.RESEND_API_KEY, from: process.env.RESEND_FROM_EMAIL, to: process.env.CONTACT_TO_EMAIL };
    try {
      delete process.env.RESEND_API_KEY;
      expect(await retryEmailAction(idle, fd({ kind: "contact", id: m.id }))).toMatchObject({ status: "error", message: expect.stringMatching(/not configured/) });
      process.env.RESEND_API_KEY = "re_test_not_real";
      process.env.RESEND_FROM_EMAIL = "Website <website@example.com>";
      process.env.CONTACT_TO_EMAIL = "owner@example.org";
      resendSend.mockResolvedValueOnce({ data: null, error: { name: "validation_error", message: "Invalid from" } });
      expect(await retryEmailAction(idle, fd({ kind: "contact", id: m.id }))).toMatchObject({ status: "error" });
      expect(await one("No email set up")).toMatchObject({ emailStatus: "failed", emailError: "validation_error: Invalid from" });
      expect(await retryEmailAction(idle, fd({ kind: "contact", id: m.id }))).toMatchObject({ status: "success", message: "Email sent." });
      expect(await one("No email set up")).toMatchObject({ emailStatus: "sent", emailMessageId: "re_retry_1", emailError: null });
      // Already sent: not sent twice.
      const calls = resendSend.mock.calls.length;
      expect(await retryEmailAction(idle, fd({ kind: "contact", id: m.id }))).toMatchObject({ message: "This email was already sent." });
      expect(resendSend.mock.calls.length).toBe(calls);
      const [order] = await db.select().from(t.bookOrders).where(eq(t.bookOrders.name, "Hard Copy Buyer"));
      expect(await retryEmailAction(idle, fd({ kind: "orders", id: order.id }))).toMatchObject({ status: "success" });
      const lastCall = resendSend.mock.calls.at(-1) as unknown as [{ subject: string; replyTo: string; text: string }];
      expect(lastCall[0].replyTo).toBe("john@example.com");
      expect(lastCall[0].subject).toContain("Book order");
      expect(lastCall[0].text).toContain("PO Box 1, Nairobi");
      // The API key is never stored or returned.
      expect(JSON.stringify(await db.select().from(t.contactEnquiries))).not.toContain("re_test_not_real");
    } finally {
      if (env.key === undefined) delete process.env.RESEND_API_KEY;
      else process.env.RESEND_API_KEY = env.key;
      if (env.from === undefined) delete process.env.RESEND_FROM_EMAIL;
      else process.env.RESEND_FROM_EMAIL = env.from;
      if (env.to === undefined) delete process.env.CONTACT_TO_EMAIL;
      else process.env.CONTACT_TO_EMAIL = env.to;
    }
  });

  it("deletes permanently", async () => {
    const { deleteInboxAction } = await actions();
    const m = await one("Email down");
    expect(await deleteInboxAction(idle, fd({ kind: "contact", id: m.id }))).toMatchObject({ status: "success", message: "Deleted 1." });
    expect(await one("Email down")).toBeUndefined();
  });

  it("refuses every inbox action without a session, and bad input", async () => {
    const { setInboxStatusAction, deleteInboxAction, retryEmailAction } = await actions();
    expect(await setInboxStatusAction(idle, fd({ kind: "contact", id: "not-a-uuid", to: "read" }))).toMatchObject({ status: "error", message: "Invalid request." });
    expect(await setInboxStatusAction(idle, fd({ kind: "users", id: randomUUID(), to: "read" }))).toMatchObject({ status: "error", message: "Invalid request." });
    jar.clear();
    const m = await one("Booking");
    for (const r of [
      await setInboxStatusAction(idle, fd({ kind: "contact", id: m.id, to: "archived" })),
      await deleteInboxAction(idle, fd({ kind: "contact", id: m.id })),
      await retryEmailAction(idle, fd({ kind: "contact", id: m.id })),
    ])
      expect(r).toMatchObject({ status: "error", message: expect.stringMatching(/session/) });
    expect(await one("Booking")).toMatchObject({ status: "read" });
  });
});

describe("dashboard", () => {
  it("counts from the database", async () => {
    const stats = await getDashboardStats(db);
    const unreadContact = (await db.select().from(t.contactEnquiries).where(eq(t.contactEnquiries.status, "unread"))).length;
    const unreadOrders = (await db.select().from(t.bookOrders).where(eq(t.bookOrders.status, "unread"))).length;
    const publishedPages = (await db.select().from(t.pages).where(eq(t.pages.status, "published"))).length;
    expect(stats).toMatchObject({ publishedPages, liveArticles: 1, scheduledArticles: 0, servicesCount: 4, teamCount: 3, booksCount: 4, mediaCount: 29, unreadEnquiries: unreadContact, unreadOrders, unpublished: 0 });
    const problems = [...(await db.select().from(t.contactEnquiries)), ...(await db.select().from(t.bookOrders))].filter((m) => m.status !== "archived" && m.emailStatus !== "sent").length;
    expect(stats.emailProblems).toBe(problems);
    const latest = await getLatestMessages(db);
    expect(latest.length).toBeGreaterThan(0);
    expect(latest.map((m) => m.createdAt.getTime())).toEqual([...latest.map((m) => m.createdAt.getTime())].sort((a, b) => b - a));
    expect(latest.some((m) => m.kind === "orders" && m.title.startsWith("Order: "))).toBe(true);
  });
});
