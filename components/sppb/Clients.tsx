import Image from "next/image";
import type { AboutContent } from "@/lib/cms/types";

/**
 * "Our Clients" section (Home and About): centred 28px title (section-title, 50px below), then the four
 * logos in Bootstrap "col-sm-3" columns, each image filling its column (sppb-img-responsive), as on the original.
 */
export function Clients({ clients }: { clients: NonNullable<AboutContent["clients"]> }) {
  return (
    <section id="clients" className="sppb-section py-[75px]">
      <div className="container-bs">
        <div className="mb-[50px] text-center">
          <h3 className="mb-[15px]">{clients.heading}</h3>
        </div>
        <div className="sppb-row">
          <div className="sppb-col">
            <div className="sppb-row text-left">
              {clients.logos.map((img, i) => {
                return (
                  <div key={`${img.src}-${i}`} className="w-full px-[15px] sm:w-1/4">
                    <Image src={img.src} width={img.width} height={img.height} alt={img.alt} sizes="(min-width: 576px) 330px, 100vw" className="block w-full" />
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
