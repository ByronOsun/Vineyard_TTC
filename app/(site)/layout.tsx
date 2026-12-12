import { Footer } from "@/components/layout/Footer";
import { Header } from "@/components/layout/Header";
import { Suspense } from "react";
import { PreviewBanner } from "@/components/cms/PreviewBanner";
import { getNavigation, getSiteSettings } from "@/lib/cms/content";

/**
 * Site chrome shared by every content page (header, footer, scroll-to-top). The 404 page renders without it, as on
 * the original. Settings and menus come from the CMS (cached; part of the static shell).
 */
export default async function SiteLayout({ children }: LayoutProps<"/">) {
  const [settings, navigation] = await Promise.all([getSiteSettings(), getNavigation()]);
  return (
    <>
      <Header logo={settings.logo} items={navigation.main} contact={settings.contact} social={settings.social} />
      {/* overflow-x: clip, like Helix's .body-innerwrapper (overflow-x: hidden): reveal animations never widen the page. */}
      <main id="sp-main" className="overflow-x-clip">
        {children}
      </main>
      <Footer settings={settings} items={navigation.footer} />
      <Suspense fallback={null}>
        <PreviewBanner />
      </Suspense>
    </>
  );
}
