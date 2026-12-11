import { faWhatsapp } from "@fortawesome/free-brands-svg-icons";
import { faEnvelope } from "@fortawesome/free-regular-svg-icons";
import { faPhone } from "@fortawesome/free-solid-svg-icons";
import Image from "next/image";
import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import type { SiteImage, SiteSettings } from "@/lib/cms/types";
import s from "./Poster.module.css";

/** Logo top-left; WhatsApp, phone and email top-right (the poster's contact column). */
export function PosterTopBar({ logo, contact }: { logo: SiteImage; contact: SiteSettings["contact"] }) {
  const items = [
    { icon: faWhatsapp, label: contact.phoneDisplay, href: contact.whatsappHref, aria: `WhatsApp: ${contact.phoneDisplay}`, external: true },
    { icon: faPhone, label: "Call us", href: contact.phoneHref, aria: `Call ${contact.phoneDisplay}`, external: false },
    { icon: faEnvelope, label: contact.email, href: contact.emailHref, aria: `Email ${contact.email}`, external: false },
  ];
  return (
    <div className={s.top}>
      <Link href="/" className={s.brand}>
        <Image src={logo.src} width={logo.width} height={logo.height} alt={logo.alt} priority sizes="240px" />
      </Link>
      <ul className={s.contacts} aria-label="Contact">
        {items.map((item) => (
          <li key={item.href}>
            <a
              href={item.href}
              aria-label={item.aria}
              {...(item.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
            >
              <span className={s.contactIcon}>
                <Icon icon={item.icon} />
              </span>
              <span>{item.label}</span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
