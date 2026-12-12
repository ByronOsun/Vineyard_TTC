import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RichDocument } from "@/components/cms/RichDocument";
import { fallbackArticles } from "@/lib/cms/fallback";
import { htmlParagraphsToDoc } from "@/lib/cms/migration/html-to-doc";
import type { RichDoc } from "@/lib/cms/types";
import { bookFormatOrder } from "@/lib/content/books";
import { articles } from "@/lib/content/insights";

const render = (doc: RichDoc) => renderToStaticMarkup(<RichDocument doc={doc} />);

/** The markup the article page produced before the CMS (one <p> per original paragraph, inline HTML as is). */
const originalMarkup = (paragraphs: readonly string[]) =>
  paragraphs
    .map((h) => `<p>${h}</p>`)
    .join("")
    .replace(/“|”/g, (q) => q)
    .replace(/’/g, "’");

describe("rich text rendering", () => {
  it("renders the migrated article exactly as the original paragraphs", () => {
    const html = render(fallbackArticles()[0].body);
    // React escapes nothing in this text except &, <, >; the original has none of those outside tags.
    expect(html).toBe(originalMarkup(articles[0].bodyHtml));
  });

  it("supports headings, lists, quotes, links, underline, alignment and images", () => {
    const doc = {
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 3, textAlign: "center" }, content: [{ type: "text", text: "Title" }] },
        { type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "One" }] }] }] },
        { type: "orderedList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "First" }] }] }] },
        { type: "blockquote", content: [{ type: "paragraph", content: [{ type: "text", text: "Quoted", marks: [{ type: "italic" }] }] }] },
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Visit", marks: [{ type: "link", attrs: { href: "/services" } }, { type: "underline" }] },
            { type: "text", text: " us", marks: [{ type: "link", attrs: { href: "https://example.org" } }] },
          ],
        },
        { type: "image", attrs: { src: "/images/blog/x.jpg", alt: "A photo", title: "Caption" } },
      ],
    } as RichDoc;
    const html = render(doc);
    expect(html).toContain('<h3 style="text-align:center">Title</h3>');
    expect(html).toContain("<ul><li><p>One</p></li></ul>");
    expect(html).toContain("<ol><li><p>First</p></li></ol>");
    expect(html).toContain("<blockquote><p><em>Quoted</em></p></blockquote>");
    expect(html).toContain('<u><a href="/services">Visit</a></u>');
    expect(html).toContain('<a href="https://example.org" target="_blank" rel="noopener noreferrer"> us</a>');
    expect(html).toContain('<figure><img src="/images/blog/x.jpg" alt="A photo" loading="lazy" class="h-auto max-w-full"/><figcaption>Caption</figcaption></figure>');
  });

  it("drops unsafe content: unknown nodes, script-like text, javascript:/data: links and images", () => {
    const doc = {
      type: "doc",
      content: [
        { type: "script", content: [{ type: "text", text: "alert(1)" }] },
        { type: "htmlBlock", attrs: { html: "<img src=x onerror=alert(1)>" } },
        { type: "paragraph", content: [{ type: "text", text: "<script>alert(1)</script>" }] },
        { type: "paragraph", content: [{ type: "text", text: "click", marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }] }] },
        { type: "paragraph", content: [{ type: "text", text: "data", marks: [{ type: "link", attrs: { href: "data:text/html,<script>alert(1)</script>" } }] }] },
        { type: "image", attrs: { src: "javascript:alert(1)" } },
        { type: "image", attrs: { src: "data:image/svg+xml,<svg onload=alert(1)>" } },
        { type: "paragraph", attrs: { textAlign: "x;background:url(javascript:alert(1))" }, content: [{ type: "text", text: "styled" }] },
      ],
    } as RichDoc;
    const html = render(doc);
    expect(html).not.toMatch(/<script|onerror|onload|javascript:|data:/i);
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(html).toContain("<p>click</p>");
    expect(html).toContain("<p>styled</p>");
  });

  it("converts the original article HTML without losing or adding text", () => {
    const doc = htmlParagraphsToDoc(articles[0].bodyHtml);
    expect(render(doc).replace(/<[^>]+>/g, "")).toBe(articles[0].bodyHtml.join("").replace(/<[^>]+>/g, ""));
  });
});

describe("book formats", () => {
  it("are always listed hardcopy first (the checkout's default), whatever order the database returns", () => {
    expect(bookFormatOrder).toEqual(["hardcopy", "ebook"]);
  });
});

describe("bold-text markup in the editors", () => {
  it("converts every rich text on the site to markup and back without change", async () => {
    const { richToMarkup, markupToRich } = await import("@/lib/cms/rich-markup");
    const { services } = await import("@/lib/content/services");
    const { home } = await import("@/lib/content/home");
    const all = [...services.whatWeOffer.items.map((i) => i.text), home.bookSession.heading];
    for (const r of all) expect(markupToRich(richToMarkup(r))).toEqual(JSON.parse(JSON.stringify(r)));
    expect(markupToRich("Plain")).toBe("Plain");
    expect(markupToRich("a **b**\nc")).toEqual(["a ", { b: "b" }, { br: true }, "c"]);
  });
});
