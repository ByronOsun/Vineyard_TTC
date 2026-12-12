import "server-only";
import { Resend } from "resend";
import { site } from "@/lib/site";
import type { ContactInput } from "./schema";

/**
 * Sends a contact-form message through Resend. Server-only: the API key never reaches the browser.
 * Required environment (see .env.example and docs/contact-form.md):
 *   RESEND_API_KEY     – Resend API key
 *   RESEND_FROM_EMAIL  – sender on a domain verified in Resend, e.g. "Website <website@your-verified-domain>"
 *   CONTACT_TO_EMAIL   – recipient (default info@vineyardttc.co.ke)
 */

export const DEFAULT_RECIPIENT = "info@vineyardttc.co.ke";

export type SendResult = { ok: true; id: string } | { ok: false; error: string; notConfigured?: true };
export type Mailer = (input: ContactInput, idempotencyKey: string) => Promise<SendResult>;

export function mailConfig() {
  return {
    apiKey: process.env.RESEND_API_KEY ?? "",
    from: process.env.RESEND_FROM_EMAIL ?? "",
    to: process.env.CONTACT_TO_EMAIL || DEFAULT_RECIPIENT,
  };
}

export function buildEmail(input: ContactInput) {
  return {
    subject: `[vineyardttc.co.ke] ${input.subject}`,
    text: [
      `Name: ${input.name}`,
      `Email: ${input.email}`,
      `Subject: ${input.subject}`,
      "",
      input.message,
      "",
      "—",
      `Sent from the contact form at ${site.url}/contact`,
      "The sender agreed to the privacy note and the storing of the submitted information.",
    ].join("\n"),
  };
}

export const resendMailer: Mailer = async (input, idempotencyKey) => {
  const { apiKey, from, to } = mailConfig();
  if (!apiKey || !from) {
    return { ok: false, error: "Email is not configured (RESEND_API_KEY and RESEND_FROM_EMAIL are required).", notConfigured: true };
  }
  const resend = new Resend(apiKey);
  const { subject, text } = buildEmail(input);
  try {
    const { data, error } = await resend.emails.send(
      { from, to, replyTo: input.email, subject, text },
      { idempotencyKey: `contact-form/${idempotencyKey}` },
    );
    if (error) return { ok: false, error: `${error.name}: ${error.message}` };
    return { ok: true, id: data.id };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
};
