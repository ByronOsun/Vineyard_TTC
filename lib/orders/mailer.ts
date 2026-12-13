import "server-only";
import { formatLabels, formatPrice } from "@/lib/content/books";
import { sendNotification, type SendResult } from "@/lib/email/resend";
import { site } from "@/lib/site";
import type { OrderBook, OrderInput } from "./schema";

/**
 * Sends a book order to the site's inbox through Resend, using the contact form's configuration
 * (RESEND_API_KEY, RESEND_FROM_EMAIL, CONTACT_TO_EMAIL). No payment is taken online: the owner replies
 * to confirm the price, payment and delivery. Reply-To is the customer, so answering the email reaches them.
 */
export type OrderMailer = (input: OrderInput, idempotencyKey: string, book?: OrderBook) => Promise<SendResult>;

export function buildOrderEmail(input: OrderInput, book?: OrderBook) {
  const title = book?.title ?? input.slug;
  const price = book ? formatPrice(book.formats[input.format].price) : "";
  return {
    subject: `[vineyardttc.co.ke] Book order: ${title} (${formatLabels[input.format]})`,
    text: [
      `Book: ${title}`,
      `Format: ${formatLabels[input.format]}`,
      `Quantity: ${input.quantity}`,
      `Listed price (each): ${price}`,
      "",
      `Name: ${input.name}`,
      `Email: ${input.email}`,
      `Phone: ${input.phone}`,
      ...(input.format === "hardcopy" ? ["", "Delivery address:", input.address] : []),
      ...(input.notes ? ["", "Notes:", input.notes] : []),
      "",
      "—",
      `Sent from the checkout at ${site.url}/publications`,
      "No payment has been taken. Reply to this email to confirm the price, payment and delivery.",
    ].join("\n"),
  };
}

export const resendOrderMailer: OrderMailer = (input, idempotencyKey, book) =>
  sendNotification({ replyTo: input.email, ...buildOrderEmail(input, book) }, `book-order/${idempotencyKey}`);
