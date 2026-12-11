import Link from "next/link";
import type { NavItem } from "@/lib/cms/types";

/**
 * One dropdown entry (header menu bar and home poster menu). In-site links use next/link; WhatsApp, tel: and
 * mailto: are plain anchors, and WhatsApp opens in a new tab.
 */
export function SubNavLink({ item, className, onNavigate }: { item: NavItem; className: string; onNavigate: () => void }) {
  if (item.href.startsWith("/")) {
    return (
      <Link href={item.href} className={className} onClick={onNavigate}>
        {item.label}
      </Link>
    );
  }
  return (
    <a href={item.href} className={className} onClick={onNavigate} {...(item.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
      {item.label}
    </a>
  );
}
