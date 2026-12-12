import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RichDocument } from "@/components/cms/RichDocument";
import { RichText } from "@/components/sections/RichText";
import { safePreviewPath } from "@/lib/cms/preview-path";
import { editedRichDocument, href } from "@/lib/cms/schemas";
import { jsonLdHtml } from "@/lib/json-ld";

/** Security checks that need no database (Stage 9). Database-backed ones are in tests-db/security.test.ts. */

describe("unsafe HTML never reaches the page", () => {
  it("structured data cannot close its script element, whatever the CMS contains", () => {
    const separators = String.fromCharCode(0x2028, 0x2029);
    const evil = { name: `Vineyard </script><script>alert(1)</script> & <!-- ${separators}` };
    const out = jsonLdHtml(evil);
    expect(out).not.toMatch(new RegExp(`[<>&${separators}]`));
    expect(JSON.parse(out)).toEqual(evil); // the data itself is unchanged
  });

  it("plain and short rich text are escaped, never interpreted", () => {
    const html = renderToStaticMarkup(<RichText value={['<img src=x onerror="alert(1)">', { b: "<script>alert(1)</script>" }]} />);
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<script");
    expect(html).toContain("&lt;img");
  });

  it("article rich text: scripts, event handlers, styles and unsafe links are dropped on save and on display", () => {
    const attack = {
      type: "doc",
      content: [
        { type: "paragraph", attrs: { onclick: "alert(1)", style: "background:url(javascript:alert(1))" }, content: [{ type: "text", text: "a", marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }] }] },
        { type: "html", content: "<script>alert(1)</script>" },
        { type: "image", attrs: { src: "data:image/svg+xml,<svg onload=alert(1)>" } },
        { type: "image", attrs: { src: "//evil.example/x.png" } },
        { type: "text", text: "<script>alert(1)</script>" },
      ],
    };
    const cleaned = editedRichDocument.parse(attack);
    expect(JSON.stringify(cleaned)).not.toMatch(/onclick|style|javascript|data:|evil|"html"/);
    // The public renderer applies its own allowlist to anything stored.
    const html = renderToStaticMarkup(<RichDocument doc={attack as never} />);
    expect(html).not.toMatch(/<script|onclick|javascript:|data:image|evil\.example|style="background/);
    expect(html).toContain("&lt;script&gt;");
  });

  it("links in CMS content accept only site paths, https, mailto and tel", () => {
    for (const bad of ["javascript:alert(1)", "JAVASCRIPT:alert(1)", " javascript:alert(1)", "data:text/html,<script>", "vbscript:x", "//evil.example", "http://insecure.example", "/\\evil.example"])
      expect(href.safeParse(bad).success, bad).toBe(false);
    for (const good of ["/about", "/about#team", "https://example.org/x", "mailto:info@example.org", "tel:+254700000000"]) expect(href.safeParse(good).success, good).toBe(true);
  });
});

describe("preview only redirects to public pages of this site", () => {
  it("accepts public paths", () => {
    for (const p of ["/", "/about", "/about#team", "/vineyard-insights/an-article", "/search?q=x"]) expect(safePreviewPath(p), p).toBe(p);
  });
  it("refuses other sites, the admin area, API routes and dot-segment tricks", () => {
    for (const p of [
      "https://evil.example",
      "//evil.example",
      "/\\evil.example",
      "/admin",
      "/admin/users",
      "/ADMIN",
      "/api/preview",
      "/_next/static/x",
      "/./admin",
      "/x/../admin",
      "/x/%2e%2e/admin",
      "/x/%2E%2E/api/preview",
      "/%2e/admin",
      "about",
      "",
      "/" + "a".repeat(400),
      42,
      null,
    ])
      expect(safePreviewPath(p), String(p)).toBeNull();
  });
});
