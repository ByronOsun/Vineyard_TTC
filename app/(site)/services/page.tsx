import { faBookOpenReader, faBullhorn, faChalkboardUser, faCommentMedical } from "@fortawesome/free-solid-svg-icons";
import type { Metadata } from "next";
import Image from "next/image";
import { BookSession } from "@/components/home/sections/BookSession";
import { Features } from "@/components/home/sections/Features";
import { WhatWeOffer } from "@/components/home/sections/WhatWeOffer";
import { WhoWeAre } from "@/components/home/sections/WhoWeAre";
import { RichText } from "@/components/sections/RichText";
import { AnimatedHeading } from "@/components/sppb/AnimatedHeading";
import { Divider } from "@/components/sppb/Divider";
import { ImageCarousel } from "@/components/sppb/ImageCarousel";
import { Wow } from "@/components/sppb/Wow";
import { Icon } from "@/components/ui/Icon";
import { WhatsAppNumber } from "@/components/ui/WhatsAppNumber";
import { getSeo, getServicesContent, getSiteSettings } from "@/lib/cms/content";
import { buildMetadata } from "@/lib/cms/metadata";
import type { SiteSettings } from "@/lib/cms/types";

export async function generateMetadata(): Promise<Metadata> {
  const [seo, settings, services] = await Promise.all([getSeo("page", "services"), getSiteSettings(), getServicesContent()]);
  // Description: the "What we offer" heading (unique to this page), as stored in the CMS SEO fields.
  return buildMetadata(seo, settings, "/services", services.title);
}

const featureIcons = {
  "chalkboard-user": faChalkboardUser,
  "book-open-reader": faBookOpenReader,
  "comment-medical": faCommentMedical,
  bullhorn: faBullhorn,
} as const;
/** Scroll-reveal delays of the four feature boxes (left column top/bottom, right column top/bottom). */
const featureDelays = [500, 900, 700, 1100];

/** Numbered circle + heading + text ("Block Number" addon, number 50px circle #4EABCA with a 3px white border). */
function BlockNumber({ number, title, children }: { number: string; title: string; children: React.ReactNode }) {
  return (
    <div className="overflow-hidden">
      <div className="float-left mr-[15px]">
        <span className="flex h-[50px] w-[50px] items-center justify-center rounded-[100px] border-[3px] border-solid border-white bg-[#4eabca] text-center leading-[50px] text-white">
          {number}
        </span>
      </div>
      <div className="overflow-hidden">
        <h3 className="mt-0 mb-[5px]">{title}</h3>
        <div>{children}</div>
      </div>
    </div>
  );
}

/** Services: the original SP Page Builder page, section by section (paddings and colours from its inline CSS). Content from the CMS. */
export default async function ServicesPage() {
  const [content, settings] = await Promise.all([getServicesContent(), getSiteSettings()]);
  const { hero, whatWeOffer, keyFocus, getACopy, features, whoWeAre, offerCards, bookSession } = content;

  return (
    <>
      {hero ? (
        /* Hero: background photo (cover, centred) with a 50% black overlay (padding 100px 0) */
        <section className="sppb-section overflow-hidden py-[100px]">
          <Image src={hero.image.src} alt="" fill priority sizes="100vw" className="object-cover object-center" />
          <div className="sppb-row-overlay bg-black/50" />
          <div className="container-bs text-center">
            <h2 className="m-0 inline-block align-top text-white">{hero.heading}</h2>
          </div>
        </section>
      ) : null}

      {whatWeOffer ? <WhatWeOfferGrid whatWeOffer={whatWeOffer} /> : null}
      {keyFocus ? <KeyFocus keyFocus={keyFocus} /> : null}
      {getACopy ? <GetACopy getACopy={getACopy} contact={settings.contact} /> : null}

      {/* Former home sections */}
      {features ? <Features features={features} /> : null}
      {whoWeAre ? <WhoWeAre whoWeAre={whoWeAre} /> : null}
      {offerCards ? <WhatWeOffer offerCards={offerCards} /> : null}
      {bookSession ? <BookSession bookSession={bookSession} contact={settings.contact} /> : null}
    </>
  );
}

type Content = Awaited<ReturnType<typeof getServicesContent>>;

/** What we offer: two columns of services around the award photo (background #F9F9F9, padding 70px 0 20px). */
function WhatWeOfferGrid({ whatWeOffer }: { whatWeOffer: NonNullable<Content["whatWeOffer"]> }) {
  const award = whatWeOffer.image;
  // Two columns, as on the original (2 + 2 services); more or fewer services are split in half.
  const half = Math.ceil(whatWeOffer.items.length / 2);
  const columns = [whatWeOffer.items.slice(0, half), whatWeOffer.items.slice(half)];
  return (
      <section id="what-we-offer" className="sppb-section bg-[#f9f9f9] pt-[70px] pb-[20px]">
        <div className="container-bs">
          <div className="sppb-row">
            <div className="sppb-col text-center">
              <Wow animation="fadeInUp" delay={100}>
                <h6>
                  <span>{whatWeOffer.kicker}</span>
                </h6>
              </Wow>
              <Wow animation="fadeInUp" delay={300}>
                <h2>{whatWeOffer.heading}</h2>
              </Wow>
              <Divider center />
            </div>
            {columns.map((items, c) => (
              <div key={c} className="sppb-col sppb-col-lg-4">
                {items.map((item, j) => (
                  <Wow key={item.title} animation="fadeInUp" delay={featureDelays[(c * half + j) % featureDelays.length]} className="mb-[50px]">
                    <div>
                      <span className="inline-block text-center">
                        <span className="inline-block h-[50px] w-[50px] text-[50px] leading-[50px]">
                          <Icon icon={featureIcons[item.icon as keyof typeof featureIcons] ?? faCommentMedical} />
                        </span>
                      </span>
                    </div>
                    <h3 className="mt-[20px] mb-2 text-[16px] leading-[22px] font-bold text-[#4a4a4a]">{item.title}</h3>
                    <p>
                      <RichText value={item.text} />
                    </p>
                  </Wow>
                ))}
              </div>
            ))}
            <div className="sppb-col sppb-col-lg-4">
              {/* The original fixes this image at 600px high; it is cropped to that box rather than stretched. */}
              <Image
                src={award.src}
                width={award.width}
                height={award.height}
                alt={award.alt}
                sizes="(min-width: 992px) 400px, 100vw"
                className="block h-[600px] w-auto max-w-full rounded-[10px] object-cover"
              />
            </div>
          </div>
        </div>
      </section>
  );
}

/** Our key focus area (padding 75px 0 10px): area 01, then the training photo with the following areas. */
function KeyFocus({ keyFocus }: { keyFocus: NonNullable<Content["keyFocus"]> }) {
  const training = keyFocus.image;
  const [first, ...rest] = keyFocus.items;
  return (
      <section id="key-focus" className="sppb-section pt-[75px] pb-[10px]">
        <div className="container-bs">
          <div className="text-center">
            <Wow animation="fadeInUp" delay={100}>
              <h6>{keyFocus.kicker}</h6>
            </Wow>
            <Wow animation="fadeInUp" delay={300}>
              <h2>{keyFocus.heading}</h2>
            </Wow>
          </div>
          <Divider center />
          {first ? (
            <Wow animation="fadeInUp" delay={500}>
              <BlockNumber number={first.number} title={first.title}>
                {first.paragraphs.map((p) => (
                  <p key={p}>{p}</p>
                ))}
              </BlockNumber>
            </Wow>
          ) : null}
          {/* Nested section (padding 75px 0): training photo + focus areas 02 and 03 */}
          <div className="py-[75px]">
            <div className="sppb-row">
              <div className="sppb-col sppb-col-6">
                <Image
                  src={training.src}
                  width={training.width}
                  height={training.height}
                  alt={training.alt}
                  sizes="(min-width: 1400px) 630px, (min-width: 768px) 50vw, 100vw"
                  className="block h-auto w-full rounded-[10px]"
                />
              </div>
              <div className="sppb-col sppb-col-6">
                {rest.map((item, i) => (
                  <Wow key={item.number} animation="fadeInUp" delay={700 + i * 200}>
                    <BlockNumber number={item.number} title={item.title}>
                      {item.paragraphs.join(" ")}
                    </BlockNumber>
                  </Wow>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>
  );
}

/** Get a copy (padding 10px 0 75px): typing headline + WhatsApp, and the publications carousel. */
function GetACopy({ getACopy, contact }: { getACopy: NonNullable<Content["getACopy"]>; contact: SiteSettings["contact"] }) {
  return (
      <section id="publications" className="sppb-section pt-[10px] pb-[75px]">
        <div className="container-bs">
          <div className="sppb-row">
            <div className="sppb-col sppb-col-6">
              <Wow animation="fadeInLeft" delay={100}>
                <p>{getACopy.kicker}</p>
              </Wow>
              <AnimatedHeading before={getACopy.headingBefore} words={getACopy.animatedWords} after={getACopy.headingAfter} />
              <Divider />
              <h1>{contact.whatsappLead}</h1>
              <h1>
                <WhatsAppNumber contact={contact} />
              </h1>
            </div>
            <div className="sppb-col sppb-col-6">
              <ImageCarousel slides={getACopy.carousel} label="Publications" />
            </div>
          </div>
        </div>
      </section>
  );
}
