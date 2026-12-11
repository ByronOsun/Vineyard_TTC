import { z } from "zod";
import { getBook as getBuiltInBook } from "@/lib/content/books";
import type { BookFormat } from "@/lib/content/books";
import { orderMessages as m } from "./form-state";

// No Zod JIT: the site's Content-Security-Policy blocks `new Function` (see lib/contact/schema.ts).
z.config({ jitless: true });

/** Strip control characters (including CR/LF, so nothing can be smuggled into mail headers). */
const singleLine = (s: string) => s.replace(/[\u0000-\u001f\u007f]+/g, " ").trim();
/** Multi-line fields keep line breaks but lose other control characters. */
const multiLine = (s: string) => s.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, " ").trim();

const text = (max: number, clean: (s: string) => string) =>
  z
    .string({ error: m.required })
    .transform(clean)
    .pipe(z.string().max(max, m.invalidValue));

export type OrderBook = { slug: string; title: string; formats: Record<BookFormat, { available: boolean; price: number | null }> };
export type FindBook = (slug: string) => OrderBook | undefined;

/** The built-in catalogue (tests and fallback); the checkout passes the published CMS catalogue instead. */
export const findBuiltInBook: FindBook = (slug) => getBuiltInBook(slug);

/**
 * Server-side validation of a book order. A hardcopy needs a delivery address and a quantity (1–50);
 * an ebook is always one copy. The book must exist (be published) and offer the chosen format.
 */
export const orderSchemaFor = (findBook: FindBook) =>
  z
  .object({
    slug: text(200, singleLine),
    format: z.enum(["hardcopy", "ebook"], { error: m.required }),
    quantity: z.coerce.number({ error: m.invalidValue }).int(m.invalidValue).min(1, m.invalidValue).max(50, m.invalidValue),
    name: text(120, singleLine).pipe(z.string().min(1, m.required)),
    email: text(254, singleLine).pipe(z.string().min(1, m.required).pipe(z.email(m.invalidEmail))),
    phone: text(30, singleLine).pipe(z.string().min(1, m.required).regex(/^\+?[0-9][0-9 ()-]{6,}$/, m.invalidPhone)),
    address: text(500, multiLine),
    notes: text(1000, multiLine),
  })
  .superRefine((o, ctx) => {
    const book = findBook(o.slug);
    if (!book) {
      ctx.addIssue({ code: "custom", path: ["slug"], message: m.unknownBook });
      return;
    }
    if (!book.formats[o.format].available) ctx.addIssue({ code: "custom", path: ["format"], message: m.unavailable });
    if (o.format === "hardcopy" && !o.address) ctx.addIssue({ code: "custom", path: ["address"], message: m.addressRequired });
  })
  .transform((o) => ({ ...o, quantity: o.format === "ebook" ? 1 : o.quantity }));

export const orderSchema = orderSchemaFor(findBuiltInBook);

export type OrderInput = z.infer<typeof orderSchema>;
