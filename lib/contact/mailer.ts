import "server-only";
import { sendNotification, type SendResult } from "@/lib/email/resend";
import { site } from "@/lib/site";
import type { ContactInput } from "./schema";

/** The notification email for a contact enquiry (sent by lib/email/resend.ts to CONTACT_TO_EMAIL). */

export type { SendResult };
export type Mailer = (input: ContactInput, idempotencyKey: string, meta?: { receivedAt?: Date }) => Promise<SendResult>;

export const ENQUIRY_SUBJECT = "New Website Enquiry — Vineyard TTC";

/** Visitors' text is untrusted: everything they typed goes through this before it enters the HTML. */
export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Kenyan time, e.g. "13 December 2026 at 14:05 (East Africa Time)". */
const formatReceived = (d: Date) => `${new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeStyle: "short", timeZone: "Africa/Nairobi" }).format(d)} (East Africa Time)`;

export function buildEmail(input: ContactInput, receivedAt = new Date()) {
  const received = formatReceived(receivedAt);
  const origin = `This message was sent from the contact form on the Vineyard TTC website (${site.url}/contact).`;
  const note = "The sender agreed to the privacy note and the storing of the submitted information. Reply to this email to answer them directly.";

  const text = [
    "New enquiry from the Vineyard TTC website",
    "",
    `Name: ${input.name}`,
    `Email: ${input.email}`,
    `Subject: ${input.subject}`,
    `Received: ${received}`,
    "",
    "Message:",
    input.message,
    "",
    "--",
    origin,
    note,
  ].join("\n");

  const e = { name: escapeHtml(input.name), email: escapeHtml(input.email), subject: escapeHtml(input.subject), message: escapeHtml(input.message).replace(/\r?\n/g, "<br>") };
  const mailto = `mailto:${encodeURIComponent(input.email).replace(/%40/g, "@")}`;
  const row = (label: string, value: string) =>
    `<tr><td style="padding:6px 16px 6px 0;color:#64748b;font-size:14px;vertical-align:top;white-space:nowrap">${label}</td><td style="padding:6px 0;color:#0e1733;font-size:15px;word-break:break-word">${value}</td></tr>`;
  // Tables and inline styles: what email programs (including Outlook) display reliably.
  const html = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(ENQUIRY_SUBJECT)}</title></head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:8px;overflow:hidden">
<tr><td style="padding:20px 24px"><img src="${site.url}/images/branding/vineyard-logo.png" width="193" height="80" alt="Vineyard TTC" style="display:block;border:0"></td></tr>
<tr><td style="padding:16px 24px;background:#1ba9ca;color:#ffffff;font-size:20px;font-weight:bold">New website enquiry</td></tr>
<tr><td style="padding:20px 24px 8px">
<table role="presentation" cellpadding="0" cellspacing="0">${row("Name", e.name)}${row("Email", `<a href="${escapeHtml(mailto)}" style="color:#1d36b8">${e.email}</a>`)}${row("Subject", e.subject)}${row("Received", received)}</table>
</td></tr>
<tr><td style="padding:8px 24px 24px"><div style="padding:16px;background:#f8fafc;border-left:4px solid #1ba9ca;color:#0e1733;font-size:15px;line-height:1.6;word-break:break-word">${e.message}</div></td></tr>
<tr><td style="padding:16px 24px;border-top:1px solid #e2e8f0;color:#64748b;font-size:12px;line-height:1.5">${escapeHtml(origin)}<br>${escapeHtml(note)}</td></tr>
</table>
</td></tr></table>
</body>
</html>`;
  return { subject: ENQUIRY_SUBJECT, text, html };
}

export const resendMailer: Mailer = (input, idempotencyKey, meta) =>
  sendNotification({ replyTo: input.email, ...buildEmail(input, meta?.receivedAt) }, `contact-form/${idempotencyKey}`);
