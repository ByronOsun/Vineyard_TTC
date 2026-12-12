import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import type { NavItem, SiteImage, SiteSettings } from "@/lib/cms/types";
import { MainNav, MainNavView } from "./MainNav";
import { OffCanvas, OffCanvasView } from "./OffCanvas";
import { StickyHeader } from "./StickyHeader";

/**
 * Site header (Helix Ultimate #sp-header) on a band in the logo's blue: a logo column (the logo on a white card,
 * sized to fit the header) and a right column that vertically centres the main menu and the off-canvas toggler.
 * Header height 86px / 50px (576–991px) / 40px.
 */
export function Header({
  logo,
  items,
  contact,
  social,
}: {
  logo: SiteImage;
  items: NavItem[];
  contact: SiteSettings["contact"];
  social: SiteSettings["social"];
}) {
  return (
    <StickyHeader>
      <div className="container-bs">
        <div className="-mx-[15px] flex">
          <div className="flex-none px-[15px]">
            <div className="inline-flex h-[40px] items-center sm:h-[50px] lg:h-[86px]">
              {/* White card: the logo's own blue ring would disappear on the blue header. */}
              <Link href="/" className="m-0 block rounded-[8px] bg-white/95 px-[6px] py-[4px] text-[24px] leading-[24px] lg:rounded-[12px] lg:px-[10px]">
                <Image
                  src={logo.src}
                  width={logo.width}
                  height={logo.height}
                  alt={logo.alt}
                  priority
                  sizes="210px"
                  className="block h-[30px] w-auto max-w-none align-middle sm:h-[40px] lg:h-[70px]"
                />
              </Link>
            </div>
          </div>
          <div className="flex flex-auto items-center justify-end px-[15px]">
            {/* The current page is URL data: read inside Suspense, with the same menu (nothing marked current) as the
                fallback, so routes rendered after the build keep a shared shell (Cache Components). */}
            <Suspense fallback={<MainNavView items={items} pathname="" />}>
              <MainNav items={items} />
            </Suspense>
            <Suspense fallback={<OffCanvasView items={items} contact={contact} social={social} pathname="" />}>
              <OffCanvas items={items} contact={contact} social={social} />
            </Suspense>
          </div>
        </div>
      </div>
    </StickyHeader>
  );
}
