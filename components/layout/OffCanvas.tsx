"use client";

import { faEnvelope } from "@fortawesome/free-regular-svg-icons";
import { faFacebook, faInstagram, faLinkedin, faXTwitter, faYoutube } from "@fortawesome/free-brands-svg-icons";
import { faMobileScreenButton } from "@fortawesome/free-solid-svg-icons";
import Form from "next/form";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { searchText } from "@/lib/content/search";
import type { NavItem, SiteSettings } from "@/lib/cms/types";
import { isConfigured, type SocialNetwork } from "@/lib/social";
import { Icon } from "@/components/ui/Icon";
import { BurgerIcon } from "./BurgerIcon";
import { isActive } from "./MainNav";

const socialIcons: Record<SocialNetwork, typeof faFacebook> = {
  facebook: faFacebook,
  x: faXTwitter,
  youtube: faYoutube,
  linkedin: faLinkedin,
  instagram: faInstagram,
};

/**
 * Helix Ultimate off-canvas menu (opens from the right): search box, main menu, phone, email, social icons.
 * Note: the original also showed a "Sign In" icon linking to Joomla's login; there is no CMS login any more,
 * so it is not reproduced (docs/migration-report.md).
 */
type OffCanvasProps = { items: NavItem[]; contact: SiteSettings["contact"]; social: SiteSettings["social"] };

export function OffCanvas(props: OffCanvasProps) {
  return <OffCanvasView {...props} pathname={usePathname()} />;
}

/** The panel for a known page (`pathname`; empty: no item marked current); the header's Suspense fallback. */
export function OffCanvasView({ items, contact, social, pathname }: OffCanvasProps & { pathname: string }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const toggler = useRef<HTMLButtonElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  const close = useCallback(() => {
    setOpen(false);
    toggler.current?.focus({ preventScroll: true });
  }, []);

  // Escape closes; Tab stays inside the panel (it is a modal dialog); body scroll is locked while open.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return close();
      if (e.key !== "Tab" || !panel.current) return;
      const focusable = [...panel.current.querySelectorAll<HTMLElement>("a[href], button, input, [tabindex]:not([tabindex='-1'])")].filter(
        (el) => !el.hasAttribute("disabled") && el.getClientRects().length > 0,
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const inside = panel.current.contains(document.activeElement);
      if (e.shiftKey && (document.activeElement === first || !inside)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (document.activeElement === last || !inside)) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeBtn.current?.focus({ preventScroll: true });
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [open, close]);

  return (
    <>
      {/* Phones and tablets only: on desktop (≥992px) the menu bar with its dropdowns replaces this toggler. */}
      <button
        ref={toggler}
        type="button"
        className="ml-5 inline-flex h-[50px] items-center border-0 bg-transparent p-0 text-[20px] lg:hidden"
        aria-label="Menu"
        title="Menu"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen(true)}
      >
        <BurgerIcon />
      </button>

      {/* Overlay: rgba(0,0,0,.7) + 10px backdrop blur, 0.4s */}
      <div
        aria-hidden="true"
        onClick={close}
        className={`fixed inset-0 z-[9999] bg-black/70 backdrop-blur-[10px] transition-all duration-[400ms] ${
          open ? "visible opacity-100" : "invisible opacity-0"
        }`}
      />

      <div
        ref={panel}
        id={panelId}
        role="dialog"
        aria-modal="true"
        aria-label="Menu"
        inert={!open}
        className={`fixed top-0 z-[10000] h-full w-[300px] bg-white text-ink transition-all duration-[400ms] ${
          open ? "right-0" : "-right-[300px]"
        }`}
      >
        <div className="flex items-center justify-between p-4 pt-6">
          <button
            ref={closeBtn}
            type="button"
            onClick={close}
            aria-label="Close Off-canvas"
            className="absolute top-[25px] right-[15px] z-[1] border-0 bg-transparent p-0"
          >
            <BurgerIcon active={open} delay />
          </button>
        </div>

        <div className="max-h-[calc(100vh-60px)] overflow-x-hidden overflow-y-auto scroll-smooth p-[25px]">
          {/* Search (original: Joomla Smart Search module). Submits to the reconstructed site search.
              mb-[20px]: on the original the search module is followed by the (omitted) Sign In module, so Helix's
              ".sp-module:not(:last-child) { margin-bottom: 20px }" applies to it; the spacing is kept. */}
          <div className="mb-4 flex">
            <Form action="/search" role="search" onSubmit={() => setOpen(false)} className="mb-[20px] w-[210px]">
              <label htmlFor={`${panelId}-q`} className="visually-hidden">
                {searchText.label}
              </label>
              <input
                id={`${panelId}-q`}
                type="search"
                name="q"
                placeholder={searchText.placeholder}
                autoComplete="off"
                className="block w-full rounded-[0.375rem] border border-[#ced4da] bg-white px-3 py-1.5 text-base leading-normal text-[#212529] outline-none placeholder:text-[#6c757d] focus:border-[#86b7fe] focus:shadow-[0_0_0_0.25rem_rgba(13,110,253,0.25)]"
              />
            </Form>
          </div>

          <ul className="m-0 mb-[15px] flex list-none flex-col p-0">
            {items.map((item) => {
              const active = isActive(pathname, item.href);
              return (
                <li key={item.href} className="relative block overflow-hidden">
                  <Link
                    href={item.href}
                    onNavigate={() => setOpen(false)}
                    aria-current={active ? "page" : undefined}
                    className={`block py-[10px] text-[18px] leading-[18px] transition-opacity duration-300 hover:opacity-100 ${
                      active ? "text-primary" : "text-ink opacity-70 hover:text-ink"
                    }`}
                  >
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>

          <div className="mb-6">
            <ul className="m-0 mt-5 list-none p-0 text-[14px]">
              <li className="mb-[10px] text-[90%] whitespace-nowrap">
                <Icon icon={faMobileScreenButton} className="text-ink" />{" "}
                <a href={contact.phoneHref} className="text-ink opacity-70 hover:text-ink hover:opacity-100">
                  {contact.phoneDisplay}
                </a>
              </li>
              <li className="text-[90%] whitespace-nowrap">
                <Icon icon={faEnvelope} className="text-ink" />{" "}
                <a href={contact.emailHref} className="text-ink opacity-70 hover:text-ink hover:opacity-100">
                  {contact.email}
                </a>
              </li>
            </ul>
          </div>

          <ul className="m-0 inline-block list-none p-0 text-[14px]">
            {social.map((s) => (
              <li key={s.network} className="mr-5 inline-block leading-[1.5] last:mr-0">
                {isConfigured(s) ? (
                  <a href={s.href} target="_blank" rel="noopener noreferrer" aria-label={s.label} className="text-ink opacity-70 hover:opacity-100">
                    <Icon icon={socialIcons[s.network]} />
                  </a>
                ) : (
                  // Destination not configured yet (the original linked to "#"): same icon, no navigation.
                  // A span with role="img" (not an <a> without href, on which aria-label is not allowed).
                  <span role="img" aria-label={`${s.label} (link not yet available)`} className="text-ink opacity-70">
                    <Icon icon={socialIcons[s.network]} />
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </>
  );
}
