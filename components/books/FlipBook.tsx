"use client";

import { faChevronLeft, faChevronRight } from "@fortawesome/free-solid-svg-icons";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import type { BookContent as Book } from "@/lib/cms/types";
import { CoverArt } from "./CoverArt";
import s from "./Books.module.css";

/** One block of the overview. `cont` marks the rest of a paragraph or list item split across pages. */
type Block = { kind: "h" | "p" | "lead" | "li" | "closing"; text: string; cont?: boolean };
type Face = { kind: "cover" } | { kind: "title" } | { kind: "text"; blocks: Block[]; number: number } | { kind: "end" } | { kind: "blank" } | { kind: "back" };

type Props = { book: Pick<Book, "title" | "shortTitle" | "author" | "cover" | "coverAlt" | "tagline" | "overview" | "amazonUrl"> };

const blockClass: Record<Block["kind"], string> = { h: s.fbHeading, p: s.fbP, lead: s.fbLead, li: s.fbLi, closing: s.fbClosing };

function toBlocks(o: Props["book"]["overview"]): Block[] {
  return [
    { kind: "h", text: o.heading },
    ...o.intro.map((text) => ({ kind: "p" as const, text })),
    { kind: "lead", text: o.topicsLead },
    ...o.topics.map((text) => ({ kind: "li" as const, text })),
    ...o.outro.map((text) => ({ kind: "p" as const, text })),
    ...o.closing.map((text) => ({ kind: "closing" as const, text })),
  ];
}

function blockEl(b: Block): HTMLElement {
  const el = document.createElement(b.kind === "h" ? "h3" : "p");
  el.className = `${blockClass[b.kind]} ${b.cont ? s.fbCont : ""}`;
  el.textContent = b.text;
  return el;
}

/**
 * Splits the blocks into pages that fit the page's text area, measured in a hidden page of the same size.
 * Paragraphs and list items are split between words; headings are kept with at least three lines after them.
 */
function paginate(blocks: Block[], area: HTMLElement): Block[][] {
  const pages: Block[][] = [];
  let page: Block[] = [];
  area.replaceChildren();
  const lineHeight = parseFloat(getComputedStyle(area).lineHeight) || 24;
  const overflows = () => area.scrollHeight > area.clientHeight + 1;
  const newPage = () => {
    if (page.length) pages.push(page);
    page = [];
    area.replaceChildren();
  };

  const queue = [...blocks];
  while (queue.length) {
    const block = queue.shift()!;
    const el = blockEl(block);
    area.appendChild(el);

    if (block.kind === "h" || block.kind === "lead") {
      // Keep with next: need room for the heading plus three lines.
      const used = el.offsetTop + el.offsetHeight; // the area is position: relative
      if (page.length && (overflows() || area.clientHeight - used < lineHeight * 3)) {
        area.removeChild(el);
        newPage();
        queue.unshift(block);
        continue;
      }
      page.push(block);
      continue;
    }

    if (!overflows()) {
      page.push(block);
      continue;
    }

    // Too long: find how many words fit on this page.
    const words = block.text.split(" ");
    let lo = 0;
    let hi = words.length;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      el.textContent = words.slice(0, mid).join(" ");
      if (overflows()) hi = mid - 1;
      else lo = mid;
    }
    if (lo >= 4 || (!page.length && lo > 0)) {
      page.push({ ...block, text: words.slice(0, lo).join(" ") });
      newPage();
      if (lo < words.length) queue.unshift({ ...block, text: words.slice(lo).join(" "), cont: true });
    } else if (page.length) {
      area.removeChild(el);
      newPage();
      queue.unshift(block);
    } else {
      // A single word wider than a page: place it anyway, so pagination always ends.
      page.push(block);
      newPage();
    }
  }
  if (page.length) pages.push(page);
  area.replaceChildren();
  return pages;
}

/**
 * The book's overview as a 3D flip book: cover, title page, numbered pages and back cover. Pages turn with a
 * 3D flip (click a page, the arrow keys, or the buttons). Two-page spreads from 768px; one page on phones.
 */
export function FlipBook({ book }: Props) {
  const measureRef = useRef<HTMLDivElement>(null);
  const [pages, setPages] = useState<Block[][] | null>(null);
  const [spread, setSpread] = useState(true);
  const [current, setCurrent] = useState(0);

  // Paginate after layout, again when the page size changes and when the web font has loaded.
  useLayoutEffect(() => {
    const area = measureRef.current;
    if (!area) return;
    const blocks = toBlocks(book.overview);
    let frame = 0;
    let lastSize = "";
    const run = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const size = `${area.clientWidth}x${area.clientHeight}`;
        if (size === lastSize || !area.clientHeight) return;
        lastSize = size;
        setPages(paginate(blocks, area));
      });
    };
    const ro = new ResizeObserver(run);
    ro.observe(area);
    document.fonts?.ready.then(() => {
      lastSize = "";
      run();
    });
    return () => {
      ro.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [book.overview]);

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px)");
    const update = () => setSpread(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  // Faces in reading order. In spreads the count is made even, so the back cover is the last leaf's back.
  const faces: Face[] = [{ kind: "cover" }, { kind: "title" }];
  (pages ?? []).forEach((blocks, i) => faces.push({ kind: "text", blocks, number: i + 1 }));
  if (pages) faces.push({ kind: "end" });
  // The back cover is a back face (odd index), so the closed book shows it on the left.
  if (spread && faces.length % 2 === 0) faces.push({ kind: "blank" });
  faces.push({ kind: "back" });

  // Leaves: two faces each (front, back) in spreads; one face each on phones.
  const leaves: [Face, Face | null][] = [];
  if (spread) for (let i = 0; i < faces.length; i += 2) leaves.push([faces[i], faces[i + 1] ?? null]);
  else for (const f of faces) leaves.push([f, null]);

  const max = spread ? leaves.length : leaves.length - 1;
  const position = Math.min(current, max);
  const go = useCallback((to: number) => setCurrent(Math.max(0, Math.min(to, max))), [max]);

  const visible = spread ? [position * 2 - 1, position * 2] : [position];
  const shown = visible.filter((i) => i >= 0 && i < faces.length);
  const status =
    position === 0 ? "Cover" : spread && position === leaves.length ? "Back cover" : `Page ${shown.map((i) => i + 1).join("–")} of ${faces.length}`;

  const renderFace = (face: Face): ReactNode => {
    switch (face.kind) {
      case "cover":
        return (
          <div className={s.fbCover}>
            <CoverArt book={book} sizes="(min-width: 768px) 460px, 90vw" decorative />
          </div>
        );
      case "title":
        return (
          <div className={s.fbTitlePage}>
            <p className={s.fbTitleKicker}>Vineyard Publications</p>
            <p className={s.fbTitleMain}>{book.title}</p>
            <span className={s.fbTitleRule} />
            {book.author ? <p className={s.fbTitleAuthor}>{book.author}</p> : null}
            <p className={s.fbTitleHint}>{pages ? "Turn the page to read the overview" : "Preparing pages…"}</p>
          </div>
        );
      case "text":
        return (
          <div className={s.fbPage}>
            <p className={s.fbRunningHead}>{book.shortTitle}</p>
            <div className={s.fbArea}>
              {face.blocks.map((b, i) => {
                const Tag = b.kind === "h" ? "h3" : "p";
                return (
                  <Tag key={i} className={`${blockClass[b.kind]} ${b.cont ? s.fbCont : ""}`}>
                    {b.text}
                  </Tag>
                );
              })}
            </div>
            <p className={s.fbFolio}>{face.number}</p>
          </div>
        );
      case "end":
        return (
          <div className={s.fbTitlePage}>
            <p className={s.fbTitleKicker}>End of overview</p>
            <p className={s.fbTitleMain}>Continue the journey</p>
            <span className={s.fbTitleRule} />
            {/* The book's Amazon page (new tab), or the ORDER NOW band below when the book has none. */}
            <a href={book.amazonUrl ?? "#order"} {...(book.amazonUrl ? { target: "_blank", rel: "noopener noreferrer" } : {})} className={s.fbOrderLink}>
              Order your copy
            </a>
          </div>
        );
      case "back":
        return (
          <div className={s.fbBack}>
            <p className={s.fbBackText}>{book.tagline}</p>
            <p className={s.fbBackBrand}>Vineyard Publications</p>
          </div>
        );
      default:
        return <div className={s.fbBlank} />;
    }
  };

  return (
    <div className={s.flip}>
      <div
        className={`${s.fbBook} ${spread ? s.fbSpread : s.fbSingle} ${spread && position === 0 ? s.fbClosed : ""} ${spread && position === leaves.length ? s.fbClosedBack : ""}`}
        role="region"
        aria-roledescription="book"
        aria-label={`${book.title}: overview`}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") go(position + 1);
          if (e.key === "ArrowLeft") go(position - 1);
        }}
      >
        <div className={s.fbBase} aria-hidden="true" />
        {leaves.map(([front, back], k) => {
          const flipped = k < position;
          const z = flipped ? k + 1 : leaves.length - k;
          const frontIndex = spread ? k * 2 : k;
          return (
            <div key={k} className={`${s.fbLeaf} ${flipped ? s.fbFlipped : ""}`} style={{ zIndex: z }}>
              <div
                className={`${s.fbFace} ${s.fbFront}`}
                onClick={() => go(position + 1)}
                inert={!shown.includes(frontIndex)}
                aria-hidden={!shown.includes(frontIndex)}
              >
                {renderFace(front)}
              </div>
              <div
                className={`${s.fbFace} ${s.fbBackFace}`}
                onClick={() => go(position - 1)}
                inert={!back || !shown.includes(frontIndex + 1)}
                aria-hidden={!back || !shown.includes(frontIndex + 1)}
              >
                {back ? renderFace(back) : <div className={s.fbBlank} />}
              </div>
            </div>
          );
        })}

        {/* Hidden page used to measure how much text fits (same size and type as a real page). */}
        <div className={`${s.fbLeaf} ${s.fbMeasure}`} aria-hidden="true">
          <div className={`${s.fbFace} ${s.fbFront}`}>
            <div className={s.fbPage}>
              <p className={s.fbRunningHead}>&nbsp;</p>
              <div ref={measureRef} className={s.fbArea} />
              <p className={s.fbFolio}>&nbsp;</p>
            </div>
          </div>
        </div>
      </div>

      <div className={s.fbControls}>
        <button type="button" className={s.fbButton} onClick={() => go(position - 1)} disabled={position === 0} aria-label="Previous page">
          <Icon icon={faChevronLeft} />
        </button>
        <span className={s.fbStatus} aria-live="polite">
          {status}
        </span>
        <button type="button" className={s.fbButton} onClick={() => go(position + 1)} disabled={position >= max || !pages} aria-label="Next page">
          <Icon icon={faChevronRight} />
        </button>
      </div>
    </div>
  );
}
