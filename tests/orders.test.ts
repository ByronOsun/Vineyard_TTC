import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { books, formatPrice, getBook } from "@/lib/content/books";
import { RateLimiter } from "@/lib/contact/rate-limit";
import { issueFormToken } from "@/lib/contact/spam";
import { orderMessages as m } from "@/lib/orders/form-state";
import { buildOrderEmail, type OrderMailer } from "@/lib/orders/mailer";
import { orderSchema } from "@/lib/orders/schema";
import { submitOrder } from "@/lib/orders/submit";
import { whatsappOrderHref } from "@/lib/orders/whatsapp";
import { subNav } from "@/lib/nav";
import { landing } from "@/lib/content/landing";

const T0 = 1_800_000_000_000;
const book = books[0];

function form(overrides: Record<string, string | undefined> = {}) {
  const base: Record<string, string | undefined> = {
    slug: book.slug,
    format: "hardcopy",
    quantity: "2",
    name: "Jane Doe",
    email: "jane@example.com",
    phone: "+254 700 000 000",
    address: "P.O. Box 1, Nairobi",
    notes: "",
    website: "",
    token: issueFormToken(T0),
    idempotencyKey: randomUUID(),
    ...overrides,
  };
  const fd = new FormData();
  for (const [k, v] of Object.entries(base)) if (v !== undefined) fd.set(k, v);
  return fd;
}

function deps(limiter = new RateLimiter(10, 3_600_000)) {
  const send = vi.fn<OrderMailer>(async () => ({ ok: true, id: "msg_1" }));
  return { send, deps: { mailer: send, limiter, clientKey: "1.2.3.4", now: T0 + 10_000, log: () => {} } };
}

const valid = { slug: book.slug, format: "hardcopy", quantity: "1", name: "A", email: "a@b.co", phone: "0700000000", address: "Nairobi", notes: "" };

describe("books catalogue", () => {
  it("has unique slugs, and every book is reachable from the menus", () => {
    expect(new Set(books.map((b) => b.slug)).size).toBe(books.length);
    const links = subNav["/publications"].map((l) => l.href);
    for (const b of books) expect(links).toContain(`/publications/${b.slug}`);
    expect(landing.menu.items.map((i) => i.href)).toContain("/publications");
  });
  it("shows 'Price on request' until a price is set", () => {
    expect(formatPrice(null)).toBe("Price on request");
    expect(formatPrice(1500)).toBe("KES 1,500");
  });
});

describe("order schema", () => {
  it("accepts a valid hardcopy order and strips header-injection characters", () => {
    const r = orderSchema.safeParse({ ...valid, name: "A\r\nBcc: x@y.z" });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.name).not.toMatch(/[\r\n]/);
  });
  it("requires a delivery address for a hardcopy only", () => {
    const hard = orderSchema.safeParse({ ...valid, address: "" });
    expect(hard.success).toBe(false);
    expect(hard.error!.issues[0]).toMatchObject({ path: ["address"], message: m.addressRequired });
    const ebook = orderSchema.safeParse({ ...valid, format: "ebook", address: "", quantity: "7" });
    expect(ebook.success).toBe(true);
    if (ebook.success) expect(ebook.data.quantity).toBe(1);
  });
  it("rejects unknown books, bad quantities, emails and phone numbers", () => {
    expect(orderSchema.safeParse({ ...valid, slug: "nope" }).error!.issues[0].message).toBe(m.unknownBook);
    expect(orderSchema.safeParse({ ...valid, quantity: "0" }).success).toBe(false);
    expect(orderSchema.safeParse({ ...valid, quantity: "51" }).success).toBe(false);
    expect(orderSchema.safeParse({ ...valid, email: "nope" }).success).toBe(false);
    expect(orderSchema.safeParse({ ...valid, phone: "abc" }).success).toBe(false);
  });
});

describe("submitOrder", () => {
  it("emails a valid order and reports success", async () => {
    const { send, deps: d } = deps();
    const res = await submitOrder(form(), d);
    expect(res).toEqual({ status: "success", message: m.success });
    expect(send).toHaveBeenCalledOnce();
    expect(send.mock.calls[0][0]).toMatchObject({ slug: book.slug, format: "hardcopy", quantity: 2 });
  });
  it("returns field errors and the typed values for an invalid order", async () => {
    const { send, deps: d } = deps();
    const res = await submitOrder(form({ email: "bad", address: "" }), d);
    expect(res.status).toBe("invalid");
    if (res.status === "invalid") {
      expect(res.fieldErrors).toMatchObject({ email: m.invalidEmail, address: m.addressRequired });
      expect(res.values.name).toBe("Jane Doe");
    }
    expect(send).not.toHaveBeenCalled();
  });
  it("drops honeypot submissions silently", async () => {
    const { send, deps: d } = deps();
    expect((await submitOrder(form({ website: "spam" }), d)).status).toBe("success");
    expect(send).not.toHaveBeenCalled();
  });
  it("rejects a forged token and a too-fast submission", async () => {
    const { send, deps: d } = deps();
    expect(await submitOrder(form({ token: "1.forged" }), d)).toMatchObject({ status: "error", message: m.failure });
    expect(await submitOrder(form({ token: issueFormToken(d.now - 500) }), d)).toMatchObject({ status: "error", message: m.tooFast });
    expect(send).not.toHaveBeenCalled();
  });
  it("sends a repeated submission (same idempotency key) only once", async () => {
    const { send, deps: d } = deps();
    const key = randomUUID();
    await submitOrder(form({ idempotencyKey: key }), d);
    expect((await submitOrder(form({ idempotencyKey: key }), d)).status).toBe("success");
    expect(send).toHaveBeenCalledOnce();
  });
  it("rate-limits per client", async () => {
    const { deps: d } = deps(new RateLimiter(1, 3_600_000));
    await submitOrder(form(), d);
    expect(await submitOrder(form(), d)).toMatchObject({ status: "error", message: m.rateLimited });
  });
  it("refuses a book that is not in the published catalogue passed by the checkout", async () => {
    const { send, deps: d } = deps();
    const res = await submitOrder(form(), { ...d, findBook: () => undefined });
    expect(res).toMatchObject({ status: "invalid", fieldErrors: { slug: m.unknownBook } });
    expect(send).not.toHaveBeenCalled();
  });
  it("reports failure when the email is not accepted", async () => {
    const { deps: d } = deps();
    d.mailer.mockResolvedValueOnce({ ok: false, error: "down" });
    expect(await submitOrder(form(), d)).toMatchObject({ status: "error", message: m.failure });
  });
});

describe("order email and WhatsApp link", () => {
  it("names the book, format, quantity and customer, and says no payment was taken", () => {
    const { subject, text } = buildOrderEmail({ ...valid, format: "hardcopy", quantity: 2 } as never, getBook(book.slug));
    expect(subject).toContain(getBook(book.slug)!.title);
    expect(subject).toContain("Hardcopy");
    expect(text).toContain("Quantity: 2");
    expect(text).toContain("Delivery address:");
    expect(text).toContain("No payment has been taken");
  });
  it("prefills the WhatsApp message", () => {
    const href = whatsappOrderHref(book.title, "ebook");
    expect(href).toMatch(/^https:\/\/wa\.me\/254706671468\?text=/);
    expect(decodeURIComponent(href.split("text=")[1])).toBe(`Hello Vineyard, I would like to order "${book.title}" (Ebook).`);
  });
});
