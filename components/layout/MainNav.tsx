"use client";

import { faAngleDown } from "@fortawesome/free-solid-svg-icons";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import type { NavItem } from "@/lib/cms/types";
import { SubNavLink } from "./SubNavLink";

/** True when `href` is the current section (the original highlights the active top-level item). */
export function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(href + "/");
}

/** Classes of a dropdown entry on the white dropdown card. */
const subLinkClass =
  "block border-l-[3px] border-transparent px-[20px] py-[11px] text-[15px] leading-[1.35] font-medium text-header-ink transition-colors hover:border-header hover:bg-[#eef8fb] hover:text-header-ink focus-visible:border-header focus-visible:bg-[#eef8fb] focus-visible:text-header-ink";

/**
 * Desktop menu (≥992px) on the blue header: 14px items, line-height = header height (86px). Items with a
 * dropdown (lib/nav.ts) open it on hover, and on the chevron button for keyboard and touch (Escape closes it).
 */
export function MainNav({ items }: { items: NavItem[] }) {
  return <MainNavView items={items} pathname={usePathname()} />;
}

/**
 * The menu for a known page (`pathname`; empty: no item marked current). Used as the Suspense fallback in the
 * header, so pages rendered after the build (e.g. a newly published article) still get the full menu at once.
 */
export function MainNavView({ items, pathname }: { items: NavItem[]; pathname: string }) {
  // The open dropdown remembers the page it was opened on, so it counts as closed once the page changes.
  const [openState, setOpenState] = useState<{ href: string; path: string } | null>(null);
  const open = openState?.path === pathname ? openState.href : null;
  const setOpen = (href: string | null) => setOpenState(href ? { href, path: pathname } : null);
  const baseId = useId();
  const navRef = useRef<HTMLElement>(null);

  // Close the open dropdown when clicking anywhere else on the page.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!navRef.current?.contains(e.target as Node)) setOpenState(null);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  return (
    <nav ref={navRef} aria-label="Main Navigation" className="hidden lg:flex">
      <ul className="relative z-[99] -ml-[15px] my-0 block list-none p-0">
        {items.map((item, i) => {
          const active = isActive(pathname, item.href);
          const children = item.children?.length ? item.children : undefined;
          const isOpen = open === item.href;
          const menuId = `${baseId}-${i}`;
          const last = i === items.length - 1;
          return (
            <li
              key={item.href}
              className="relative inline-block"
              onMouseEnter={children ? () => setOpen(item.href) : undefined}
              onMouseLeave={children ? () => setOpen(null) : undefined}
              onKeyDown={(e) => {
                if (e.key === "Escape" && isOpen) {
                  setOpen(null);
                  (e.currentTarget.querySelector("button") as HTMLButtonElement | null)?.focus();
                }
              }}
              onBlur={(e) => {
                if (isOpen && !e.currentTarget.contains(e.relatedTarget as Node | null)) setOpen(null);
              }}
            >
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`inline-block text-[14px] leading-[86px] ${children ? "pl-[10px] xl:pl-[15px]" : "px-[10px] xl:px-[15px]"} ${
                  last && !children ? "pr-0 xl:pr-0" : ""
                } ${
                  active ? "font-bold text-header-ink" : "font-medium text-header-ink hover:text-white"
                }`}
              >
                {item.label}
              </Link>
              {children ? (
                <>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={menuId}
                    aria-label={`${item.label} menu`}
                    onClick={() => setOpen(isOpen ? null : item.href)}
                    className={`inline-flex h-[86px] items-center border-0 bg-transparent pl-[5px] text-[12px] text-header-ink ${
                      last ? "pr-0" : "pr-[10px] xl:pr-[15px]"
                    }`}
                  >
                    <Icon icon={faAngleDown} className={`transition-transform duration-200 ${isOpen ? "rotate-180" : ""}`} />
                  </button>
                  <div
                    id={menuId}
                    className={`absolute top-full z-[100] min-w-[250px] max-w-[340px] pt-[2px] transition-[opacity,transform,visibility] duration-200 ${
                      last ? "right-0" : "left-0"
                    } ${isOpen ? "visible translate-y-0 opacity-100" : "invisible -translate-y-1 opacity-0"}`}
                  >
                    <ul className="m-0 list-none overflow-hidden rounded-[8px] border border-black/10 bg-white px-0 py-[6px] shadow-[0_12px_30px_-10px_rgba(14,23,51,0.35)]">
                      {children.map((sub) => (
                        <li key={sub.href}>
                          <SubNavLink item={sub} className={subLinkClass} onNavigate={() => setOpen(null)} />
                        </li>
                      ))}
                    </ul>
                  </div>
                </>
              ) : null}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
