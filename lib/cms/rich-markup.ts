import type { Rich, RichSegment } from "@/lib/content/types";

/**
 * Inline rich text (the original's bold runs and line breaks) as simple markup for editing:
 * **bold** and new lines. The conversion is lossless both ways for the content the site uses.
 */
export function richToMarkup(r: Rich): string {
  if (typeof r === "string") return r;
  return r.map((s) => (typeof s === "string" ? s : "b" in s ? `**${s.b}**` : "\n")).join("");
}

export function markupToRich(markup: string): Rich {
  if (!/\*\*|\n/.test(markup)) return markup;
  const out: RichSegment[] = [];
  for (const [i, line] of markup.split("\n").entries()) {
    if (i > 0) out.push({ br: true });
    line.split(/(\*\*[^*]+\*\*)/).forEach((part) => {
      if (!part) return;
      const bold = /^\*\*([^*]+)\*\*$/.exec(part);
      out.push(bold ? { b: bold[1] } : part);
    });
  }
  return out;
}
