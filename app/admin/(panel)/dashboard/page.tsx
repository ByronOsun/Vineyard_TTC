import type { Metadata } from "next";
import { Suspense } from "react";
import { AccessDenied, Card, formatDateTime, PageHeader } from "@/components/admin/ui";
import { requireSession } from "@/lib/auth/dal";
import { can } from "@/lib/auth/permissions";
import Link from "next/link";
import { EmailStatus } from "@/components/admin/InboxBits";
import { getDashboardStats, getLatestMessages, getRecentActivity } from "@/lib/cms/dashboard";
import { getDatabase } from "@/lib/db";

export const metadata: Metadata = { title: "Dashboard" };

export default function DashboardPage({ searchParams }: PageProps<"/admin/dashboard">) {
  return (
    <Suspense fallback={<p className="text-slate-500">Loading…</p>}>
      <Dashboard searchParams={searchParams} />
    </Suspense>
  );
}

async function Dashboard({ searchParams }: { searchParams: PageProps<"/admin/dashboard">["searchParams"] }) {
  const { admin } = await requireSession();
  if (!can(admin.role, "dashboard.view")) return <AccessDenied />;
  const db = getDatabase();
  const [stats, activity, messages, sp] = await Promise.all([getDashboardStats(db), getRecentActivity(db, { limit: 8 }), getLatestMessages(db), searchParams]);
  // Each figure links to where it is managed; figures that need attention are highlighted when not zero.
  const tiles: [string, number, string, boolean?][] = [
    ["Unread messages", stats.unreadEnquiries, "/admin/enquiries?box=contact&view=unread", true],
    ["Unread book orders", stats.unreadOrders, "/admin/enquiries?box=orders&view=unread", true],
    ["Emails not sent", stats.emailProblems, "/admin/enquiries?view=email-problems", true],
    ["Unpublished changes", stats.unpublished, "/admin/unpublished", true],
    ["Published pages", stats.publishedPages, "/admin/pages"],
    ["Live articles", stats.liveArticles, "/admin/insights"],
    ["Scheduled articles", stats.scheduledArticles, "/admin/insights"],
    ["Books on sale", stats.booksCount, "/admin/publications"],
    ["Services", stats.servicesCount, "/admin/services"],
    ["Team members shown", stats.teamCount, "/admin/team"],
    ["Images", stats.mediaCount, "/admin/media"],
  ];
  return (
    <>
      <PageHeader title={`Welcome, ${admin.name.split(" ")[0]}`} description="An overview of the website content, counted from the database." crumbs={["Dashboard"]} />
      {sp.password === "changed" ? (
        <p role="status" className="mb-6 rounded-lg bg-emerald-50 px-3 py-2 text-[14px] text-emerald-800">
          Your password has been changed. Other sessions were signed out.
        </p>
      ) : null}
      <ul className="m-0 mb-8 grid list-none grid-cols-2 gap-4 p-0 md:grid-cols-4">
        {tiles.map(([label, value, href, attention]) => (
          <li key={label}>
            <Link
              href={href}
              className={`block h-full rounded-xl border p-4 shadow-sm hover:border-[#1ba9ca] hover:no-underline ${attention && value ? "border-amber-300 bg-amber-50" : "border-slate-200 bg-white"}`}
            >
              <span className="block text-[28px] leading-none font-bold text-slate-900 tabular-nums">{value}</span>
              <span className="mt-2 block text-[13px] text-slate-600">{label}</span>
            </Link>
          </li>
        ))}
      </ul>
      <Card title="Latest messages and orders" className="mb-8">
        {messages.length ? (
          <ul className="m-0 list-none divide-y divide-slate-100 p-0">
            {messages.map((m) => (
              <li key={m.id} className="py-2.5 text-[14px]">
                <Link href={`/admin/enquiries/${m.kind}/${m.id}`} className="flex flex-wrap items-center justify-between gap-2 text-slate-800 hover:no-underline">
                  <span className={m.status === "unread" ? "font-bold" : ""}>
                    {m.name} — {m.title}
                  </span>
                  <span className="flex items-center gap-2 text-slate-500">
                    {m.emailStatus !== "sent" ? <EmailStatus status={m.emailStatus} /> : null}
                    {formatDateTime(m.createdAt)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="m-0 text-slate-600">No messages yet.</p>
        )}
      </Card>
      <Card title="Recent activity">
        {activity.length ? (
          <ul className="m-0 list-none divide-y divide-slate-100 p-0">
            {activity.map((a) => (
              <li key={a.id} className="flex flex-wrap justify-between gap-2 py-2.5 text-[14px]">
                <span className="text-slate-800">{a.summary}</span>
                <span className="text-slate-500">
                  {a.actor ?? "System"} · {formatDateTime(a.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="m-0 text-slate-600">No activity yet.</p>
        )}
      </Card>
    </>
  );
}
