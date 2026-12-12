import { and, count, desc, eq, gt, isNull, lte, ne, or } from "drizzle-orm";
import type { Database } from "@/lib/db/client";
import { activityLogs, adminUsers, articles, bookOrders, books, contactEnquiries, mediaAssets, pages, services, teamMembers } from "@/lib/db/schema";
import { inboxCounts } from "@/lib/inbox/queries";
import { listUnpublished } from "./publishing";

/**
 * Dashboard figures, counted from the database (nothing estimated or invented). "Live" means published and, for
 * articles, past their scheduled time.
 */
export async function getDashboardStats(db: Database, now = new Date()) {
  const n = async (q: Promise<{ n: number }[]>) => (await q)[0].n;
  const live = and(eq(articles.status, "published"), or(isNull(articles.publishAt), lte(articles.publishAt, now)));
  const [publishedPages, liveArticles, scheduledArticles, servicesCount, teamCount, booksCount, mediaCount, unpublished, inbox] = await Promise.all([
    n(db.select({ n: count() }).from(pages).where(eq(pages.status, "published"))),
    n(db.select({ n: count() }).from(articles).where(live)),
    n(db.select({ n: count() }).from(articles).where(and(eq(articles.status, "published"), gt(articles.publishAt, now)))),
    n(db.select({ n: count() }).from(services).where(eq(services.status, "published"))),
    n(db.select({ n: count() }).from(teamMembers).where(and(eq(teamMembers.status, "published"), eq(teamMembers.visible, true)))),
    n(db.select({ n: count() }).from(books).where(eq(books.status, "published"))),
    n(db.select({ n: count() }).from(mediaAssets)),
    listUnpublished(db).then((l) => l.length),
    inboxCounts(db),
  ]);
  return {
    publishedPages,
    liveArticles,
    scheduledArticles,
    servicesCount,
    teamCount,
    booksCount,
    mediaCount,
    unpublished,
    unreadEnquiries: inbox.contactUnread,
    unreadOrders: inbox.ordersUnread,
    emailProblems: inbox.contactProblems + inbox.ordersProblems,
  };
}

/** The newest messages and orders (not archived), for the dashboard. */
export async function getLatestMessages(db: Database, limit = 5) {
  const [contact, orders] = await Promise.all([
    db
      .select({ id: contactEnquiries.id, name: contactEnquiries.name, title: contactEnquiries.subject, status: contactEnquiries.status, emailStatus: contactEnquiries.emailStatus, createdAt: contactEnquiries.createdAt })
      .from(contactEnquiries)
      .where(ne(contactEnquiries.status, "archived"))
      .orderBy(desc(contactEnquiries.createdAt))
      .limit(limit),
    db
      .select({ id: bookOrders.id, name: bookOrders.name, title: bookOrders.bookTitle, status: bookOrders.status, emailStatus: bookOrders.emailStatus, createdAt: bookOrders.createdAt })
      .from(bookOrders)
      .where(ne(bookOrders.status, "archived"))
      .orderBy(desc(bookOrders.createdAt))
      .limit(limit),
  ]);
  return [...contact.map((m) => ({ ...m, kind: "contact" as const })), ...orders.map((m) => ({ ...m, kind: "orders" as const, title: `Order: ${m.title}` }))]
    .sort((x, y) => y.createdAt.getTime() - x.createdAt.getTime())
    .slice(0, limit);
}

export async function getRecentActivity(db: Database, options: { limit?: number; offset?: number; excludeAuth?: boolean } = {}) {
  return db
    .select({
      id: activityLogs.id,
      action: activityLogs.action,
      summary: activityLogs.summary,
      entityType: activityLogs.entityType,
      createdAt: activityLogs.createdAt,
      actor: adminUsers.name,
    })
    .from(activityLogs)
    .leftJoin(adminUsers, eq(activityLogs.actorId, adminUsers.id))
    .where(options.excludeAuth ? and(ne(activityLogs.action, "auth.login"), ne(activityLogs.action, "auth.logout")) : undefined)
    .orderBy(desc(activityLogs.createdAt), desc(activityLogs.id))
    .limit(options.limit ?? 10)
    .offset(options.offset ?? 0);
}

export async function countActivity(db: Database) {
  return (await db.select({ n: count() }).from(activityLogs))[0].n;
}
