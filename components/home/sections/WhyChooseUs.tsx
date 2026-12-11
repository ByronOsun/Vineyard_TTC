import { Divider } from "@/components/sppb/Divider";
import { Wow } from "@/components/sppb/Wow";
import type { AboutContent } from "@/lib/cms/types";

/** Colours of the vertical dividers (inline CSS: teal, purple, teal, purple). */
const dividerColours = ["rgb(72, 153, 183)", "rgb(149, 21, 219)", "rgb(72, 153, 183)", "rgb(149, 21, 219)"];
const delays = [100, 300, 500, 700];

/** "Why choose us": heading (padding 75px 0 10px), then four columns with coloured vertical dividers (30px 0 75px). */
export function WhyChooseUs({ whyChooseUs }: { whyChooseUs: NonNullable<AboutContent["whyChooseUs"]> }) {
  return (
    <>
      <section id="why-choose-us" className="sppb-section bg-section pt-[75px] pb-[10px]">
        <div className="container-bs">
          <div className="text-center">
            <Wow animation="fadeInUp" delay={100}>
              <h6>
                <span>{whyChooseUs.kicker}</span>
              </h6>
            </Wow>
            <Wow animation="fadeInUp" delay={300}>
              <h2>{whyChooseUs.heading}</h2>
            </Wow>
          </div>
          <Divider center />
        </div>
      </section>

      <section className="sppb-section bg-section pt-[30px] pb-[75px]">
        <div className="container-bs">
          <div className="sppb-row">
            {whyChooseUs.items.map((item, i) => (
              <div key={item.title} className="sppb-col sppb-col-3 mb-[10px]">
                <div className="relative">
                  <Wow animation="fadeInUp" delay={delays[i % delays.length]} className="p-[20px]">
                    <h3 className="mb-2">{item.title}</h3>
                    <p>{item.text}</p>
                  </Wow>
                  <div className="absolute top-[-35px] mb-[10px]" aria-hidden="true">
                    <div className="my-[30px] h-[200px] w-[3px] border-l-[3px] border-solid" style={{ borderLeftColor: dividerColours[i % dividerColours.length] }} />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
