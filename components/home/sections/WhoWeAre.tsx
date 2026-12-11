import Image from "next/image";
import Link from "next/link";
import { Divider } from "@/components/sppb/Divider";
import { Wow } from "@/components/sppb/Wow";
import type { ServicesContent } from "@/lib/cms/types";

/** "Who we are": image left, text and button right (padding 75px). */
export function WhoWeAre({ whoWeAre }: { whoWeAre: NonNullable<ServicesContent["whoWeAre"]> }) {
  const img = whoWeAre.image;
  return (
    <section className="sppb-section py-[75px]">
      <div className="container-bs">
        <div className="sppb-row">
          <div className="sppb-col sppb-col-6 mb-[20px]">
            <Wow animation="fadeInLeft" delay={100}>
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
          <div className="sppb-col sppb-col-6">
            <Wow animation="fadeInRight" delay={100}>
              <p>{whoWeAre.kicker}</p>
              <h3 className="mb-2">{whoWeAre.heading}</h3>
            </Wow>
            <Divider />
            <Wow animation="fadeInRight" delay={300}>
              <p>{whoWeAre.text}</p>
            </Wow>
            <div className="h-[10px]" />
            <Wow animation="fadeInRight" delay={500}>
              <Link href={whoWeAre.button.href} className="sppb-btn">
                {whoWeAre.button.label}
              </Link>
            </Wow>
          </div>
        </div>
      </div>
    </section>
  );
}
