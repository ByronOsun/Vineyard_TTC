"use client";

import { faAngleRight, faMagnifyingGlass } from "@fortawesome/free-solid-svg-icons";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { SubNavLink } from "@/components/layout/SubNavLink";
import { Icon } from "@/components/ui/Icon";
import type { CmsLink, NavItem } from "@/lib/cms/types";
import s from "./Poster.module.css";

/**
 * Bottom-left: a search pill (opens site search) above a list of links to the site's pages. Like the header
 * menu bar, a link with a dropdown (the CMS "landing" menu) reveals it on hover, and on its chevron button for keyboard and
 * touch (Escape closes it). The dropdown opens to the right, or upwards on narrow screens.
 */
export function PosterMenu({ search, items }: { search: CmsLink; items: NavItem[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const baseId = useId();
  const navRef = useRef<HTMLElement>(null);

  // Close the open dropdown when clicking anywhere else on the page.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!navRef.current?.contains(e.target as Node)) setOpen(null);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  return (
    <nav ref={navRef} className={s.menu} aria-label="Explore">
      <Link href={search.href} className={s.search}>
        <span>{search.label}</span>
        <span className={s.searchIcon} aria-hidden="true">
          <Icon icon={faMagnifyingGlass} />
        </span>
      </Link>
      <ul className={s.links}>
        {items.map((item, i) => {
          const children = item.children?.length ? item.children : undefined;
          const isOpen = open === item.href;
          const menuId = `${baseId}-${i}`;
          return (
            <li
              key={item.href}
              className={s.item}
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
              <div className={`${s.row} ${isOpen ? s.rowOpen : ""}`}>
                <Link href={item.href} className={s.rowLink}>
                  {item.label}
                </Link>
                {children ? (
                  <button
                    type="button"
                    className={s.toggle}
                    aria-expanded={isOpen}
                    aria-controls={menuId}
                    aria-label={`${item.label} menu`}
                    onClick={() => setOpen(isOpen ? null : item.href)}
                  >
                    <Icon icon={faAngleRight} className={s.chevron} />
                  </button>
                ) : (
                  <Icon icon={faAngleRight} className={s.chevron} />
                )}
              </div>
              {children ? (
                <div id={menuId} className={`${s.flyout} ${isOpen ? s.flyoutOpen : ""}`}>
                  <ul className={s.flyoutList}>
                    {children.map((sub) => (
                      <li key={sub.href}>
                        <SubNavLink item={sub} className={s.flyoutLink} onNavigate={() => setOpen(null)} />
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
