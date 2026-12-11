import Image from "next/image";
import { AnimatedNumber } from "@/components/sppb/AnimatedNumber";
import type { AboutContent } from "@/lib/cms/types";

/** Icon widths on the original, by position (further counters use 70px). */
const iconWidths = [80, 60, 80, 70];

/** Counters on the lnr-7 photo with a 60% black overlay (padding 75px). */
export function Counters({ counters }: { counters: NonNullable<AboutContent["counters"]> }) {
  return (
    <section className="sppb-section overflow-hidden py-[75px]">
      <Image src={counters.background.src} alt="" fill sizes="100vw" className="object-cover object-center" />
      <div className="sppb-row-overlay bg-[rgba(0,0,0,0.6)]" />
      <div className="container-bs">
        <div className="sppb-row">
          {counters.items.map((c, i) => {
            const icon = c.icon;
            const width = iconWidths[i] ?? 70;
            return (
              <div key={c.label} className="sppb-col sppb-col-3 text-center">
                <span className="sppb-image align-top" style={{ width }}>
                  <Image src={icon.src} width={icon.width} height={icon.height} alt={icon.alt} sizes={`${width}px`} />
                </span>
                <AnimatedNumber value={c.value} className="text-[45px] leading-[1.56] font-bold text-white tabular-nums" />
                <div className="text-white">{c.label}</div>
                {/* Empty-space addon (30px) in the first three columns only, as on the original. */}
                {i < counters.items.length - 1 ? <div className="h-[30px]" /> : null}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
