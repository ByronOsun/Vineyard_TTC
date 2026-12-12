import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Supabase Storage adapter (mocked SDK: nothing is ever sent to Supabase) and its configuration. */

const supa = vi.hoisted(() => ({
  calls: [] as { op: string; args: unknown[] }[],
  mode: "ok" as "ok" | "throw" | "weird-url" | "remove-throws",
}));
vi.mock("@supabase/storage-js", () => ({
  StorageClient: class {
    constructor(
      private url: string,
      headers: Record<string, string>,
    ) {
      supa.calls.push({ op: "client", args: [url, headers] });
    }
    from(bucket: string) {
      const url = this.url;
      return {
        upload: async (...args: unknown[]) => {
          supa.calls.push({ op: "upload", args });
          // A network failure whose message happens to include the key (it must never be logged or shown).
          if (supa.mode === "throw") throw new Error(`fetch failed (Authorization: Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}) key=${process.env.SUPABASE_SERVICE_ROLE_KEY}`);
          return { data: { path: args[0] }, error: null };
        },
        getPublicUrl: (p: string) => ({ data: { publicUrl: supa.mode === "weird-url" ? `https://elsewhere.example/${p}` : `${url}/object/public/${bucket}/${p}` } }),
        remove: async (paths: string[]) => {
          supa.calls.push({ op: "remove", args: [paths] });
          if (supa.mode === "remove-throws") throw new Error(`socket hang up ${process.env.SUPABASE_SERVICE_ROLE_KEY}`);
          return { data: [], error: null };
        },
      };
    }
  },
}));

// Fake keys in the two accepted formats (never real): a legacy service_role JWT and a new secret key.
const KEY = "eyJmYWtlIjoibGVnYWN5In0.eyJyb2xlIjoidGVzdCJ9.not-a-real-signature_0123456789";
const SECRET = "sb_secret_FAKE0123456789abcdefTEST";
const ENV = { MEDIA_STORAGE: "supabase", SUPABASE_URL: "https://abcdefghijklmnop.supabase.co", SUPABASE_STORAGE_BUCKET: "vineyard-media", SUPABASE_SERVICE_ROLE_KEY: KEY };
const saved: Record<string, string | undefined> = {};
let logged: string[] = [];

beforeEach(() => {
  for (const k of [...Object.keys(ENV), "VERCEL"]) saved[k] = process.env[k];
  Object.assign(process.env, ENV);
  delete process.env.VERCEL;
  supa.calls.length = 0;
  supa.mode = "ok";
  logged = [];
  vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => void logged.push(a.map(String).join(" ")));
});
afterEach(() => {
  for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k];
  else process.env[k] = v;
  vi.restoreAllMocks();
});

const KEY_OK = "uploads/2026/12/photo-0123456789.jpg";

describe("configuration", () => {
  it("accepts an https project URL and a valid bucket, and derives the public path", async () => {
    const { supabasePublicConfig } = await import("@/lib/media/supabase-config");
    expect(supabasePublicConfig(ENV)).toEqual({ origin: "https://abcdefghijklmnop.supabase.co", hostname: "abcdefghijklmnop.supabase.co", port: "", bucket: "vineyard-media", publicPrefix: "/storage/v1/object/public/vineyard-media/uploads/" });
  });

  it("rejects missing, insecure or malformed settings", async () => {
    const { supabasePublicConfig } = await import("@/lib/media/supabase-config");
    for (const env of [
      {},
      { ...ENV, SUPABASE_URL: "" },
      { ...ENV, SUPABASE_URL: "http://abcdefghijklmnop.supabase.co" },
      { ...ENV, SUPABASE_URL: "https://user:pass@abcdefghijklmnop.supabase.co" },
      { ...ENV, SUPABASE_URL: "https://abcdefghijklmnop.supabase.co/storage/v1" },
      { ...ENV, SUPABASE_URL: "not a url" },
      { ...ENV, SUPABASE_STORAGE_BUCKET: "" },
      { ...ENV, SUPABASE_STORAGE_BUCKET: "../other" },
      { ...ENV, SUPABASE_STORAGE_BUCKET: "Upper" },
      { ...ENV, SUPABASE_STORAGE_BUCKET: "a/b" },
    ])
      expect(supabasePublicConfig(env), JSON.stringify(env)).toBeNull();
  });

  it("next.config allows only that project and bucket path for images, and nothing when not configured", async () => {
    vi.resetModules();
    const configured = (await import("@/next.config")).default;
    expect(configured.images?.remotePatterns).toEqual([{ protocol: "https", hostname: "abcdefghijklmnop.supabase.co", port: "", pathname: "/storage/v1/object/public/vineyard-media/uploads/**", search: "" }]);
    const csp = (await configured.headers!())[0].headers.find((h) => h.key === "Content-Security-Policy")!.value;
    expect(csp).toContain("img-src 'self' blob: data: https://abcdefghijklmnop.supabase.co;");
    expect(csp).not.toContain("vercel-storage");
    delete process.env.SUPABASE_URL;
    vi.resetModules();
    const unconfigured = (await import("@/next.config")).default;
    expect(unconfigured.images?.remotePatterns).toEqual([]);
    expect((await unconfigured.headers!())[0].headers.find((h) => h.key === "Content-Security-Policy")!.value).toContain("img-src 'self' blob: data:;");
  });
});

describe("storage selection", () => {
  it("maps MEDIA_STORAGE explicitly and refuses unknown or retired values", async () => {
    const { storageKind, requireStorageKind } = await import("@/lib/media/storage");
    for (const [v, kind] of [[undefined, "local"], ["local", "local"], ["supabase", "supabase"], ["blob", "unsupported"], ["Supabase", "unsupported"], ["s3", "unsupported"]] as const) {
      if (v === undefined) delete process.env.MEDIA_STORAGE;
      else process.env.MEDIA_STORAGE = v;
      expect(storageKind(), String(v)).toBe(kind);
      if (kind === "unsupported") expect(() => requireStorageKind()).toThrow(/not configured/);
    }
  });

  it("refuses local storage on Vercel", async () => {
    process.env.VERCEL = "1";
    const { putFile } = await import("@/lib/media/storage");
    await expect(putFile("local", KEY_OK, Buffer.from([1]), "image/jpeg")).rejects.toThrow(/Supabase Storage/);
  });
});

describe("Supabase adapter", () => {
  it("uploads with the server key and returns the public URL", async () => {
    const { putFile } = await import("@/lib/media/storage");
    const url = await putFile("supabase", KEY_OK, Buffer.from([1, 2, 3]), "image/jpeg");
    expect(url).toBe(`https://abcdefghijklmnop.supabase.co/storage/v1/object/public/vineyard-media/${KEY_OK}`);
    expect(supa.calls[0]).toEqual({ op: "client", args: ["https://abcdefghijklmnop.supabase.co/storage/v1", { apikey: KEY, Authorization: `Bearer ${KEY}` }] });
    expect(supa.calls[1].args[2]).toEqual({ contentType: "image/jpeg", cacheControl: "31536000", upsert: false });
  });

  it("rejects any key it did not generate before contacting Supabase (no path traversal)", async () => {
    const { putFile, removeFile } = await import("@/lib/media/storage");
    for (const key of ["../secrets.jpg", "uploads/2026/12/../../x.jpg", "uploads/2026/12/a.svg", "other/2026/12/a.jpg", "/uploads/2026/12/a.jpg", "uploads/2026/12/A.jpg", ""]) {
      await expect(putFile("supabase", key, Buffer.from([1]), "image/jpeg"), key).rejects.toThrow(/Invalid file key/);
      await expect(removeFile("supabase", key, ""), key).rejects.toThrow(/Invalid file key/);
    }
    expect(supa.calls).toHaveLength(0);
  });

  it("names a missing setting in the server log, never its value, and shows a plain message", async () => {
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    const { putFile } = await import("@/lib/media/storage");
    await expect(putFile("supabase", KEY_OK, Buffer.from([1]), "image/jpeg")).rejects.toThrow("Uploads are not configured on this server (image storage is not set up). Ask the site's technical contact.");
    expect(logged.join("\n")).toContain("missing SUPABASE_SERVICE_ROLE_KEY");
    expect(supa.calls).toHaveLength(0);
  });

  it("a failed upload gives a plain message; the log redacts the key", async () => {
    supa.mode = "throw";
    const { putFile } = await import("@/lib/media/storage");
    await expect(putFile("supabase", KEY_OK, Buffer.from([1]), "image/jpeg")).rejects.toThrow("The image could not be stored. Nothing was changed; please try again.");
    expect(logged.join("\n")).toMatch(/Supabase upload failed: Error: fetch failed/);
    expect(logged.join("\n")).not.toContain(KEY);
  });

  it("refuses and removes an upload whose public URL is not the configured bucket", async () => {
    supa.mode = "weird-url";
    const { putFile } = await import("@/lib/media/storage");
    await expect(putFile("supabase", KEY_OK, Buffer.from([1]), "image/jpeg")).rejects.toThrow(/could not be stored/);
    expect(supa.calls.find((c) => c.op === "remove")?.args[0]).toEqual([KEY_OK]);
  });

  it("deletes by key; a failed deletion raises an error without the key", async () => {
    const { removeFile } = await import("@/lib/media/storage");
    await removeFile("supabase", KEY_OK, "ignored");
    expect(supa.calls.find((c) => c.op === "remove")?.args[0]).toEqual([KEY_OK]);
    supa.mode = "remove-throws";
    const err = await removeFile("supabase", KEY_OK, "ignored").catch((e: Error) => e);
    expect(String(err)).toMatch(/Supabase delete failed/);
    expect(String(err)).not.toContain(KEY);
    await expect(removeFile("blob", KEY_OK, "x")).rejects.toThrow(/retired Vercel Blob/);
    await expect(removeFile("static", "anything", "x")).resolves.toBeUndefined();
  });
});

describe("the service-role key stays on the server", () => {
  const sources = async () => {
    const out: { file: string; text: string }[] = [];
    for (const dir of ["app", "components", "lib"])
      for (const e of await readdir(dir, { recursive: true, withFileTypes: true }))
        if (e.isFile() && /\.(ts|tsx)$/.test(e.name)) {
          const file = path.join(e.parentPath, e.name);
          out.push({ file, text: await readFile(file, "utf8") });
        }
    return out;
  };

  it("is read in exactly one file, which is server-only, and never through NEXT_PUBLIC_", async () => {
    const all = await sources();
    expect(all.filter((s) => s.text.includes("SUPABASE_SERVICE_ROLE_KEY") && /process\.env/.test(s.text)).map((s) => s.file)).toEqual([path.join("lib", "media", "supabase.ts")]);
    expect((await readFile("lib/media/supabase.ts", "utf8")).startsWith('import "server-only";')).toBe(true);
    expect(all.filter((s) => /NEXT_PUBLIC_SUPABASE/.test(s.text)).map((s) => s.file)).toEqual([]);
  });

  it("no client component imports the adapter, the storage module or the SDK", async () => {
    const clients = (await sources()).filter((s) => /^\s*["']use client["']/.test(s.text));
    expect(clients.length).toBeGreaterThan(10);
    for (const c of clients) expect(c.text, c.file).not.toMatch(/lib\/media\/(supabase|storage)|@supabase\//);
  });
});

describe("key formats", () => {
  it("a legacy service_role JWT is sent as apikey and as Authorization: Bearer", async () => {
    const { putFile } = await import("@/lib/media/storage");
    await putFile("supabase", KEY_OK, Buffer.from([1]), "image/jpeg");
    expect(supa.calls[0].args[1]).toEqual({ apikey: KEY, Authorization: `Bearer ${KEY}` });
  });

  it("a new sb_secret_ key is sent only as apikey, and upload and delete work unchanged", async () => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = SECRET;
    const { putFile, removeFile } = await import("@/lib/media/storage");
    const url = await putFile("supabase", KEY_OK, Buffer.from([1, 2]), "image/png");
    expect(url).toBe(`https://abcdefghijklmnop.supabase.co/storage/v1/object/public/vineyard-media/${KEY_OK}`);
    expect(supa.calls[0]).toEqual({ op: "client", args: ["https://abcdefghijklmnop.supabase.co/storage/v1", { apikey: SECRET }] });
    expect(supa.calls[1].args[2]).toEqual({ contentType: "image/png", cacheControl: "31536000", upsert: false });
    await removeFile("supabase", KEY_OK, "ignored");
    const clients = supa.calls.filter((c) => c.op === "client");
    expect(clients).toHaveLength(2);
    for (const c of clients) expect(c.args[1]).not.toHaveProperty("Authorization");
    expect(supa.calls.find((c) => c.op === "remove")?.args[0]).toEqual([KEY_OK]);
  });

  it("neither key format appears in logs or errors when Supabase fails", async () => {
    const { putFile, removeFile } = await import("@/lib/media/storage");
    for (const key of [KEY, SECRET]) {
      process.env.SUPABASE_SERVICE_ROLE_KEY = key;
      logged = [];
      supa.mode = "throw";
      const upErr = await putFile("supabase", KEY_OK, Buffer.from([1]), "image/jpeg").catch((e: Error) => e);
      supa.mode = "remove-throws";
      const delErr = await removeFile("supabase", KEY_OK, "x").catch((e: Error) => e);
      expect(String(upErr)).not.toContain(key);
      expect(String(delErr)).not.toContain(key);
      expect(logged.join("\n")).toMatch(/Supabase upload failed/);
      expect(logged.join("\n")).not.toContain(key);
    }
  });

  it("refuses malformed or wrong keys before contacting Supabase, without logging them", async () => {
    const { putFile, removeFile } = await import("@/lib/media/storage");
    const bad = [
      "sb_publishable_FAKE0123456789abcdef", // publishable: cannot write
      "sb_secret_short", // too short
      "sb_secret_has spaces in it 0123456789",
      `Bearer ${KEY}`, // header value pasted instead of the key
      "eyJonly.two-parts",
      "not-a-supabase-key-0123456789",
      "eyJ.a.b\nextra",
    ];
    for (const key of bad) {
      process.env.SUPABASE_SERVICE_ROLE_KEY = key;
      logged = [];
      await expect(putFile("supabase", KEY_OK, Buffer.from([1]), "image/jpeg"), key).rejects.toThrow(/Uploads are not configured on this server/);
      await expect(removeFile("supabase", KEY_OK, "x"), key).rejects.toThrow(/Uploads are not configured on this server/);
      expect(logged.join("\n")).toMatch(/SUPABASE_SERVICE_ROLE_KEY is not a service_role key/);
      expect(logged.join("\n"), key).not.toContain(key.trim());
    }
    expect(supa.calls).toHaveLength(0);
  });

  it("classifies keys without changing them", async () => {
    const { keyType, authHeaders } = await import("@/lib/media/supabase");
    expect(keyType(KEY)).toBe("legacy");
    expect(keyType(SECRET)).toBe("secret");
    expect(keyType("sb_publishable_FAKE0123456789abcdef")).toBeNull();
    expect(authHeaders(SECRET)).toEqual({ apikey: SECRET });
    expect(() => authHeaders("nonsense")).toThrow(/not configured/);
  });
});
