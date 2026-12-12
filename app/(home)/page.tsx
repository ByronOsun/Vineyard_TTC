import type { Metadata } from "next";
import { jsonLdHtml } from "@/lib/json-ld";
import { Poster } from "@/components/landing/Poster";
import { getHomeContent, getNavigation, getSeo, getSiteSettings } from "@/lib/cms/content";
import { buildMetadata } from "@/lib/cms/metadata";
import type { SiteSettings } from "@/lib/cms/types";
import { isConfigured } from "@/lib/social";
import { site } from "@/lib/site";

export async function generateMetadata(): Promise<Metadata> {
  const [seo, settings, home] = await Promise.all([getSeo("page", "home"), getSiteSettings(), getHomeContent()]);
  return buildMetadata(seo, settings, "/", home.title);
}

/**
 * schema.org Organization data. Only facts published on the site itself (name, logo, phone, email, configured
 * social profiles); no ratings, credentials or other claims are added.
 */
function organizationJsonLd(settings: SiteSettings) {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: settings.organisation.name,
    url: site.url,
    // Site paths become absolute; uploaded images (Supabase Storage) already have a full URL.
    logo: settings.logo.src.startsWith("/") ? `${site.url}${settings.logo.src}` : settings.logo.src,
    email: settings.contact.email,
    telephone: settings.contact.phoneHref.replace("tel:", ""),
    sameAs: settings.social.filter(isConfigured).map((s) => s.href),
  };
}

/**
 * Home: one full-screen poster that does not scroll. The former home sections are components
 * (components/home/sections/) shown on the pages the poster links to: About and Services. Content from the CMS.
 */
export default async function HomePage() {
  const [home, navigation, settings] = await Promise.all([getHomeContent(), getNavigation(), getSiteSettings()]);
  return (
    <>
      <script
        type="application/ld+json"
        // Escaped (lib/json-ld.ts) so CMS content can never close the script element.
        dangerouslySetInnerHTML={{ __html: jsonLdHtml(organizationJsonLd(settings)) }}
      />
      <Poster home={home} menu={navigation.landing} settings={settings} />
    </>
  );
}
