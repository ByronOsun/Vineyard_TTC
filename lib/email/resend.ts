import "server-only";
import { Resend } from "resend";

/**
 * The one place that sends email (contact enquiries and book orders), through Resend. Server-only: the API key never
 * reaches the browser, a log, an error message or the database.
 *
 * Environment (see .env.example and docs/contact-form.md), all three required:
 *   RESEND_API_KEY     – Resend API key
 *   RESEND_FROM_EMAIL  – sender on a domain verified in Resend: "name@domain" or "Name <name@domain>"
 *   CONTACT_TO_EMAIL   – the recipient of every notification. There is deliberately no default: without it nothing is
 *                        sent (the message stays in the CMS inbox) rather than going to an unintended address.
 */
export type SendResult = { ok: true; id: string } | { ok: false; error: string; notConfigured?: true };

const ADDRESS = String.raw`[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+`;
const RECIPIENT = new RegExp(`^${ADDRESS}$`);
const SENDER = new RegExp(`^(?:${ADDRESS}|[^<>\\r\\n]*<${ADDRESS}>)$`);

export type MailConfig = { ok: true; apiKey: string; from: string; to: string } | { ok: false; error: string };

/** The validated settings, or an error naming the variables that are missing or malformed (never their values). */
export function mailConfig(env: Record<string, string | undefined> = process.env): MailConfig {
  const apiKey = env.RESEND_API_KEY?.trim() ?? "";
  const from = env.RESEND_FROM_EMAIL?.trim() ?? "";
  const to = env.CONTACT_TO_EMAIL?.trim() ?? "";
  const missing = [!apiKey && "RESEND_API_KEY", !from && "RESEND_FROM_EMAIL", !to && "CONTACT_TO_EMAIL"].filter(Boolean);
  if (missing.length) return { ok: false, error: `Email is not configured: ${missing.join(", ")} not set.` };
  const invalid = [/\s/.test(apiKey) && "RESEND_API_KEY", !SENDER.test(from) && "RESEND_FROM_EMAIL", !RECIPIENT.test(to) && "CONTACT_TO_EMAIL"].filter(Boolean);
  if (invalid.length) return { ok: false, error: `Email is not configured: ${invalid.join(", ")} not valid.` };
  return { ok: true, apiKey, from, to };
}

export type Email = { replyTo: string; subject: string; text: string; html?: string };

/**
 * Sends one notification to CONTACT_TO_EMAIL. Never throws: the result says whether Resend accepted it. Resend sends
 * a repeated `idempotencyKey` only once.
 */
export async function sendNotification(email: Email, idempotencyKey: string): Promise<SendResult> {
  const config = mailConfig();
  if (!config.ok) return { ok: false, error: config.error, notConfigured: true };
  const failed = (message: string): SendResult => ({ ok: false, error: message.split(config.apiKey).join("[redacted]") });
  try {
    const { data, error } = await new Resend(config.apiKey).emails.send({ from: config.from, to: config.to, ...email }, { idempotencyKey });
    return error ? failed(`${error.name}: ${error.message}`) : { ok: true, id: data.id };
  } catch (e) {
    return failed(e instanceof Error ? e.message : String(e));
  }
}
