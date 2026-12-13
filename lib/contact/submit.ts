import "server-only";
import { contactForm } from "@/lib/content/contact";
import { HONEYPOT_FIELD, type ContactFormState, type ContactFormValues } from "./form-state";
import type { InboxStore } from "@/lib/inbox/store";
import type { Mailer } from "./mailer";
import type { RateLimiter } from "./rate-limit";
import { contactFields, contactSchema, type ContactField, type ContactInput } from "./schema";
import { isHoneypotFilled, verifyFormToken } from "./spam";

export type { ContactFormState, ContactFormValues } from "./form-state";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Successful idempotency keys, so a repeated submission (double click, resubmit) is answered without resending. */
const delivered = new Map<string, number>();
const DELIVERED_TTL_MS = 24 * 60 * 60 * 1000;

export type SubmitDeps = {
  mailer: Mailer;
  limiter: RateLimiter;
  clientKey: string;
  now?: number;
  log?: (msg: string) => void;
  /** The CMS inbox. When given, the message is saved first and the email's delivery is recorded separately. */
  store?: InboxStore<ContactInput>;
};

function valuesOf(form: FormData): ContactFormValues {
  const s = (k: string) => {
    const v = form.get(k);
    return typeof v === "string" ? v.slice(0, 6000) : "";
  };
  return { name: s("name"), email: s("email"), subject: s("subject"), message: s("message"), consent: form.get("consent") === "on" };
}

export async function submitContact(form: FormData, deps: SubmitDeps): Promise<ContactFormState> {
  const m = contactForm.messages;
  const now = deps.now ?? Date.now();
  const log = deps.log ?? ((msg: string) => console.warn(`[contact] ${msg}`));
  const values = valuesOf(form);

  // 1. Honeypot: pretend success so bots learn nothing, but send nothing.
  if (isHoneypotFilled(form.get(HONEYPOT_FIELD))) {
    log("honeypot filled; dropped");
    return { status: "success", message: m.success };
  }

  // 2. Validate fields (server-side, always).
  const parsed = contactSchema.safeParse({
    name: form.get("name") ?? "",
    email: form.get("email") ?? "",
    subject: form.get("subject") ?? "",
    message: form.get("message") ?? "",
    consent: form.get("consent") ?? undefined,
  });
  if (!parsed.success) {
    const fieldErrors: Partial<Record<ContactField, string>> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0] as ContactField;
      if (contactFields.includes(key) && !fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    return { status: "invalid", message: m.formInvalid, fieldErrors, values };
  }

  // 3. Form token (minimum fill time, expiry, signature).
  const token = verifyFormToken(form.get("token"), now);
  if (!token.ok) {
    log(`token rejected: ${token.reason}`);
    return { status: "error", message: token.reason === "too-fast" ? m.tooFast : m.failure, values };
  }

  // 4. Idempotency key from the form; a repeat of a delivered submission is acknowledged, not resent.
  const key = form.get("idempotencyKey");
  if (typeof key !== "string" || !UUID.test(key)) {
    log("missing or malformed idempotency key");
    return { status: "error", message: m.failure, values };
  }
  for (const [k, t] of delivered) if (now - t > DELIVERED_TTL_MS) delivered.delete(k);
  if (delivered.has(key)) return { status: "success", message: m.success };

  // 5. Rate limit per client.
  if (!deps.limiter.allow(deps.clientKey, now)) {
    log(`rate limited: ${deps.clientKey}`);
    return { status: "error", message: m.rateLimited, values };
  }

  // 6. Save to the CMS inbox. If the database is unavailable, the email alone carries the message (as before).
  let saved: { id: string; duplicate: boolean } | null = null;
  if (deps.store) {
    try {
      saved = await deps.store.save(parsed.data, { key, clientKey: deps.clientKey });
    } catch (e) {
      log(`not saved to the inbox, relying on email: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  if (saved?.duplicate) {
    delivered.set(key, now);
    return { status: "success", message: m.success };
  }

  // 7. Send the email. Success is reported when the message is safely kept: saved in the inbox, or accepted by the
  // email provider. Its delivery is recorded on the saved message either way.
  const result = await deps.mailer(parsed.data, key, { receivedAt: new Date(now) });
  if (saved) {
    await deps.store!.recordDelivery(saved.id, result).catch((e) => log(`delivery status not recorded: ${e instanceof Error ? e.message : String(e)}`));
    if (!result.ok) log(`email not sent (message ${saved.id} is in the inbox): ${result.error}`);
  } else if (!result.ok) {
    log(`send failed: ${result.error}`);
    return { status: "error", message: m.failure, values };
  }
  delivered.set(key, now);
  return { status: "success", message: m.success };
}
