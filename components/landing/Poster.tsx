import type { HomeContent, NavItem, SiteSettings } from "@/lib/cms/types";
import s from "./Poster.module.css";
import { PosterCta } from "./PosterCta";
import { PosterHero } from "./PosterHero";
import { PosterMenu } from "./PosterMenu";
import { PosterTopBar } from "./PosterTopBar";

/** The home screen: a single, non-scrolling poster whose links lead to the full pages. Content from the CMS. */
export function Poster({ home, menu, settings }: { home: HomeContent; menu: NavItem[]; settings: SiteSettings }) {
  return (
    <div className={s.poster}>
      {/* The page heading: not shown on the poster, but read by screen readers and search engines. */}
      <h1 className="visually-hidden">{settings.organisation.name}</h1>
      <PosterTopBar logo={settings.logo} contact={settings.contact} />
      <PosterHero slides={home.slides} interval={home.slideInterval} />
      <PosterMenu search={home.search} items={menu} />
      <PosterCta cta={home.cta} />
    </div>
  );
}
