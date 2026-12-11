import type { Metadata } from "next";
import { Suspense } from "react";
import { AccessDenied, Card, formatDateTime, PageHeader } from "@/components/admin/ui";
import { requireSession } from "@/lib/auth/dal";
import { can } from "@/lib/auth/permissions";
import { getDashboardStats, getRecentActivity } from "@/lib/cms/dashboard";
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
  const [stats, activity, sp] = await Promise.all([getDashboardStats(db), getRecentActivity(db, { limit: 8 }), searchParams]);
  const tiles = [
    ["Published pages", stats.publishedPages],
    ["Draft pages", stats.draftPages],
    ["Published articles", stats.publishedArticles],
    ["Draft articles", stats.draftArticles],
    ["Services", stats.servicesCount],
    ["Team members", stats.teamCount],
    ["Media files", stats.mediaCount],
    ["Unread enquiries", stats.unreadEnquiries],
  ] as const;
  return (
    <>
      <PageHeader title={`Welcome, ${admin.name.split(" ")[0]}`} description="An overview of the website content, counted from the database." crumbs={["Dashboard"]} />
      {sp.password === "changed" ? (
        <p role="status" className="mb-6 rounded-lg bg-emerald-50 px-3 py-2 text-[14px] text-emerald-800">
          Your password has been changed. Other sessions were signed out.
        </p>
      ) : null}
      <ul className="m-0 mb-8 grid list-none grid-cols-2 gap-4 p-0 md:grid-cols-4">
        {tiles.map(([label, value]) => (
          <li key={label} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <span className="block text-[28px] leading-none font-bold text-slate-900 tabular-nums">{value}</span>
            <span className="mt-2 block text-[13px] text-slate-600">{label}</span>
          </li>
        ))}
      </ul>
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
