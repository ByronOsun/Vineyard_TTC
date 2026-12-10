import { describe, expect, it } from "vitest";
import { docToPlainText, htmlParagraphsToDoc, htmlToParagraph } from "@/lib/cms/migration/html-to-doc";
import { href, parseSection, rich, sectionMediaRefs, settingSchemas } from "@/lib/cms/schemas";

const ID = "6f1c2a7e-3b4d-4c5e-8f9a-0b1c2d3e4f50";

describe("article HTML → rich text document", () => {
  it("keeps text exactly and turns <strong> into a bold mark", () => {
    const p = htmlToParagraph("<strong>Bold part</strong>, “quoted” &amp; plain");
    expect(p.content).toEqual([
      { type: "text", text: "Bold part", marks: [{ type: "bold" }] },
      { type: "text", text: ", “quoted” & plain" },
    ]);
  });
  it("supports <em> and <br>, and round-trips to the same plain text", () => {
    const doc = htmlParagraphsToDoc(["a<em>b</em><br>c", "second"]);
    expect(docToPlainText(doc)).toBe("ab\nc\n\nsecond");
  });
  it("refuses markup it does not understand instead of dropping it", () => {
    expect(() => htmlToParagraph('<a href="x">link</a>')).toThrow(/Unsupported tag/);
    expect(() => htmlToParagraph("<script>alert(1)</script>")).toThrow(/Unsupported tag/);
    expect(() => htmlToParagraph("<strong>open")).toThrow(/Unbalanced/);
  });
});

describe("CMS validation schemas", () => {
  it("never accept blank required text", () => {
    expect(() => parseSection("team", { heading: " ", text: "x", buttonLabel: "y" })).toThrow();
    expect(() => parseSection("team", { heading: "Meet The Team", text: "x", buttonLabel: "y" })).not.toThrow();
  });
  it("accept only safe link destinations", () => {
    for (const ok of ["/about", "/about#team", "https://wa.me/254706671468", "mailto:info@vineyardttc.co.ke", "tel:+254706671468"]) expect(href.safeParse(ok).success, ok).toBe(true);
    for (const bad of ["javascript:alert(1)", "//evil.example", "http://insecure.example", "data:text/html,x", ""]) expect(href.safeParse(bad).success, bad).toBe(false);
  });
  it("validate inline rich text segments", () => {
    expect(rich.safeParse(["We offer ", { b: "corporate trainings" }, { br: true }]).success).toBe(true);
    expect(rich.safeParse([{ script: "x" }]).success).toBe(false);
  });
  it("require five social networks with https URLs or null", () => {
    const links = ["facebook", "x", "youtube", "linkedin", "instagram"].map((network) => ({ network, label: network, href: null }));
    expect(settingSchemas.social.safeParse({ links }).success).toBe(true);
    expect(settingSchemas.social.safeParse({ links: links.map((l) => ({ ...l, href: "http://x.example" })) }).success).toBe(false);
  });
  it("find every image a section references (for usage tracking)", () => {
    expect(sectionMediaRefs({ imageId: ID, cards: [{ imageId: ID }], logoIds: [ID, ID] }).map((r) => r.field)).toEqual(["imageId", "cards[0].imageId", "logoIds[0]", "logoIds[1]"]);
  });
});
