import "server-only";
import { and, count, desc, eq, inArray, ne } from "drizzle-orm";
import type { Database } from "@/lib/db/client";
import * as t from "@/lib/db/schema";

export type InboxKind = "contact" | "orders";
export type InboxView = "inbox" | "unread" | "archived" | "email-problems";
export const PAGE_SIZE = 50;

const tableOf = (kind: InboxKind) => (kind === "contact" ? t.contactEnquiries : t.bookOrders) as typeof t.contactEnquiries;

function where(kind: InboxKind, view: InboxView) {
  const table = tableOf(kind);
  if (view === "unread") return eq(table.status, "unread");
  if (view === "archived") return eq(table.status, "archived");
  if (view === "email-problems") return and(ne(table.status, "archived"), inArray(table.emailStatus, ["failed", "not_configured", "pending"]));
  return ne(table.status, "archived");
}

/** One page of messages, newest first. */
export async function listInbox(db: Database, kind: InboxKind, view: InboxView, page: number) {
  const offset = (page - 1) * PAGE_SIZE;
  if (kind === "contact") {
    const t1 = t.contactEnquiries;
    return db
      .select({ id: t1.id, name: t1.name, email: t1.email, title: t1.subject, status: t1.status, emailStatus: t1.emailStatus, createdAt: t1.createdAt })
      .from(t1)
      .where(where(kind, view))
      .orderBy(desc(t1.createdAt), desc(t1.id))
      .limit(PAGE_SIZE + 1)
      .offset(offset);
  }
  const t2 = t.bookOrders;
  return db
    .select({ id: t2.id, name: t2.name, email: t2.email, title: t2.bookTitle, format: t2.format, quantity: t2.quantity, status: t2.status, emailStatus: t2.emailStatus, createdAt: t2.createdAt })
    .from(t2)
    .where(where(kind, view))
    .orderBy(desc(t2.createdAt), desc(t2.id))
    .limit(PAGE_SIZE + 1)
    .offset(offset);
}

/** Counts for the tabs and the dashboard. */
export async function inboxCounts(db: Database) {
  const n = async (kind: InboxKind, view: InboxView) => (await db.select({ n: count() }).from(tableOf(kind)).where(where(kind, view)))[0].n;
  const [contactUnread, ordersUnread, contactProblems, ordersProblems, contactArchived, ordersArchived] = await Promise.all([
    n("contact", "unread"),
    n("orders", "unread"),
    n("contact", "email-problems"),
    n("orders", "email-problems"),
    n("contact", "archived"),
    n("orders", "archived"),
  ]);
  return { contactUnread, ordersUnread, contactProblems, ordersProblems, contactArchived, ordersArchived };
}
