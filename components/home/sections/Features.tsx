import { faCommentMedical, faUserPen } from "@fortawesome/free-solid-svg-icons";
import { faElementor } from "@fortawesome/free-brands-svg-icons";
import { Wow } from "@/components/sppb/Wow";
import { Icon } from "@/components/ui/Icon";
import type { ServicesContent } from "@/lib/cms/types";

const featureIcons = { "comment-medical": faCommentMedical, "user-pen": faUserPen, elementor: faElementor } as const;

/** Three bordered feature boxes (padding 30px 0 75px), formerly under the home hero. */
export function Features({ features }: { features: NonNullable<ServicesContent["features"]> }) {
  return (
    <section className="sppb-section pt-[30px] pb-[75px]">
      <div className="container-bs">
        <div className="sppb-row">
          {features.items.map((f, i) => (
            <div key={f.title} className="sppb-col sppb-col-4 mb-[10px]">
              <Wow animation="fadeIn" duration={500} className="h-full rounded-[10px] border border-[#4eaac8]">
                <Wow animation="fadeInUp" delay={100 + i * 200} className="p-[20px] text-center">
                  <span className="inline-block h-[55px] w-[55px] text-center text-[55px] leading-[55px] text-[rgb(78,170,200)]">
                    <Icon icon={featureIcons[f.icon as keyof typeof featureIcons] ?? faCommentMedical} />
                  </span>
                  <h3 className="mb-2">{f.title}</h3>
                  <div>{f.text}</div>
                </Wow>
              </Wow>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
