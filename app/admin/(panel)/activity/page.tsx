import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AccessDenied, Card, formatDateTime, PageHeader } from "@/components/admin/ui";
import { requireSession } from "@/lib/auth/dal";
import { can } from "@/lib/auth/permissions";
import { countActivity, getRecentActivity } from "@/lib/cms/dashboard";
import { getDatabase } from "@/lib/db";

export const metadata: Metadata = { title: "Activity Logs" };
const PER_PAGE = 25;

export default function ActivityPage({ searchParams }: PageProps<"/admin/activity">) {
  return (
    <Suspense fallback={<p className="text-slate-500">Loading…</p>}>
      <Activity searchParams={searchParams} />
    </Suspense>
  );
}

async function Activity({ searchParams }: { searchParams: PageProps<"/admin/activity">["searchParams"] }) {
  const { admin } = await requireSession();
  if (!can(admin.role, "activity.view")) return <AccessDenied />;
  const db = getDatabase();
  const page = Math.max(1, Number((await searchParams).page) || 1);
  const [rows, total] = await Promise.all([getRecentActivity(db, { limit: PER_PAGE, offset: (page - 1) * PER_PAGE }), countActivity(db)]);
  const pages = Math.max(1, Math.ceil(total / PER_PAGE));
  return (
    <>
      <PageHeader title="Activity Logs" description="Sign-ins, content changes, publishing, uploads and account changes. PINs, passwords and keys are never recorded." crumbs={["Activity Logs"]} />
      <Card>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-[14px]">
            <thead>
              <tr className="border-b border-slate-200 text-[12px] tracking-wide text-slate-500 uppercase">
                <th className="py-2 pr-4 font-semibold">When</th>
                <th className="py-2 pr-4 font-semibold">Who</th>
                <th className="py-2 pr-4 font-semibold">Action</th>
                <th className="py-2 font-semibold">Details</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b border-slate-100 align-top">
                  <td className="py-2 pr-4 whitespace-nowrap text-slate-600">{formatDateTime(r.createdAt)}</td>
                  <td className="py-2 pr-4 whitespace-nowrap">{r.actor ?? "System"}</td>
                  <td className="py-2 pr-4 font-mono text-[13px] whitespace-nowrap text-slate-700">{r.action}</td>
                  <td className="py-2 text-slate-800">{r.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <nav aria-label="Pagination" className="mt-4 flex items-center justify-between text-[14px]">
          <span className="text-slate-600">
            Page {page} of {pages} · {total} entries
          </span>
          <span className="flex gap-3">
            {page > 1 ? <Link href={`/admin/activity?page=${page - 1}`}>← Newer</Link> : null}
            {page < pages ? <Link href={`/admin/activity?page=${page + 1}`}>Older →</Link> : null}
          </span>
        </nav>
      </Card>
    </>
  );
}
