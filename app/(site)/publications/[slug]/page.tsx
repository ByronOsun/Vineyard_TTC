import { faWhatsapp } from "@fortawesome/free-brands-svg-icons";
import { faCartShopping } from "@fortawesome/free-solid-svg-icons";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { randomUUID } from "node:crypto";
import { Suspense } from "react";
import s from "@/components/books/Books.module.css";
import { CheckoutDialog } from "@/components/books/CheckoutDialog";
import { CoverArt } from "@/components/books/CoverArt";
import { FlipBook } from "@/components/books/FlipBook";
import { Icon } from "@/components/ui/Icon";
import { QuoteMarks } from "@/components/ui/QuoteMarks";
import { getBook, getPublicationsContent, getSeo, getSiteSettings } from "@/lib/cms/content";
import { buildMetadata } from "@/lib/cms/metadata";
import type { BookContent as Book } from "@/lib/cms/types";
import { bookFormatOrder, formatLabels, formatPrice } from "@/lib/content/books";
import { issueFormToken } from "@/lib/contact/spam";
import { whatsappOrderHref } from "@/lib/orders/whatsapp";

/** Every book page is prerendered; unknown slugs get a 404. */
export async function generateStaticParams() {
  return (await getPublicationsContent()).books.map((b) => ({ slug: b.slug }));
}

export async function generateMetadata({ params }: PageProps<"/publications/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const book = await getBook(slug);
  if (!book) return {};
  const [seo, settings] = await Promise.all([getSeo("book", slug), getSiteSettings()]);
  return buildMetadata(seo, settings, `/publications/${book.slug}`, book.title);
}

/** Decorative fingerprint arcs behind the quote (as on the reference design). */
function Fingerprint() {
  const rings = [70, 125, 180, 235, 290, 345];
  return (
    <svg className={s.fingerprint} viewBox="0 0 760 760" aria-hidden="true" focusable="false">
      {rings.map((r, i) => (
        <circle key={r} cx="380" cy="420" r={r} strokeDasharray={`${r * (4.2 - i * 0.25)} ${r * 0.9}`} transform={`rotate(${200 + i * 17} 380 420)`} />
      ))}
    </svg>
  );
}

/** Per-request form token and idempotency key for the checkout, streamed into the otherwise static page. */
async function Checkout({ book }: { book: Book }) {
  await connection();
  let token = "";
  try {
    token = issueFormToken();
  } catch (error) {
    // Missing CONTACT_FORM_SECRET in production: the dialog still opens; submissions fail safely.
    console.error(`[order] ${error instanceof Error ? error.message : String(error)}`);
  }
  const { slug, title, shortTitle, author, cover, coverAlt, formats } = book;
  return <CheckoutDialog book={{ slug, title, shortTitle, author, cover, coverAlt, formats }} token={token} initialKey={randomUUID()} />;
}

/**
 * A book: the quote layout of the reference design (big quote with blue emphasis and quotation marks), the
 * overview as a 3D flip book, an ORDER NOW band with the checkout, then the topics, facts and more books.
 *
 * The page itself does not read `params`: the book is read inside Suspense (as on the article route), so the
 * route keeps a shared shell for instant client navigations. Every known book is still prerendered at build
 * time (generateStaticParams), and unknown slugs get a real 404 from proxy.ts before streaming starts.
 */
export default function BookPage({ params }: PageProps<"/publications/[slug]">) {
  return (
    <Suspense fallback={<div className={s.bookHero} style={{ minHeight: "100vh" }} aria-busy="true" />}>
      <BookDetails params={params} />
    </Suspense>
  );
}

async function BookDetails({ params }: { params: PageProps<"/publications/[slug]">["params"] }) {
  const { slug } = await params;
  const book = await getBook(slug);
  if (!book) notFound();
  const offered = bookFormatOrder.filter((f) => book.formats[f].available);
  const others = (await getPublicationsContent()).books.filter((b) => b.slug !== book.slug);

  return (
    <>
      <section className={s.bookHero} aria-labelledby="book-title">
        <Fingerprint />
        <div className={s.bookHeroInner}>
          <div className={s.bookQuote}>
            <blockquote className="m-0">
              <p className={s.bookQuoteText}>
                <strong>{book.quote.lead}</strong> {book.quote.body}
                <span className={s.bookQuoteEmphasis}>{book.quote.emphasis}</span>
              </p>
            </blockquote>
            <p className={s.bookQuoteBy}>{book.quote.by}</p>
            <p className={s.bookQuoteRole}>{book.quote.role}</p>
          </div>
          <QuoteMarks className={s.bookMarks} />
          <h1 id="book-title" className="visually-hidden">
            {book.title}
          </h1>
          <FlipBook
            book={{ title: book.title, shortTitle: book.shortTitle, author: book.author, cover: book.cover, coverAlt: book.coverAlt, tagline: book.tagline, overview: book.overview, amazonUrl: book.amazonUrl }}
          />
        </div>

        <div id="order" className={s.orderBand}>
          <div className={s.orderBandInner}>
            <span className={s.orderCover}>
              <CoverArt book={book} sizes="92px" />
            </span>
            <div className={s.orderText}>
              <p className={s.orderTitle}>Order now!</p>
              <p className={s.orderPrice}>
                {offered.map((f) => `${formatLabels[f]}: ${formatPrice(book.formats[f].price)}`).join(" · ")}
              </p>
            </div>
            <div className={s.orderActions}>
              {book.amazonUrl ? (
                // Sold on Amazon: the book's own product page, in a new tab.
                <a className={s.checkoutButton} href={book.amazonUrl} target="_blank" rel="noopener noreferrer">
                  <Icon icon={faCartShopping} />
                  Checkout
                </a>
              ) : (
                <Suspense fallback={<span className={s.checkoutButton} aria-hidden="true">Checkout</span>}>
                  <Checkout book={book} />
                </Suspense>
              )}
              <a className={s.whatsappButton} href={whatsappOrderHref(book.title)} target="_blank" rel="noopener noreferrer">
                <Icon icon={faWhatsapp} /> WhatsApp
              </a>
            </div>
          </div>
        </div>
      </section>

      <section className={s.details}>
        <div className="container-bs">
          <div className={s.detailsGrid}>
            <div>
              <h2 className={s.sectionTitle}>About this book</h2>
              <p>
                <strong>{book.overview.heading}.</strong> {book.tagline}
              </p>
              <p className="font-bold">{book.overview.topicsLead}</p>
              <ul className={s.topics}>
                {book.overview.topics.map((topic) => (
                  <li key={topic}>{topic}</li>
                ))}
              </ul>
              {book.overview.outro.map((p) => (
                <p key={p}>{p}</p>
              ))}
              {/* The full overview as plain text (also what search engines and screen readers get in one piece). */}
              <details className={s.overviewFull}>
                <summary>Read the full overview</summary>
                {book.overview.intro.map((p) => (
                  <p key={p}>{p}</p>
                ))}
                {book.overview.closing.map((p) => (
                  <p key={p} className="font-bold">
                    {p}
                  </p>
                ))}
              </details>
              {book.excerpt.length ? (
                <div className={s.excerpt}>
                  <h3 className={s.sectionTitle}>Read an excerpt</h3>
                  {book.excerpt.map((p) => (
                    <p key={p}>{p}</p>
                  ))}
                </div>
              ) : null}
            </div>
            <dl className={s.facts}>
              <dt>Title</dt>
              <dd>{book.title}</dd>
              {book.author ? (
                <>
                  <dt>Author</dt>
                  <dd>{book.author}</dd>
                </>
              ) : null}
              {offered.map((f) => (
                <div key={f}>
                  <dt>{formatLabels[f]}</dt>
                  <dd>{formatPrice(book.formats[f].price)}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </section>

      {others.length ? (
        <section className={s.catalogue} aria-labelledby="more-books">
          <div className="container-bs">
            <h2 id="more-books" className={s.catalogueHeading}>
              More books
            </h2>
            <p className={s.catalogueIntro}>
              <Link href="/publications">See all publications</Link>
            </p>
            <ul className={s.grid}>
              {others.map((b) => {
                return (
                  <li key={b.slug}>
                    <article className={s.card}>
                      <div className={s.cardCover}>
                        <CoverArt book={b} sizes="(min-width: 1200px) 360px, (min-width: 576px) 50vw, 100vw" />
                      </div>
                      <div className={s.cardBody}>
                        <h3 className={s.cardTitle}>{b.title}</h3>
                        <p className={s.cardTagline}>{b.tagline}</p>
                        <div className={s.cardFooter}>
                          <span />
                          <Link href={`/publications/${b.slug}`} className={s.cardLink} aria-label={`Read more about ${b.title}`}>
                            Read more
                          </Link>
                        </div>
                      </div>
                    </article>
                  </li>
                );
              })}
            </ul>
          </div>
        </section>
      ) : null}
    </>
  );
}
