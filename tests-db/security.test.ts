import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { eq, sql as dsql } from "drizzle-orm";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createAdmin, createSession, type AdminIdentity } from "@/lib/auth/service";
import { importContent } from "@/lib/cms/migration/import";
import { getWorkingCopy } from "@/lib/cms/publishing";
import type { Database } from "@/lib/db/client";
import * as t from "@/lib/db/schema";
import { resetTestDatabase, testDatabaseUrl } from "./helpers";

/**
 * Stage 9 security suite. Every Server Action in the code base is found automatically, so a new action that forgets
 * its session check fails this test without anyone having to remember to add it.
 */

const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    has: (name: string) => jar.has(name),
    set: (name: string, value: string) => void jar.set(name, value),
    delete: (name: string) => void jar.delete(name),
  }),
  headers: async () => new Headers({ "x-forwarded-for": "198.51.100.44" }),
  draftMode: async () => ({ isEnabled: false, enable: () => {}, disable: () => {} }),
}));
vi.mock("next/server", async (importOriginal) => ({ ...(await importOriginal<object>()), connection: async () => {} }));
vi.mock("next/cache", async (importOriginal) => ({ ...(await importOriginal<object>()), updateTag: () => {} }));
vi.mock("next/navigation", async (importOriginal) => ({ ...(await importOriginal<object>()), redirect: (to: string) => Promise.reject(Object.assign(new Error("NEXT_REDIRECT"), { digest: `NEXT_REDIRECT;${to}` })) }));
vi.mock("resend", () => ({ Resend: class { emails = { send: async () => ({ data: { id: "x" }, error: null }) }; } }));

let db: Database;
let sql: Awaited<ReturnType<typeof resetTestDatabase>>["sql"];
let owner: AdminIdentity;
const PASSWORD = "river stones sing at dawn";
const FAST = { log2N: 12, r: 8, p: 1 };

/** Actions anyone may call (they have their own protections: rate limits, tokens, honeypots). */
const PUBLIC = new Set(["loginAction", "logoutAction", "sendContactMessage", "placeOrder"]);
/** The way out of a forced password change: allowed for a signed-in account that must change its password. */
const PASSWORD_CHANGE = new Set(["changePasswordAction"]);

type Action = (prev: unknown, form: FormData) => Promise<unknown>;

/** Every exported function of every "use server" module under app/ and lib/. */
async function discoverActions(): Promise<{ name: string; file: string; fn: Action }[]> {
  const files: string[] = [];
  for (const dir of ["app", "lib", "components"])
    for (const e of await readdir(dir, { recursive: true, withFileTypes: true }))
      if (e.isFile() && /\.(ts|tsx)$/.test(e.name)) {
        const file = path.join(e.parentPath, e.name);
        if (/^\s*["']use server["']/.test(await readFile(file, "utf8"))) files.push(file);
      }
  const found: { name: string; file: string; fn: Action }[] = [];
  for (const file of files.sort()) {
    const mod = (await import(/* @vite-ignore */ path.resolve(file))) as Record<string, unknown>;
    for (const [name, fn] of Object.entries(mod)) if (typeof fn === "function") found.push({ name, file, fn: fn as Action });
  }
  return found;
}

/** A fingerprint of all content, settings, media, inbox and account data (not sessions or logs). */
async function fingerprint(): Promise<string> {
  const tables = ["pages", "page_sections", "homepage_slides", "counters", "services", "team_members", "team_member_links", "article_categories", "articles", "books", "navigation_items", "site_settings", "seo_metadata", "media_assets", "media_usages", "content_revisions", "contact_enquiries", "book_orders"];
  const parts: string[] = [];
  for (const table of tables) {
    const [row] = (await db.execute(dsql.raw(`select count(*)::text as n, coalesce(md5(string_agg(t::text, '|' order by t::text)), '') as h from "${table}" t`))) as unknown as { n: string; h: string }[];
    parts.push(`${table}:${row.n}:${row.h}`);
  }
  const admins = await db.select({ e: t.adminUsers.email, n: t.adminUsers.name, a: t.adminUsers.isActive, h: t.adminUsers.passwordHash, m: t.adminUsers.mustChangePassword }).from(t.adminUsers).orderBy(t.adminUsers.email);
  parts.push(JSON.stringify(admins));
  return parts.join("\n");
}

let attackForm: () => Promise<FormData>;

beforeAll(async () => {
  process.env.DATABASE_URL = testDatabaseUrl();
  process.env.MEDIA_STORAGE = "local";
  process.env.MEDIA_LOCAL_DIR = path.join(process.env.TMPDIR || "/tmp", "vtc-security-media");
  ({ db, sql } = await resetTestDatabase());
  expect((await importContent(db)).errors).toEqual([]);
  owner = await createAdmin(db, { email: "owner@example.com", name: "Owner", password: PASSWORD }, null, FAST);
  await db.insert(t.contactEnquiries).values({ name: "Visitor", email: "v@example.com", subject: "Hi", message: "Hello", consent: true });
  const [article] = await db.select().from(t.articles).limit(1);
  const footer = (await getWorkingCopy(db, "site_settings", "footer")).snapshot;
  const image = await sharp({ create: { width: 20, height: 20, channels: 3, background: { r: 1, g: 2, b: 3 } } }).png().toBuffer();
  // One form with every field any action reads, each set to something that WOULD change data if allowed.
  attackForm = async () => {
    const f = new FormData();
    const set = (k: string, v: string) => f.set(k, v);
    set("type", "site_settings");
    set("id", "footer");
    set("json", JSON.stringify({ value: { ...(footer.value as object), copyright: "HACKED" } }));
    set("ids", JSON.stringify(["footer"]));
    set("menu", "main");
    set("otherId", "footer");
    set("version", "1");
    set("kind", "contact");
    set("to", "archived");
    set("op", "add");
    set("name", "HACKED");
    set("email", "attacker@example.com");
    set("password", "a strong attacker password");
    set("isActive", "on");
    set("current", PASSWORD);
    set("next", "another strong password here");
    set("confirm", "another strong password here");
    set("alt", "HACKED");
    set("folder", "hacked");
    set("entityId", article.id);
    set("archive", "1");
    f.set("file", new File([new Uint8Array(image)], "x.png", { type: "image/png" }));
    return f;
  };
});
afterAll(async () => {
  await sql?.end();
});

async function signInAs(admin: AdminIdentity) {
  const { SESSION_COOKIE } = await import("@/lib/auth/cookie");
  jar.clear();
  jar.set(SESSION_COOKIE, (await createSession(db, admin.id, {})).token);
}

const call = async (fn: Action, f: FormData) => {
  try {
    return await fn({ status: "idle" }, f);
  } catch (e) {
    return { thrown: (e as { digest?: string; message?: string }).digest ?? (e as Error).message };
  }
};

describe("every Server Action checks the session on the server", () => {
  it("finds the actions (and every one is either protected or deliberately public)", async () => {
    const actions = await discoverActions();
    expect(actions.length).toBeGreaterThanOrEqual(25);
    const names = actions.map((a) => a.name);
    for (const p of PUBLIC) expect(names).toContain(p);
  });

  const states: [string, () => Promise<void>, RegExp][] = [
    ["no session", async () => void jar.clear(), /session has ended/],
    [
      "a forged session cookie",
      async () => {
        const { SESSION_COOKIE } = await import("@/lib/auth/cookie");
        jar.clear();
        jar.set(SESSION_COOKIE, "forged-" + "a".repeat(40));
      },
      /session has ended/,
    ],
    [
      "the session of an account deactivated after signing in",
      async () => {
        const gone = await createAdmin(db, { email: `gone-${Date.now()}@example.com`, name: "Gone", password: PASSWORD }, null, FAST);
        await signInAs(gone);
        await db.update(t.adminUsers).set({ isActive: false }).where(eq(t.adminUsers.id, gone.id));
      },
      /session has ended/,
    ],
    [
      "an account that must still change a temporary password",
      async () => {
        const temp = await createAdmin(db, { email: `temp-${Date.now()}@example.com`, name: "Temp", password: PASSWORD }, null, FAST);
        await db.update(t.adminUsers).set({ mustChangePassword: true }).where(eq(t.adminUsers.id, temp.id));
        await signInAs(temp);
      },
      /permission/,
    ],
  ];

  for (const [state, enter, expected] of states)
    it(`refuses every protected action with ${state}, and changes nothing`, async () => {
      const actions = (await discoverActions()).filter((a) => !PUBLIC.has(a.name) && !(expected.source === "permission" && PASSWORD_CHANGE.has(a.name)));
      for (const a of actions) {
        await enter();
        const before = await fingerprint();
        const result = await call(a.fn, await attackForm());
        expect(result, `${a.name} (${a.file})`).toMatchObject({ status: "error", message: expect.stringMatching(expected) });
        expect(await fingerprint(), `${a.name} changed data`).toBe(before);
      }
    });
});

describe("input validation for signed-in administrators", () => {
  it("refuses oversized and malformed payloads", async () => {
    await signInAs(owner);
    const { saveDraftAction } = await import("@/lib/cms/editor-actions");
    const f = await attackForm();
    f.set("json", JSON.stringify({ value: { copyright: "x".repeat(600_000) } }));
    expect(await saveDraftAction({ status: "idle" }, f)).toEqual({ status: "error", message: "Invalid request." });
    f.set("json", "{\"value\":");
    expect(await saveDraftAction({ status: "idle" }, f)).toEqual({ status: "error", message: "Invalid request." });
    f.set("type", "admin_users");
    f.set("json", "{}");
    expect(await saveDraftAction({ status: "idle" }, f)).toEqual({ status: "error", message: "Invalid request." });
  });

  it("ignores prototype-pollution keys and unknown fields", async () => {
    await signInAs(owner);
    const { saveDraftAction } = await import("@/lib/cms/editor-actions");
    const footer = (await getWorkingCopy(db, "site_settings", "footer")).snapshot.value as Record<string, unknown>;
    const f = await attackForm();
    f.set("type", "site_settings");
    f.set("id", "footer");
    f.set("json", `{"value":{"informationHeading":${JSON.stringify(footer.informationHeading)},"quickLinksHeading":"Links","copyright":${JSON.stringify(footer.copyright)},"__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}},"isAdmin":true}}`);
    expect(await saveDraftAction({ status: "idle" }, f)).toMatchObject({ status: "success" });
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    const saved = (await getWorkingCopy(db, "site_settings", "footer")).snapshot.value as Record<string, unknown>;
    expect(Object.keys(saved).sort()).toEqual(["copyright", "informationHeading", "quickLinksHeading"]);
  });

  it("treats identifiers as data, not SQL", async () => {
    await signInAs(owner);
    const { publishAction } = await import("@/lib/cms/publish-actions");
    const before = await fingerprint();
    for (const id of ["' OR 1=1 --", "footer'; DROP TABLE site_settings; --", "../../etc/passwd"]) {
      const f = new FormData();
      f.set("type", "site_settings");
      f.set("id", id);
      expect(await publishAction({ status: "idle" }, f)).toMatchObject({ status: "error" });
    }
    expect(await fingerprint()).toBe(before);
    expect((await db.select().from(t.siteSettings)).length).toBe(4);
  });
});
