import Image from "next/image";
import Link from "next/link";
import { RichText } from "@/components/sections/RichText";
import { Divider } from "@/components/sppb/Divider";
import { Wow } from "@/components/sppb/Wow";
import { WhatsAppNumber } from "@/components/ui/WhatsAppNumber";
import type { ServicesContent, SiteSettings } from "@/lib/cms/types";

/** "Book session": text, WhatsApp number and button left, image right (padding 75px). */
export function BookSession({ bookSession, contact }: { bookSession: NonNullable<ServicesContent["bookSession"]>; contact: SiteSettings["contact"] }) {
  const img = bookSession.image;
  return (
    <section id="book-session" className="sppb-section bg-section py-[75px]">
      <div className="container-bs">
        <div className="sppb-row">
          <div className="sppb-col sppb-col-6">
            <Wow animation="fadeInLeft" delay={100}>
              <div>{bookSession.kicker}</div>
            </Wow>
            <Wow animation="fadeInLeft" delay={300}>
              <h2 className="m-0 p-0 text-left">
                <RichText value={bookSession.heading} />
              </h2>
            </Wow>
            <Divider />
            <Wow animation="fadeInLeft" delay={500}>
              <p>{bookSession.text}</p>
              <h1>{contact.whatsappLead}</h1>
              <h1>
                <WhatsAppNumber contact={contact} />
              </h1>
            </Wow>
            <div className="h-[40px]" />
            <Wow animation="fadeInLeft" delay={700}>
              <Link href={bookSession.button.href} className="sppb-btn sppb-btn-lg">
                {bookSession.button.label}
              </Link>
            </Wow>
          </div>
          <div className="sppb-col sppb-col-6">
            <Wow animation="fadeInRight" delay={900}>
              <span className="sppb-image rounded">
                <Image
                  src={img.src}
                  width={img.width}
                  height={img.height}
                  alt={img.alt}
                  sizes="(min-width: 1400px) 630px, (min-width: 768px) 50vw, 100vw"
                />
              </span>
            </Wow>
          </div>
        </div>
      </div>
    </section>
  );
}
