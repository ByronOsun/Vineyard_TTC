import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { proxy } from "@/proxy";

const root = path.resolve(import.meta.dirname, "..");

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((e) => {
    const rel = path.join(dir, e.name);
    if (e.isDirectory()) return sourceFiles(rel);
    return /\.(ts|tsx)$/.test(e.name) ? [rel] : [];
  });
}

describe("client bundle boundary (Stage 6 performance and security audit)", () => {
  const clientFiles = [...sourceFiles("components"), ...sourceFiles("app")].filter((f) =>
    /^\s*["']use client["']/.test(fs.readFileSync(path.join(root, f), "utf8")),
  );

  it("finds the client components", () => {
    expect(clientFiles.length).toBeGreaterThan(5);
  });

  it.each(clientFiles)("%s imports no server-only module or Node built-in", (file) => {
    const src = fs.readFileSync(path.join(root, file), "utf8");
    const imports = [...src.matchAll(/^import[^;]*?from\s+["']([^"']+)["']/gm)].map((m) => m[1]);
    // spam/submit/mailer/rate-limit use node:crypto, Resend or server state; importing them made the bundler ship a
    // ~130 KB crypto polyfill to every visitor. Client code may use form-state, schema and actions (a Server Action).
    const forbidden = imports.filter((i) => /^node:|^@\/lib\/contact\/(spam|submit|mailer|rate-limit)$/.test(i));
    expect(forbidden).toEqual([]);
  });

  it("marks the server-side contact modules server-only", () => {
    for (const f of ["spam", "submit", "mailer"]) {
      expect(fs.readFileSync(path.join(root, `lib/contact/${f}.ts`), "utf8")).toMatch(/^import "server-only";/m);
    }
  });
});

describe("proxy", () => {
  const run = (url: string) => proxy(new NextRequest(new URL(url, "https://www.vineyardttc.co.ke")));

  it("answers malformed percent-encoding in an article URL with the 404 page, not an exception (500)", async () => {
    for (const p of ["/vineyard-insights/%E0%A4%A", "/vineyard-insights/%"]) {
      const res = await run(p);
      expect(res.headers.get("x-middleware-rewrite")).toContain("/__not-found");
    }
  });

  it("lets a known article through and still 301-redirects legacy URLs", async () => {
    const ok = await run("/vineyard-insights/the-making-of-a-legacy-first-steps-in-the-trump-era");
    expect(ok.headers.get("x-middleware-rewrite")).toBeNull();
    const legacy = await run("/index.php/about");
    expect(legacy.status).toBe(301);
    expect(legacy.headers.get("location")).toBe("https://www.vineyardttc.co.ke/about");
  });
});
