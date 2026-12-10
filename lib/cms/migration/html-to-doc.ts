/**
 * Converts the original article's paragraph HTML (lib/content/insights.ts bodyHtml) into a Tiptap/ProseMirror
 * document, without changing the text. Only the markup the original uses is accepted: <strong>/<b>, <em>/<i>
 * and <br>. Anything else throws, so the import can never silently drop content.
 */

type Mark = { type: "bold" | "italic" };
type TextNode = { type: "text"; text: string; marks?: Mark[] };
type HardBreak = { type: "hardBreak" };
type Paragraph = { type: "paragraph"; content?: (TextNode | HardBreak)[] };
export type Doc = { type: "doc"; content: Paragraph[] };

const entities: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", apos: "'", nbsp: " " };
const decode = (s: string) =>
  s.replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (all, name: string) => {
    if (name.startsWith("#x")) return String.fromCodePoint(parseInt(name.slice(2), 16));
    if (name.startsWith("#") && name !== "#39") return String.fromCodePoint(Number(name.slice(1)));
    const v = entities[name.toLowerCase()];
    if (v === undefined) throw new Error(`Unknown HTML entity ${all}`);
    return v;
  });

export function htmlToParagraph(html: string): Paragraph {
  const content: (TextNode | HardBreak)[] = [];
  const active = { bold: 0, italic: 0 };
  const tag = /<\s*(\/?)\s*([a-z]+)\s*\/?\s*>/gi;
  let last = 0;
  const pushText = (raw: string) => {
    if (!raw) return;
    const text = decode(raw);
    const marks: Mark[] = [];
    if (active.bold) marks.push({ type: "bold" });
    if (active.italic) marks.push({ type: "italic" });
    content.push(marks.length ? { type: "text", text, marks } : { type: "text", text });
  };
  for (const match of html.matchAll(tag)) {
    pushText(html.slice(last, match.index));
    last = match.index! + match[0].length;
    const closing = match[1] === "/";
    const name = match[2].toLowerCase();
    if (name === "br") content.push({ type: "hardBreak" });
    else if (name === "strong" || name === "b") active.bold += closing ? -1 : 1;
    else if (name === "em" || name === "i") active.italic += closing ? -1 : 1;
    else throw new Error(`Unsupported tag <${match[0]}> in article HTML`);
  }
  pushText(html.slice(last));
  if (active.bold || active.italic) throw new Error("Unbalanced inline tags in article HTML");
  if (/[<>]/.test(content.map((c) => (c.type === "text" ? c.text : "")).join(""))) throw new Error("Malformed tag in article HTML");
  return content.length ? { type: "paragraph", content } : { type: "paragraph" };
}

export function htmlParagraphsToDoc(paragraphs: readonly string[]): Doc {
  return { type: "doc", content: paragraphs.map(htmlToParagraph) };
}

/** Plain text of a document (for search and verification). */
export function docToPlainText(doc: Doc): string {
  return doc.content.map((p) => (p.content ?? []).map((n) => (n.type === "text" ? n.text : "\n")).join("")).join("\n\n");
}
