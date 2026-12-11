import Image from "next/image";
import type { BookContent as Book } from "@/lib/cms/types";
import s from "./Books.module.css";

type Props = {
  book: Pick<Book, "title" | "shortTitle" | "author" | "cover" | "coverAlt">;
  sizes: string;
  /** Decorative (alt="") where the title is already next to it. */
  decorative?: boolean;
  priority?: boolean;
  eager?: boolean;
  className?: string;
};

/**
 * A book cover filling its (relatively positioned) parent: the cover photo, or, for a book without one,
 * a typographic cover in the site's colours (title, a rule, and the author when known).
 */
export function CoverArt({ book, sizes, decorative = false, priority, eager, className = "" }: Props) {
  if (book.cover) {
    const img = book.cover;
    return (
      <Image
        src={img.src}
        alt={decorative ? "" : book.coverAlt}
        fill
        sizes={sizes}
        priority={priority}
        loading={eager && !priority ? "eager" : undefined}
        className={`object-cover ${className}`}
      />
    );
  }
  // "Main title: Subtitle" is set as a large main title over a smaller subtitle.
  const [main, ...rest] = book.title.split(":");
  const sub = rest.join(":").trim();
  return (
    <span className={`${s.typeCover} ${className}`} role={decorative ? undefined : "img"} aria-label={decorative ? undefined : book.coverAlt} aria-hidden={decorative || undefined}>
      {/* The inner box is sized in cqi: units of the cover's own width, so the type scales with the cover. */}
      <span className={s.typeCoverInner}>
        <span className={s.typeCoverTitle}>{main.trim()}</span>
        <span className={s.typeCoverRule} />
        {sub ? <span className={s.typeCoverSub}>{sub}</span> : null}
        {book.author ? <span className={s.typeCoverAuthor}>{book.author}</span> : null}
      </span>
    </span>
  );
}
