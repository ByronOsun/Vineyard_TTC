import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AccessDenied, Card, formatDateTime, PageHeader } from "@/components/admin/ui";
import { requireSession } from "@/lib/auth/dal";
import { can } from "@/lib/auth/permissions";
import { listUnpublished } from "@/lib/cms/publishing";
import { getDatabase } from "@/lib/db";

export const metadata: Metadata = { title: "Unpublished changes" };

export default function UnpublishedPage() {
  return (
    <Suspense fallback={<p className="text-slate-500">Loading…</p>}>
      <Unpublished />
    </Suspense>
  );
}

async function Unpublished() {
  const { admin } = await requireSession();
  if (!can(admin.role, "content.edit")) return <AccessDenied />;
  const items = await listUnpublished(getDatabase());
  return (
    <>
      <PageHeader
        title="Unpublished changes"
        description="Saved drafts of live content, and content that is not on the website yet. Preview them on the real pages, then publish."
        crumbs={["Unpublished changes"]}
      />
      <Card>
        {items.length ? (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-[14px]">
              <thead>
                <tr className="border-b border-slate-200 text-[12px] tracking-wide text-slate-500 uppercase">
                  <th className="py-2 pr-4 font-semibold">Content</th>
                  <th className="py-2 pr-4 font-semibold">Type</th>
                  <th className="py-2 pr-4 font-semibold">State</th>
                  <th className="py-2 pr-4 font-semibold">Last change</th>
                  <th className="py-2 font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody>
                {items.map((i) => (
                  <tr key={`${i.type}:${i.id}`} className="border-b border-slate-100 align-top">
                    <td className="py-2 pr-4 font-medium text-slate-900">{i.name}</td>
                    <td className="py-2 pr-4 text-slate-600">{i.label}</td>
                    <td className="py-2 pr-4">{i.status === "published" ? "Live, with unpublished changes" : "Not published yet"}</td>
                    <td className="py-2 pr-4 whitespace-nowrap text-slate-600">{formatDateTime(i.updatedAt)}</td>
                    <td className="py-2 whitespace-nowrap">
                      <a href={`/api/preview?path=${encodeURIComponent(i.previewPath)}`} target="_blank" rel="noopener" className="mr-3 font-semibold">
                        Preview ↗
                      </a>
                      <Link href={`/admin/history/${i.type}/${encodeURIComponent(i.id)}`} className="font-semibold">
                        Review &amp; publish
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="m-0 text-slate-600">Everything is published. There are no unpublished changes.</p>
        )}
      </Card>
    </>
  );
}
