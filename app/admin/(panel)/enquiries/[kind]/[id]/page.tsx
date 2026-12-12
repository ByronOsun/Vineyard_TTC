import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminPage } from "@/components/admin/AdminPage";
import { EmailStatus } from "@/components/admin/InboxBits";
import { MarkReadOnOpen, MessageActions } from "@/components/admin/MessageActions";
import { Card, formatDateTime, PageHeader } from "@/components/admin/ui";
import { formatLabels, formatPrice } from "@/lib/content/books";
import { getDatabase } from "@/lib/db";
import * as t from "@/lib/db/schema";

export const metadata: Metadata = { title: "Message" };

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A mailto: link answering the sender (opens the administrator's own email program). */
const replyHref = (email: string, subject: string) => `mailto:${encodeURIComponent(email).replace(/%40/g, "@")}?subject=${encodeURIComponent(`Re: ${subject}`)}`;

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <>
      <dt className="font-semibold text-slate-700">{label}</dt>
      <dd className="m-0 break-words">{children}</dd>
    </>
  );
}

/** One contact message or book order. Shown as plain text (never as HTML). */
export default function MessagePage({ params }: PageProps<"/admin/enquiries/[kind]/[id]">) {
  return (
    <AdminPage permission="enquiries.view">
      {async () => {
        const { kind, id } = await params;
        if ((kind !== "contact" && kind !== "orders") || !uuid.test(id)) notFound();
        const db = getDatabase();
        const back = (
          <Link href={`/admin/enquiries?box=${kind}`} className="text-[14px] font-semibold">
            ← Back to the list
          </Link>
        );
        const delivery = (m: { emailStatus: string; emailError: string | null }) => (
          <Row label="Notification email">
            <EmailStatus status={m.emailStatus} />
            {m.emailStatus === "not_configured" ? <span className="ml-2 text-[13px] text-slate-600">Email sending is not set up on this server yet.</span> : null}
            {m.emailStatus === "failed" && m.emailError ? <span className="mt-1 block text-[13px] text-slate-600">Reason given: {m.emailError}</span> : null}
          </Row>
        );
        if (kind === "contact") {
          const [m] = await db.select().from(t.contactEnquiries).where(eq(t.contactEnquiries.id, id));
          if (!m) notFound();
          return (
            <>
              <MarkReadOnOpen kind="contact" id={m.id} unread={m.status === "unread"} />
              <PageHeader title={m.subject} crumbs={["Contact Enquiries", "Message"]} actions={back} />
              <Card className="mb-6">
                <dl className="m-0 mb-4 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-[14px]">
                  <Row label="From">{m.name}</Row>
                  <Row label="Email">
                    <a href={replyHref(m.email, m.subject)}>{m.email}</a>
                  </Row>
                  <Row label="Received">{formatDateTime(m.createdAt)}</Row>
                  <Row label="Privacy">{m.consent ? "Agreed to the privacy note" : "—"}</Row>
                  {delivery(m)}
                </dl>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-[15px] leading-relaxed whitespace-pre-wrap text-slate-900">{m.message}</div>
                <p className="mt-4 mb-0">
                  <a href={replyHref(m.email, m.subject)} className="font-semibold">
                    Reply by email ↗
                  </a>
                </p>
              </Card>
              <MessageActions kind="contact" id={m.id} status={m.status} emailStatus={m.emailStatus} />
            </>
          );
        }
        const [o] = await db.select().from(t.bookOrders).where(eq(t.bookOrders.id, id));
        if (!o) notFound();
        const [book] = o.bookId ? await db.select({ formats: t.books.formats, id: t.books.id }).from(t.books).where(eq(t.books.id, o.bookId)) : [];
        const price = book ? (book.formats as Record<string, { price: number | null }>)[o.format]?.price ?? null : null;
        const subject = `Your order: ${o.bookTitle} (${formatLabels[o.format]})`;
        return (
          <>
            <MarkReadOnOpen kind="orders" id={o.id} unread={o.status === "unread"} />
            <PageHeader title={`Order: ${o.bookTitle}`} description="No payment was taken online. Reply to confirm the price, payment and delivery." crumbs={["Contact Enquiries", "Book order"]} actions={back} />
            <Card className="mb-6">
              <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-[14px]">
                <Row label="Book">{book ? <Link href={`/admin/publications/${book.id}`}>{o.bookTitle}</Link> : `${o.bookTitle} (no longer in the catalogue)`}</Row>
                <Row label="Format">{formatLabels[o.format]}</Row>
                <Row label="Quantity">{o.quantity}</Row>
                <Row label="Current listed price (each)">{book ? formatPrice(price) : "—"}</Row>
                <Row label="Name">{o.name}</Row>
                <Row label="Email">
                  <a href={replyHref(o.email, subject)}>{o.email}</a>
                </Row>
                <Row label="Phone">
                  <a href={`tel:${o.phone.replace(/[^\d+]/g, "")}`}>{o.phone}</a>
                </Row>
                {o.format === "hardcopy" ? <Row label="Delivery address"><span className="whitespace-pre-wrap">{o.address}</span></Row> : null}
                {o.notes ? <Row label="Notes"><span className="whitespace-pre-wrap">{o.notes}</span></Row> : null}
                <Row label="Received">{formatDateTime(o.createdAt)}</Row>
                {delivery(o)}
              </dl>
              <p className="mt-4 mb-0">
                <a href={replyHref(o.email, subject)} className="font-semibold">
                  Reply by email ↗
                </a>
              </p>
            </Card>
            <MessageActions kind="orders" id={o.id} status={o.status} emailStatus={o.emailStatus} />
          </>
        );
      }}
    </AdminPage>
  );
}
