"use client";

import { faPhone } from "@fortawesome/free-solid-svg-icons";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import type { BookContent as Book } from "@/lib/cms/types";
import { CoverArt } from "./CoverArt";
import s from "./Books.module.css";

/** How long each book "rings" before the next one calls in (unless answered). */
const RING_MS = 7000;

type Props = {
  books: readonly Pick<Book, "slug" | "title" | "shortTitle" | "author" | "cover" | "coverAlt" | "tagline">[];
  notes: readonly string[];
  closingText: string;
};

/**
 * Catalogue hero in the "July is here" layout: the books call in one after another on a phone-call mockup.
 * Answering (green) shows the book's short description and a "Read more" link to its page; declining (red)
 * moves to the next book. The headline and the open-book mockup follow the current caller.
 * Ringing pauses while the pointer is on the call, and does not rotate when reduced motion is preferred.
 */
export function BookCallHero({ books, notes, closingText }: Props) {
  const [index, setIndex] = useState(0);
  const [answered, setAnswered] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const book = books[index];
  const next = () => {
    setAnswered(false);
    setSeconds(0);
    setIndex((i) => (i + 1) % books.length);
  };

  // A ringing call moves on to the next book after RING_MS.
  useEffect(() => {
    if (answered || hovered || books.length < 2) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = window.setTimeout(() => setIndex((i) => (i + 1) % books.length), RING_MS);
    return () => window.clearTimeout(id);
  }, [index, answered, hovered, books.length]);

  // Call timer while answered.
  useEffect(() => {
    if (!answered) return;
    const id = window.setInterval(() => setSeconds((n) => n + 1), 1000);
    return () => window.clearInterval(id);
  }, [answered]);

  const timer = `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
  const number = String(index + 1).padStart(2, "0");

  return (
    <section className={s.callHero} aria-label="Our books">
      <p className={s.handle}>Vineyard Publications</p>

      {/* The call mockup. Keyed by book so each new caller replays the ring-in animation. */}
      <div
        className={`${s.call} ${answered ? s.callAnswered : s.callRinging}`}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
      >
        <div key={book.slug} className={s.callBar}>
          <span className={s.callAvatar}>
            {/* Every cover is loaded up front and only the caller's is shown, so a new call never shows a blank. */}
            {books.map((b, i) => (
              <CoverArt key={b.slug} book={b} sizes="56px" decorative eager className={i === index ? "" : "opacity-0"} />
            ))}
          </span>
          <span className={s.callText}>
            <span className={s.callLabel}>{answered ? timer : "Incoming Call"}</span>
            <span className={s.callTitle}>{book.shortTitle}</span>
          </span>
          <button type="button" className={`${s.callButton} ${s.decline}`} onClick={next} aria-label={answered ? "End call, next book" : "Decline, next book"}>
            <Icon icon={faPhone} />
          </button>
          {answered ? null : (
            <button
              type="button"
              className={`${s.callButton} ${s.accept}`}
              onClick={() => setAnswered(true)}
              aria-label={`Answer: about ${book.title}`}
            >
              <Icon icon={faPhone} />
            </button>
          )}
        </div>
        <div className={s.callPanel} aria-hidden={!answered} inert={!answered}>
          <div>
            <p className={s.callPanelTitle}>{book.title}</p>
            <p className={s.callPanelText}>{book.tagline}</p>
            <Link href={`/publications/${book.slug}`} className={s.readMore}>
              Read more
            </Link>
          </div>
        </div>
      </div>
      <p className="visually-hidden" aria-live="polite">
        {answered ? `${book.title}: ${book.tagline}` : `Incoming call: ${book.title}`}
      </p>

      <div className={s.headline}>
        <h1 key={book.slug} className={s.headlineTitle}>
          {book.shortTitle}
        </h1>
        <p className={s.headlineSub}>is here</p>
      </div>

      <ul className={s.sideNotes}>
        {notes.map((n) => (
          <li key={n}>{n}</li>
        ))}
      </ul>

      {/* Open-book mockup: left page shows the cover, right page the book number and name. */}
      <div className={s.bookStage} aria-hidden="true">
        <div className={s.openBook}>
          <div className={s.pageLeft}>
            <span className={s.pageCover}>
              {books.map((b, i) => (
                <CoverArt key={b.slug} book={b} sizes="200px" decorative eager className={i === index ? "" : "opacity-0"} />
              ))}
            </span>
            {book.author ? <span className={s.pageScript}>{book.author}</span> : null}
          </div>
          <div className={s.pageRight}>
            <span className={s.pageKicker}>Book</span>
            <span className={s.pageNumber}>{number}</span>
            <span className={s.pageName}>{book.shortTitle}</span>
          </div>
        </div>
      </div>

      <div className={s.closing}>
        {book.author ? <p className={s.closingLead}>Written by {book.author}.</p> : null}
        <p className={s.closingText}>{closingText}</p>
      </div>
    </section>
  );
}
