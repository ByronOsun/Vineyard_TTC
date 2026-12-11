import type { Metadata } from "next";
import Image from "next/image";
import { Counters } from "@/components/home/sections/Counters";
import { WhyChooseUs } from "@/components/home/sections/WhyChooseUs";
import { PageTitle } from "@/components/layout/PageTitle";
import { Accordion } from "@/components/sppb/Accordion";
import { Clients } from "@/components/sppb/Clients";
import { Divider } from "@/components/sppb/Divider";
import { ModalButton } from "@/components/sppb/ModalButton";
import { PersonCard } from "@/components/sppb/PersonCard";
import { Wow } from "@/components/sppb/Wow";
import { getAboutContent, getSeo, getSiteSettings } from "@/lib/cms/content";
import { buildMetadata } from "@/lib/cms/metadata";

export async function generateMetadata(): Promise<Metadata> {
  const [seo, settings, about] = await Promise.all([getSeo("page", "about"), getSiteSettings(), getAboutContent()]);
  // Description: the "Meet The Team" sentence (unique to this page), as stored in the CMS SEO fields.
  return buildMetadata(seo, settings, "/about", about.title);
}

/** About: the original SP Page Builder page, section by section (paddings and colours from its inline CSS). Content from the CMS. */
export default async function AboutPage() {
  const about = await getAboutContent();
  const { intro, mission, whyChooseUs, counters, team, clients } = about;
  return (
    <>
      <PageTitle title={about.title} crumbs={[{ label: "Home", href: "/" }, { label: about.title, href: null }]} />

      {intro ? (
        /* Who we are (padding 70px 0 30px) */
        <section id="who-we-are" className="sppb-section pt-[70px] pb-[30px]">
          <div className="container-bs text-center">
            <Wow animation="fadeInUp" delay={100}>
              <h6>
                <span>{intro.kicker}</span>
              </h6>
            </Wow>
            <Wow animation="fadeInUp" delay={300}>
              <h2>{intro.heading}</h2>
            </Wow>
            <Divider center />
            <Wow animation="fadeInUp" delay={200}>
              <p>{intro.text}</p>
            </Wow>
          </div>
        </section>
      ) : null}

      {mission ? (
        /* Award image + accordion (padding 30px 0 75px) */
        <section id="mission-vision-values" className="sppb-section pt-[30px] pb-[75px]">
          <div className="container-bs">
            <div className="sppb-row">
              <div className="sppb-col sppb-col-6">
                <Wow animation="fadeInLeft" delay={200}>
                  <div className="overflow-hidden rounded-[10px]">
                    <Image
                      src={mission.award.image.src}
                      width={mission.award.image.width}
                      height={mission.award.image.height}
                      alt={mission.award.image.alt}
                      priority
                      sizes="(min-width: 1400px) 630px, (min-width: 768px) 50vw, 100vw"
                      className="block h-auto w-full rounded-[10px]"
                    />
                  </div>
                </Wow>
                <p className="text-center">
                  <strong>{mission.award.caption}</strong>
                </p>
              </div>
              <div className="sppb-col sppb-col-6">
                <Wow animation="fadeInRight" delay={400} className="mb-[30px]">
                  <Accordion
                    items={mission.items.map((item) => ({
                      title: item.title,
                      content: (
                        // Vertical padding of the nested section inside each panel on the original: 75px for the
                        // panel with a list (Values), 5px for the text panels (Mission, Vision).
                        <div className={item.list.length ? "py-[75px]" : "py-[5px]"}>
                          {item.paragraphs.map((p) => (
                            <p key={p}>{p}</p>
                          ))}
                          {item.list.length ? (
                            <ul>
                              {item.list.map((l) => (
                                <li key={l}>{l}</li>
                              ))}
                            </ul>
                          ) : null}
                        </div>
                      ),
                    }))}
                  />
                </Wow>
              </div>
            </div>
          </div>
        </section>
      ) : null}

      {/* Former home sections */}
      {whyChooseUs ? <WhyChooseUs whyChooseUs={whyChooseUs} /> : null}
      {counters ? <Counters counters={counters} /> : null}

      {team ? (
        <>
          {/* Meet the team: heading (background #f9f9f9, padding 70px 0) */}
          <section id="team" className="sppb-section bg-[#f9f9f9] py-[70px]">
            <div className="container-bs text-center">
              <h3 className="mb-2 inline-block">{team.heading}</h3>
              <p>{team.text}</p>
            </div>
          </section>

          {/* Meet the team: person cards with "Learn More" pop-ups (background #f9f9f9, padding 0 0 40px) */}
          <section className="sppb-section bg-[#f9f9f9] pb-[40px]">
            <div className="container-bs">
              <div className="sppb-row">
                {team.members.map((m, i) => (
                  <div key={m.name} className={`sppb-col sppb-col-lg-4 ${i < team.members.length - 1 ? "mb-[20px]" : ""}`}>
                    <PersonCard image={m.image} name={m.name} designation={m.role} social={m.social}>
                      <ModalButton label={team.buttonLabel} title={m.name}>
                        {m.bio.paragraphs.map((p) => (
                          <p key={p}>{p}</p>
                        ))}
                        {m.bio.list.length ? (
                          <ul>
                            {m.bio.list.map((l) => (
                              <li key={l}>{l}</li>
                            ))}
                          </ul>
                        ) : null}
                      </ModalButton>
                    </PersonCard>
                  </div>
                ))}
              </div>
            </div>
          </section>
        </>
      ) : null}

      {clients ? <Clients clients={clients} /> : null}
    </>
  );
}
