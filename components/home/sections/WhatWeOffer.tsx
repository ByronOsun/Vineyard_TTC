import { Divider } from "@/components/sppb/Divider";
import { OverlayCard } from "@/components/sppb/OverlayCard";
import { Wow } from "@/components/sppb/Wow";
import type { ServicesContent } from "@/lib/cms/types";

const delays = [100, 300, 500, 700];

/** "What we offer for you": heading (padding 75px 0 0), then four overlay cards (20px 0 75px). */
export function WhatWeOffer({ offerCards: whatWeOffer }: { offerCards: NonNullable<ServicesContent["offerCards"]> }) {
  return (
    <>
      <section className="sppb-section bg-section pt-[75px]">
        <div className="container-bs">
          <Wow animation="fadeInUp" delay={100} className="text-center">
            <p>{whatWeOffer.kicker}</p>
            <h3 className="mb-2">{whatWeOffer.heading}</h3>
          </Wow>
          <Divider center />
        </div>
      </section>

      <section className="sppb-section bg-section pt-[20px] pb-[75px]">
        <div className="container-bs">
          <div className="sppb-row">
            {whatWeOffer.cards.map((c, i) => (
              <div key={c.title} className="sppb-col sppb-col-3 mb-[10px]">
                <Wow animation="fadeInUp" delay={delays[i % delays.length]}>
                  <OverlayCard image={c.image} title={c.title} text={c.text} />
                </Wow>
              </div>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
