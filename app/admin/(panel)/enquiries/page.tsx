import type { Metadata } from "next";
import Link from "next/link";
import { AdminPage } from "@/components/admin/AdminPage";
import { InboxList } from "@/components/admin/InboxList";
import { Card, formatDateTime, PageHeader } from "@/components/admin/ui";
import { formatLabels } from "@/lib/content/books";
import { getDatabase } from "@/lib/db";
import { inboxCounts, listInbox, PAGE_SIZE, type InboxKind, type InboxView } from "@/lib/inbox/queries";

export const metadata: Metadata = { title: "Contact Enquiries" };

const views: [InboxView, string][] = [
  ["inbox", "Inbox"],
  ["unread", "Unread"],
  ["email-problems", "Email not sent"],
  ["archived", "Archived"],
];

/** Messages from the contact form and book orders from the checkout, saved before their emails are sent. */
export default function EnquiriesPage({ searchParams }: PageProps<"/admin/enquiries">) {
  return (
    <AdminPage permission="enquiries.view">
      {async () => {
        const sp = await searchParams;
        const kind: InboxKind = sp.box === "orders" ? "orders" : "contact";
        const view: InboxView = views.some(([v]) => v === sp.view) ? (sp.view as InboxView) : "inbox";
        const page = Math.max(1, Math.min(1000, Number.parseInt(String(sp.page ?? "1"), 10) || 1));
        const db = getDatabase();
        const [found, counts] = await Promise.all([listInbox(db, kind, view, page), inboxCounts(db)]);
        const rows = found.slice(0, PAGE_SIZE);
        const href = (o: { box?: InboxKind; view?: InboxView; page?: number }) => {
          const q = new URLSearchParams({ box: o.box ?? kind, ...((o.view ?? view) !== "inbox" ? { view: o.view ?? view } : {}), ...(o.page && o.page > 1 ? { page: String(o.page) } : {}) });
          return `/admin/enquiries?${q}`;
        };
        const tab = (active: boolean) => `rounded-lg px-3 py-1.5 text-[14px] font-semibold ${active ? "bg-[#0e1733] text-white hover:text-white" : "text-slate-700 hover:bg-slate-100"}`;
        const badge = (n: number) => (n ? <span className="ml-1.5 rounded-full bg-[#1ba9ca] px-1.5 py-0.5 text-[11px] text-white">{n}</span> : null);
        return (
          <>
            <PageHeader
              title="Contact Enquiries"
              description="Messages from the contact form and book orders from the checkout. Each is saved here first, then emailed; the email's delivery is shown on each message."
              crumbs={["Contact Enquiries"]}
            />
            <nav aria-label="Inbox" className="mb-4 flex flex-wrap gap-2">
              <Link href={href({ box: "contact", view: "inbox", page: 1 })} className={tab(kind === "contact")} aria-current={kind === "contact" ? "page" : undefined}>
                Contact messages{badge(counts.contactUnread)}
              </Link>
              <Link href={href({ box: "orders", view: "inbox", page: 1 })} className={tab(kind === "orders")} aria-current={kind === "orders" ? "page" : undefined}>
                Book orders{badge(counts.ordersUnread)}
              </Link>
            </nav>
            <Card>
              <nav aria-label="Filter" className="mb-4 flex flex-wrap gap-1 border-b border-slate-200 pb-3">
                {views.map(([v, text]) => (
                  <Link key={v} href={href({ view: v, page: 1 })} className={tab(view === v)} aria-current={view === v ? "page" : undefined}>
                    {text}
                    {v === "email-problems" ? badge(kind === "contact" ? counts.contactProblems : counts.ordersProblems) : null}
                  </Link>
                ))}
              </nav>
              <InboxList
                kind={kind}
                archived={view === "archived"}
                rows={rows.map((r) => ({
                  id: r.id,
                  name: r.name,
                  email: r.email,
                  title: r.title,
                  detail: "format" in r ? `${formatLabels[r.format as keyof typeof formatLabels]} × ${String((r as { quantity?: number }).quantity)}` : undefined,
                  status: r.status,
                  emailStatus: r.emailStatus,
                  createdAt: formatDateTime(r.createdAt),
                }))}
              />
              <div className="mt-4 flex justify-between text-[14px] font-semibold">
                {page > 1 ? <Link href={href({ page: page - 1 })}>← Newer</Link> : <span />}
                {found.length > PAGE_SIZE ? <Link href={href({ page: page + 1 })}>Older →</Link> : null}
              </div>
            </Card>
          </>
        );
      }}
    </AdminPage>
  );
}
