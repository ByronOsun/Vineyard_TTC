import "server-only";
import { HONEYPOT_FIELD } from "@/lib/contact/form-state";
import type { RateLimiter } from "@/lib/contact/rate-limit";
import { isHoneypotFilled, verifyFormToken } from "@/lib/contact/spam";
import { orderFields, orderMessages as m, type OrderField, type OrderFormState, type OrderFormValues } from "./form-state";
import type { OrderMailer } from "./mailer";
import { findBuiltInBook, orderSchemaFor, type FindBook } from "./schema";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Delivered idempotency keys, so a repeated submission (double click, resubmit) is acknowledged, not resent. */
const delivered = new Map<string, number>();
const DELIVERED_TTL_MS = 24 * 60 * 60 * 1000;

export type OrderDeps = {
  mailer: OrderMailer;
  limiter: RateLimiter;
  clientKey: string;
  now?: number;
  log?: (msg: string) => void;
  /** Published books (the checkout passes the CMS catalogue); defaults to the built-in catalogue. */
  findBook?: FindBook;
};

function valuesOf(form: FormData): OrderFormValues {
  const values: OrderFormValues = {};
  for (const f of orderFields) {
    const v = form.get(f);
    if (typeof v === "string") values[f] = v.slice(0, 2000);
  }
  return values;
}

/**
 * Book order: the same protections as the contact form (honeypot, signed form token, idempotency key,
 * rate limit per client), then the order email. Success is only reported when the email was accepted.
 */
export async function submitOrder(form: FormData, deps: OrderDeps): Promise<OrderFormState> {
  const now = deps.now ?? Date.now();
  const log = deps.log ?? ((msg: string) => console.warn(`[order] ${msg}`));
  const values = valuesOf(form);

  if (isHoneypotFilled(form.get(HONEYPOT_FIELD))) {
    log("honeypot filled; dropped");
    return { status: "success", message: m.success };
  }

  const findBook = deps.findBook ?? findBuiltInBook;
  const parsed = orderSchemaFor(findBook).safeParse({
    slug: values.slug ?? "",
    format: values.format ?? "",
    quantity: values.quantity || "1",
    name: values.name ?? "",
    email: values.email ?? "",
    phone: values.phone ?? "",
    address: values.address ?? "",
    notes: values.notes ?? "",
  });
  if (!parsed.success) {
    const fieldErrors: Partial<Record<OrderField, string>> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0] as OrderField;
      if (orderFields.includes(key) && !fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    return { status: "invalid", message: m.invalid, fieldErrors, values };
  }

  const token = verifyFormToken(form.get("token"), now);
  if (!token.ok) {
    log(`token rejected: ${token.reason}`);
    return { status: "error", message: token.reason === "too-fast" ? m.tooFast : m.failure, values };
  }

  const key = form.get("idempotencyKey");
  if (typeof key !== "string" || !UUID.test(key)) {
    log("missing or malformed idempotency key");
    return { status: "error", message: m.failure, values };
  }
  for (const [k, t] of delivered) if (now - t > DELIVERED_TTL_MS) delivered.delete(k);
  if (delivered.has(key)) return { status: "success", message: m.success };

  if (!deps.limiter.allow(deps.clientKey, now)) {
    log(`rate limited: ${deps.clientKey}`);
    return { status: "error", message: m.rateLimited, values };
  }

  const result = await deps.mailer(parsed.data, key, findBook(parsed.data.slug));
  if (!result.ok) {
    log(`send failed: ${result.error}`);
    return { status: "error", message: m.failure, values };
  }
  delivered.set(key, now);
  return { status: "success", message: m.success };
}
