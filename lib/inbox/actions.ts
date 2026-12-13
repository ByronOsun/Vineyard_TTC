"use server";

import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { authorise } from "@/lib/auth/authorise";
import type { FormState } from "@/lib/auth/form-state";
import { logActivity } from "@/lib/cms/activity";
import { resendMailer } from "@/lib/contact/mailer";
import { getDatabase } from "@/lib/db";
import * as t from "@/lib/db/schema";
import { resendOrderMailer } from "@/lib/orders/mailer";
import { deliveryColumns } from "./store";

z.config({ jitless: true });

/**
 * Inbox actions: read / unread, archive / restore, delete, and sending a message's email again when it did not go
 * out. Every action checks the session and permission on the server. Activity entries name the action and the
 * record, not the sender's personal details.
 */

const kinds = { contact: t.contactEnquiries, orders: t.bookOrders } as const;
type Kind = keyof typeof kinds;
const label = { contact: "contact enquiry", orders: "book order" } as const;

const target = (form: FormData) => ({
  kind: z.enum(["contact", "orders"]).parse(form.get("kind")) as Kind,
  ids: z.array(z.uuid()).min(1).max(200).parse(String(form.get("ids") ?? form.get("id") ?? "").split(",").filter(Boolean)),
});

const failed = (e: unknown): FormState => {
  if (e instanceof z.ZodError) return { status: "error", message: "Invalid request." };
  console.error("[inbox]", e instanceof Error ? e.message : e);
  return { status: "error", message: "Something went wrong. Nothing was changed." };
};

/** Marks messages read, unread, archived, or brings them back from the archive (as read). */
export async function setInboxStatusAction(_prev: FormState, form: FormData): Promise<FormState> {
  const auth = await authorise("enquiries.manage");
  if (!auth.ok) return auth.state;
  try {
    const { kind, ids } = target(form);
    const to = z.enum(["read", "unread", "archived", "restore"]).parse(form.get("to"));
    const table = kinds[kind] as typeof t.contactEnquiries;
    const now = new Date();
    const values =
      to === "read"
        ? { status: "read" as const, readAt: now }
        : to === "unread"
          ? { status: "unread" as const, readAt: null }
          : to === "archived"
            ? { status: "archived" as const, archivedAt: now }
            : { status: "read" as const, archivedAt: null };
    const db = getDatabase();
    const rows = await db.update(table).set(values).where(inArray(table.id, ids)).returning({ id: table.id });
    // Opening a message marks it read without a log entry; deliberate changes are logged.
    if (form.get("quiet") !== "1")
      for (const r of rows)
        await logActivity(db, {
          actorId: auth.session.admin.id,
          action: `inbox.${to}`,
          entityType: kind === "contact" ? "contact_enquiries" : "book_orders",
          entityId: r.id,
          summary: `${auth.session.admin.name} ${to === "restore" ? "restored" : `marked as ${to}`} a ${label[kind]}`,
        });
    const n = rows.length;
    return { status: "success", message: to === "archived" ? `Archived ${n}.` : to === "restore" ? `Restored ${n} from the archive.` : `Marked ${n} as ${to}.` };
  } catch (e) {
    return failed(e);
  }
}

/** Deletes messages permanently (e.g. on request of the sender, or spam). */
export async function deleteInboxAction(_prev: FormState, form: FormData): Promise<FormState> {
  const auth = await authorise("enquiries.manage");
  if (!auth.ok) return auth.state;
  try {
    const { kind, ids } = target(form);
    const table = kinds[kind] as typeof t.contactEnquiries;
    const db = getDatabase();
    const rows = await db.delete(table).where(inArray(table.id, ids)).returning({ id: table.id });
    for (const r of rows)
      await logActivity(db, { actorId: auth.session.admin.id, action: "inbox.delete", entityType: kind === "contact" ? "contact_enquiries" : "book_orders", entityId: r.id, summary: `${auth.session.admin.name} deleted a ${label[kind]}` });
    return { status: "success", message: `Deleted ${rows.length}.` };
  } catch (e) {
    return failed(e);
  }
}

/** Sends the notification email of one message again (only when it was not sent). */
export async function retryEmailAction(_prev: FormState, form: FormData): Promise<FormState> {
  const auth = await authorise("enquiries.manage");
  if (!auth.ok) return auth.state;
  try {
    const { kind, ids } = target(form);
    const id = ids[0];
    const db = getDatabase();
    const attempt = `${Date.now().toString(36)}`;
    let result;
    if (kind === "contact") {
      const [row] = await db.select().from(t.contactEnquiries).where(eq(t.contactEnquiries.id, id));
      if (!row) return { status: "error", message: "Not found." };
      if (row.emailStatus === "sent") return { status: "success", message: "This email was already sent." };
      result = await resendMailer({ name: row.name, email: row.email, subject: row.subject, message: row.message, consent: "on" }, `${row.submissionKey ?? row.id}/retry-${attempt}`, { receivedAt: row.createdAt });
      await db.update(t.contactEnquiries).set(deliveryColumns(result)).where(and(eq(t.contactEnquiries.id, id)));
    } else {
      const [row] = await db.select().from(t.bookOrders).where(eq(t.bookOrders.id, id));
      if (!row) return { status: "error", message: "Not found." };
      if (row.emailStatus === "sent") return { status: "success", message: "This email was already sent." };
      const [book] = row.bookId ? await db.select().from(t.books).where(eq(t.books.id, row.bookId)) : [];
      result = await resendOrderMailer(
        { slug: book?.slug ?? row.bookTitle, format: row.format, quantity: row.quantity, name: row.name, email: row.email, phone: row.phone, address: row.address, notes: row.notes },
        `${row.submissionKey ?? row.id}/retry-${attempt}`,
        { slug: book?.slug ?? "", title: row.bookTitle, formats: (book?.formats as never) ?? { hardcopy: { available: true, price: null }, ebook: { available: true, price: null } } },
      );
      await db.update(t.bookOrders).set(deliveryColumns(result)).where(eq(t.bookOrders.id, id));
    }
    await logActivity(db, {
      actorId: auth.session.admin.id,
      action: "inbox.retry_email",
      entityType: kind === "contact" ? "contact_enquiries" : "book_orders",
      entityId: id,
      summary: `${auth.session.admin.name} sent the email of a ${label[kind]} again (${result.ok ? "sent" : "not sent"})`,
    });
    if (result.ok) return { status: "success", message: "Email sent." };
    return { status: "error", message: result.notConfigured ? "Email is not configured on this server, so it cannot be sent. The message stays here in the inbox." : "The email could not be sent. The message stays here; try again later." };
  } catch (e) {
    return failed(e);
  }
}
