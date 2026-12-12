"use server";

import { headers } from "next/headers";
import { RateLimiter } from "@/lib/contact/rate-limit";
import type { OrderFormState } from "./form-state";
import { resendOrderMailer } from "./mailer";
import { getPublicationsContent } from "@/lib/cms/content";
import { submitOrder } from "./submit";
import { getDatabase } from "@/lib/db";
import { orderStore } from "@/lib/inbox/store";

const store = orderStore(getDatabase);

/** 10 orders per IP per hour (in memory; same limitation as the contact form, see docs/contact-form.md). */
const orderRateLimiter = new RateLimiter(10, 60 * 60 * 1000);

/** Server Action behind the checkout dialog. Works with and without JavaScript. */
export async function placeOrder(_prev: OrderFormState, form: FormData): Promise<OrderFormState> {
  const h = await headers();
  const clientKey = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
  // Orders are checked against the PUBLISHED catalogue in the CMS (an unpublished book cannot be ordered).
  const { books } = await getPublicationsContent();
  return submitOrder(form, { mailer: resendOrderMailer, limiter: orderRateLimiter, clientKey, findBook: (slug) => books.find((b) => b.slug === slug), store });
}
