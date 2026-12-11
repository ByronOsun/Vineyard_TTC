import type { Metadata } from "next";
import { connection } from "next/server";
import { randomUUID } from "node:crypto";
import { Suspense } from "react";
import { ContactForm } from "@/components/forms/ContactForm";
import { PageTitle } from "@/components/layout/PageTitle";
import { getContactContent, getSeo, getSiteSettings } from "@/lib/cms/content";
import { buildMetadata } from "@/lib/cms/metadata";
import type { ContactContent } from "@/lib/cms/types";
import { issueFormToken } from "@/lib/contact/spam";

export async function generateMetadata(): Promise<Metadata> {
  const [seo, settings] = await Promise.all([getSeo("page", "contact"), getSiteSettings()]);
  return buildMetadata(seo, settings, "/contact", "Contact");
}

/** Per-request token and idempotency key (spam protection), streamed into the otherwise static page. */
async function ContactFormWithToken({ text }: { text: ContactContent }) {
  await connection();
  let token = "";
  try {
    token = issueFormToken();
  } catch (error) {
    // Missing CONTACT_FORM_SECRET in production (docs/contact-form.md): the form still renders, without a
    // token, so every submission fails safely with the failure message instead of the page breaking.
    console.error(`[contact] ${error instanceof Error ? error.message : String(error)}`);
  }
  return <ContactForm token={token} initialKey={randomUUID()} text={text} />;
}

/**
 * Contact page. Reconstructs the working original (/index.php/contact?view=contact&id=1:contact&catid=4):
 * banner "Contact Us" + breadcrumb, then "Contact", "Contact Form", and the form.
 */
export default async function ContactPage() {
  const text = await getContactContent();
  const contactPage = text.page;
  return (
    <>
      <PageTitle title={contactPage.bannerTitle} crumbs={contactPage.breadcrumb} />
      <section className="py-[100px]">
        <div className="container-bs">
          {/* com_contact: the heading sits in a Bootstrap .row next to the (empty) contact-address column (mb-4). */}
          <div className="-mx-[15px] flex flex-wrap">
            <h2 className="w-full shrink-0 px-[15px]">{contactPage.heading}</h2>
            <div className="flex-[1_0_0%] px-[15px]">
              <div className="mb-6" />
            </div>
          </div>
          <h2 id="contact-form">{contactPage.formHeading}</h2>
          <Suspense fallback={<ContactForm token="" initialKey="" text={text} />}>
            <ContactFormWithToken text={text} />
          </Suspense>
        </div>
      </section>
    </>
  );
}
