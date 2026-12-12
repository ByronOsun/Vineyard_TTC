import "server-only";
import { eq } from "drizzle-orm";
import { hashIp } from "@/lib/auth/secret";
import type { ContactInput } from "@/lib/contact/schema";
import type { SendResult } from "@/lib/contact/mailer";
import type { Database } from "@/lib/db/client";
import * as t from "@/lib/db/schema";
import type { OrderInput } from "@/lib/orders/schema";

/**
 * The inbox: contact messages and book orders are saved BEFORE the email is sent, and the email's delivery is
 * recorded separately (sent / failed / not configured). A message is therefore never lost when email fails, and the
 * CMS shows which emails did not go out.
 */
export type Saved = { id: string; duplicate: boolean };
export type InboxStore<I> = {
  save: (input: I, meta: { key: string; clientKey: string; bookTitle?: string }) => Promise<Saved>;
  recordDelivery: (id: string, result: SendResult) => Promise<void>;
};

/** What is stored about an email attempt (errors shortened; never any credentials). */
export function deliveryColumns(result: SendResult) {
  return result.ok
    ? { emailStatus: "sent" as const, emailMessageId: result.id.slice(0, 200), emailError: null }
    : { emailStatus: result.notConfigured ? ("not_configured" as const) : ("failed" as const), emailError: result.error.slice(0, 500), emailMessageId: null };
}

/** IP addresses are kept only as keyed hashes (abuse handling), never in clear. */
function ipHashOf(clientKey: string): string | null {
  try {
    return hashIp(clientKey);
  } catch {
    return null;
  }
}

export function contactStore(db: () => Database): InboxStore<ContactInput> {
  return {
    async save(input, meta) {
      const [row] = await db()
        .insert(t.contactEnquiries)
        .values({ name: input.name, email: input.email, subject: input.subject, message: input.message, consent: input.consent === "on", submissionKey: meta.key, ipHash: ipHashOf(meta.clientKey) })
        .onConflictDoNothing({ target: t.contactEnquiries.submissionKey })
        .returning({ id: t.contactEnquiries.id });
      if (row) return { id: row.id, duplicate: false };
      const [existing] = await db().select({ id: t.contactEnquiries.id }).from(t.contactEnquiries).where(eq(t.contactEnquiries.submissionKey, meta.key));
      return { id: existing.id, duplicate: true };
    },
    async recordDelivery(id, result) {
      await db().update(t.contactEnquiries).set(deliveryColumns(result)).where(eq(t.contactEnquiries.id, id));
    },
  };
}

export function orderStore(db: () => Database): InboxStore<OrderInput> {
  return {
    async save(input, meta) {
      const [book] = await db().select({ id: t.books.id, title: t.books.title }).from(t.books).where(eq(t.books.slug, input.slug));
      const [row] = await db()
        .insert(t.bookOrders)
        .values({
          bookId: book?.id ?? null,
          bookTitle: meta.bookTitle ?? book?.title ?? input.slug,
          format: input.format,
          quantity: input.quantity,
          name: input.name,
          email: input.email,
          phone: input.phone,
          address: input.format === "hardcopy" ? input.address : "",
          notes: input.notes,
          submissionKey: meta.key,
          ipHash: ipHashOf(meta.clientKey),
        })
        .onConflictDoNothing({ target: t.bookOrders.submissionKey })
        .returning({ id: t.bookOrders.id });
      if (row) return { id: row.id, duplicate: false };
      const [existing] = await db().select({ id: t.bookOrders.id }).from(t.bookOrders).where(eq(t.bookOrders.submissionKey, meta.key));
      return { id: existing.id, duplicate: true };
    },
    async recordDelivery(id, result) {
      await db().update(t.bookOrders).set(deliveryColumns(result)).where(eq(t.bookOrders.id, id));
    },
  };
}
