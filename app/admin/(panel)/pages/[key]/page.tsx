import { and, asc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AdminPage } from "@/components/admin/AdminPage";
import { EntityEditor } from "@/components/admin/editor/EntityEditor";
import { PublishManyButton } from "@/components/admin/PublishManyButton";
import { PageHeader } from "@/components/admin/ui";
import { pageHints, richSectionHints, sectionHints } from "@/lib/admin/hints";
import { loadItem, loadMediaOptions } from "@/lib/cms/editor-data";
import { getDatabase } from "@/lib/db";
import * as t from "@/lib/db/schema";

export const metadata: Metadata = { title: "Edit page" };

/** Human names for the sections (by key), in the order they appear on the page. */
const sectionNames: Record<string, string> = {
  intro: "Who we are",
  mission: "Award photo and Mission, Vision & Values",
  "why-choose-us": "Why choose us",
  counters: "Counters (background; the numbers are edited under Team Members)",
  team: "Meet the team (heading; the people are edited under Team Members)",
  clients: "Our clients",
  hero: "Banner",
  "what-we-offer": "What we offer (heading and photo; the services are edited under Services)",
  "key-focus": "Our key focus areas",
  "get-a-copy": "Get a copy (publications)",
  features: "Feature boxes",
  "who-we-are": "Who we are",
  "offer-cards": "What we offer for you (cards)",
  "book-session": "Book a session",
  listing: "Listing wording",
  page: "Page banner and headings",
  form: "Contact form wording",
};

export default function EditPagePage({ params }: PageProps<"/admin/pages/[key]">) {
  return (
    <AdminPage permission="content.edit">
      {async () => {
        const { key } = await params;
        const db = getDatabase();
        const [page] = await db.select().from(t.pages).where(eq(t.pages.key, key));
        if (!page || key === "home") notFound();
        const sections = await db
          .select()
          .from(t.pageSections)
          .where(and(eq(t.pageSections.pageId, page.id)))
          .orderBy(asc(t.pageSections.position));
        const [pageItem, media, ...items] = await Promise.all([loadItem("pages", page.id), loadMediaOptions(), ...sections.map((s) => loadItem("page_sections", s.id))]);
        const pending = sections.filter((s) => s.draftRevisionId || s.status !== "published").map((s) => s.id);
        return (
          <>
            <PageHeader
              title={page.title}
              description={`${page.path} · Edit a section, save the draft, preview the page, then publish. The page layout and section order are fixed by the design.`}
              crumbs={["Pages", page.title]}
              actions={<PublishManyButton type="page_sections" ids={pending} label="Publish all section changes" />}
            />
            <div className="space-y-6">
              <EntityEditor item={pageItem} hints={pageHints} media={media} title="Page title" />
              {sections.map((s, i) => (
                <details key={s.id} className="rounded-xl border border-slate-200 bg-slate-50 p-4" open={sections.length <= 2}>
                  <summary className="cursor-pointer text-[16px] font-bold text-slate-900">
                    {sectionNames[s.key] ?? s.key}
                    {!s.visible ? <span className="ml-2 rounded-full bg-slate-200 px-2 py-0.5 text-[12px] font-semibold text-slate-700">Hidden</span> : null}
                    {s.draftRevisionId ? <span className="ml-2 rounded-full bg-amber-50 px-2 py-0.5 text-[12px] font-semibold text-amber-900">Unpublished changes</span> : null}
                  </summary>
                  <div className="mt-4">
                    <EntityEditor item={items[i]} hints={{ ...sectionHints, ...(richSectionHints[s.type] ?? {}) }} media={media} />
                  </div>
                </details>
              ))}
            </div>
          </>
        );
      }}
    </AdminPage>
  );
}
