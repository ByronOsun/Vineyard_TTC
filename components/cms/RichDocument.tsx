import { Fragment, type CSSProperties, type ReactNode } from "react";
import { href as safeHref } from "@/lib/cms/schemas";
import type { RichDoc } from "@/lib/cms/types";

/**
 * Renders a rich-text document (Tiptap/ProseMirror JSON) with an allowlist: paragraphs, headings (2–4), bullet and
 * numbered lists, blockquotes, hard breaks, images, and bold/italic/underline/link marks, plus left/centre/right/
 * justified alignment. Unknown nodes and marks are dropped; links must be /path, https:, mailto: or tel:; images must
 * be site paths or https URLs. Nothing is ever injected as HTML, so stored content cannot run scripts.
 * The output uses plain elements, so the site's existing typography applies unchanged.
 */
type Node = { type?: unknown; content?: unknown; text?: unknown; marks?: unknown; attrs?: Record<string, unknown> };

const alignments = new Set(["left", "center", "right", "justify"]);

function alignStyle(attrs: Node["attrs"]): CSSProperties | undefined {
  const a = attrs?.textAlign;
  return typeof a === "string" && alignments.has(a) && a !== "left" ? { textAlign: a as CSSProperties["textAlign"] } : undefined;
}

function children(node: Node, key: string): ReactNode[] {
  return Array.isArray(node.content) ? node.content.map((c, i) => renderNode(c as Node, `${key}.${i}`)) : [];
}

function renderText(node: Node, key: string): ReactNode {
  if (typeof node.text !== "string") return null;
  let out: ReactNode = node.text;
  const marks = Array.isArray(node.marks) ? (node.marks as Node[]) : [];
  // Apply marks innermost-first in a fixed order so the output is stable.
  for (const type of ["link", "underline", "italic", "bold"]) {
    const mark = marks.find((m) => m?.type === type);
    if (!mark) continue;
    if (type === "bold") out = <strong>{out}</strong>;
    else if (type === "italic") out = <em>{out}</em>;
    else if (type === "underline") out = <u>{out}</u>;
    else {
      const href = mark.attrs?.href;
      if (typeof href === "string" && safeHref.safeParse(href).success) {
        const external = /^https:/.test(href);
        out = (
          <a href={href} {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
            {out}
          </a>
        );
      }
    }
  }
  // A keyed Fragment, not a wrapper element: the markup is exactly <p>text<strong>bold</strong></p>.
  return <Fragment key={key}>{out}</Fragment>;
}

function renderNode(node: Node, key: string): ReactNode {
  if (!node || typeof node !== "object") return null;
  switch (node.type) {
    case "text":
      return renderText(node, key);
    case "hardBreak":
      return <br key={key} />;
    case "paragraph":
      return (
        <p key={key} style={alignStyle(node.attrs)}>
          {children(node, key)}
        </p>
      );
    case "heading": {
      const level = node.attrs?.level === 3 ? "h3" : node.attrs?.level === 4 ? "h4" : "h2";
      const H = level;
      return (
        <H key={key} style={alignStyle(node.attrs)}>
          {children(node, key)}
        </H>
      );
    }
    case "bulletList":
      return <ul key={key}>{children(node, key)}</ul>;
    case "orderedList":
      return <ol key={key}>{children(node, key)}</ol>;
    case "listItem":
      return <li key={key}>{children(node, key)}</li>;
    case "blockquote":
      return <blockquote key={key}>{children(node, key)}</blockquote>;
    case "image": {
      const src = node.attrs?.src;
      if (typeof src !== "string" || !(/^\/(?!\/)/.test(src) || /^https:\/\//.test(src))) return null;
      const alt = typeof node.attrs?.alt === "string" ? node.attrs.alt : "";
      const caption = typeof node.attrs?.title === "string" ? node.attrs.title : "";
      // eslint-disable-next-line @next/next/no-img-element -- images inside rich text have no known dimensions
      const img = <img src={src} alt={alt} loading="lazy" className="h-auto max-w-full" />;
      return caption ? (
        <figure key={key}>
          {img}
          <figcaption>{caption}</figcaption>
        </figure>
      ) : (
        <p key={key}>{img}</p>
      );
    }
    default:
      return null;
  }
}

export function RichDocument({ doc }: { doc: RichDoc }) {
  return <>{Array.isArray(doc?.content) ? doc.content.map((n, i) => renderNode(n as Node, String(i))) : null}</>;
}
