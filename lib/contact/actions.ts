"use server";

import { headers } from "next/headers";
import { resendMailer } from "@/lib/contact/mailer";
import { contactRateLimiter } from "@/lib/contact/rate-limit";
import { submitContact, type ContactFormState } from "@/lib/contact/submit";
import { getDatabase } from "@/lib/db";
import { contactStore } from "@/lib/inbox/store";

const store = contactStore(getDatabase);

/** Server Action behind the contact form. Works with and without JavaScript (progressive enhancement). */
export async function sendContactMessage(_prev: ContactFormState, form: FormData): Promise<ContactFormState> {
  const h = await headers();
  const clientKey = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
  return submitContact(form, { mailer: resendMailer, limiter: contactRateLimiter, clientKey, store });
}
