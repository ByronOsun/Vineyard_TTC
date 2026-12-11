import { cacheLife } from "next/cache";
import Image from "next/image";
import Link from "next/link";
import type { NavItem, SiteSettings } from "@/lib/cms/types";
import { ScrollToTop } from "./ScrollToTop";

/** The copyright year is computed on the server and cached for a day, so it rolls over without a redeploy. */
async function currentYear() {
  "use cache";
  cacheLife("days");
  return new Date().getFullYear();
}

/**
 * Footer: #sp-bottom (#171717, padding 60/30, 14px/1.6) with "Information" (logo) and "Quick Links",
 * then #sp-footer with the copyright line above a 1px rgba(255,255,255,.1) rule.
 * Column gutters are 30px (Helix Ultimate). The Information column is col-lg-3; both stack below 992px.
 * Column titles are h2 (h3 on the original), styled explicitly, so the page outline does not skip a level.
 */
export async function Footer({ settings, items }: { settings: SiteSettings; items: NavItem[] }) {
  const year = await currentYear();
  const { logo, footer } = settings;
  const title = "m-0 mb-[30px] text-[18px] leading-[1.2] font-bold text-white";
  return (
    <footer className="bg-footer text-[14px] text-white">
      <section id="sp-bottom" className="pt-[60px] pb-[30px] leading-[1.6]">
        <div className="container-bs">
          <div className="-mx-[15px] flex flex-wrap">
            <div className="w-full px-[15px] lg:w-1/4">
              <div className="mb-[30px]">
                <h2 className={title}>{footer.informationHeading}</h2>
                <p>
                  <Image src={logo.src} width={logo.width} height={logo.height} alt="" loading="eager" sizes="(min-width: 992px) 300px, 100vw" className="h-auto w-auto max-w-full" />
                </p>
              </div>
            </div>
            <div className="w-full px-[15px] lg:w-3/4">
              <div className="mb-[30px]">
                <h2 className={title}>{footer.quickLinksHeading}</h2>
                <ul className="m-0 list-none p-0">
                  {items.map((item) => (
                    <li key={item.label} className="mb-[15px] last:mb-0">
                      <Link href={item.href} className="block text-footer-link hover:text-white focus:text-white">
                        {item.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </div>
      </section>
      <div id="sp-footer">
        <div className="container-bs">
          <div className="border-t border-white/10 py-[30px]">
            <span>{footer.copyright.replace("{year}", String(year)).replace("{siteName}", settings.organisation.name)}</span>
          </div>
        </div>
      </div>
      {/* Inside the footer landmark (axe "region"); it is position: fixed, so its place in the DOM does not move it. */}
      <ScrollToTop />
    </footer>
  );
}
