import { and, count, desc, eq, ne } from "drizzle-orm";
import type { Database } from "@/lib/db/client";
import { activityLogs, adminUsers, articles, contactEnquiries, mediaAssets, pages, services, teamMembers } from "@/lib/db/schema";

/** Dashboard figures, counted from the database (nothing estimated or invented). */
export async function getDashboardStats(db: Database) {
  const n = async (q: Promise<{ n: number }[]>) => (await q)[0].n;
  const [publishedPages, draftPages, publishedArticles, draftArticles, servicesCount, teamCount, mediaCount, unreadEnquiries] = await Promise.all([
    n(db.select({ n: count() }).from(pages).where(eq(pages.status, "published"))),
    n(db.select({ n: count() }).from(pages).where(eq(pages.status, "draft"))),
    n(db.select({ n: count() }).from(articles).where(eq(articles.status, "published"))),
    n(db.select({ n: count() }).from(articles).where(eq(articles.status, "draft"))),
    n(db.select({ n: count() }).from(services).where(ne(services.status, "archived"))),
    n(db.select({ n: count() }).from(teamMembers).where(ne(teamMembers.status, "archived"))),
    n(db.select({ n: count() }).from(mediaAssets)),
    n(db.select({ n: count() }).from(contactEnquiries).where(eq(contactEnquiries.status, "unread"))),
  ]);
  return { publishedPages, draftPages, publishedArticles, draftArticles, servicesCount, teamCount, mediaCount, unreadEnquiries };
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
