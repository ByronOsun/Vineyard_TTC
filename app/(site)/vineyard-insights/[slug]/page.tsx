import { faFacebook, faLinkedin, faXTwitter } from "@fortawesome/free-brands-svg-icons";
import { faStar } from "@fortawesome/free-regular-svg-icons";
import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArticleInfo } from "@/components/blog/ArticleInfo";
import { Breadcrumbs, PageTitle } from "@/components/layout/PageTitle";
import { Icon } from "@/components/ui/Icon";
import { RichDocument } from "@/components/cms/RichDocument";
import { getArticle, getInsightsContent, getSeo, getSiteSettings } from "@/lib/cms/content";
import { buildMetadata } from "@/lib/cms/metadata";
import { site } from "@/lib/site";

/** All published articles are prerendered. Unknown slugs get a real 404 (see proxy.ts and notFound()). */
export async function generateStaticParams() {
  return (await getInsightsContent()).articles.map((a) => ({ slug: a.slug }));
}

export async function generateMetadata({ params }: PageProps<"/vineyard-insights/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const a = await getArticle(slug);
  if (!a) return {};
  const [seo, settings] = await Promise.all([getSeo("article", slug), getSiteSettings()]);
  return buildMetadata(seo, settings, `/vineyard-insights/${a.slug}`, a.title, { type: "article", publishedTime: a.published });
}

/**
 * Article: Helix Ultimate "article-details" layout. Full image, title, info line, the ratings row with
 * share buttons, then the original body verbatim (owner decision: preserve in full).
 * The rating is shown as on the original (five empty stars, "(0)") but is read-only: no rating submission or
 * storage is implemented. The original has no previous/next article navigation (it is the only article).
 */
export default async function ArticlePage({ params }: PageProps<"/vineyard-insights/[slug]">) {
  // The banner is shared by every article; only the URL-specific parts read `params`, inside Suspense, so the
  // route keeps a shared App Shell for instant client navigations (Partial Prefetching / Cache Components).
  // The listing title comes from cached CMS content, so it stays in the shell.
  const insights = await getInsightsContent();
  const baseCrumbs = crumbsFor(insights.title);
  return (
    <>
      <PageTitle
        as="h2"
        title={insights.title}
        breadcrumb={
          <Suspense fallback={<Breadcrumbs crumbs={baseCrumbs} />}>
            <ArticleBreadcrumbs params={params} baseCrumbs={baseCrumbs} />
          </Suspense>
        }
      />
      <section className="py-[100px]">
        <div className="container-bs">
          <Suspense fallback={<div className="min-h-[60vh]" aria-busy="true" />}>
            <ArticleDetails params={params} />
          </Suspense>
        </div>
      </section>
    </>
  );
}

type Crumbs = { label: string; href: string | null }[];
const crumbsFor = (title: string): Crumbs => [
  { label: "Home", href: "/" },
  { label: title, href: "/vineyard-insights" },
];

async function ArticleBreadcrumbs({ params, baseCrumbs }: { params: PageProps<"/vineyard-insights/[slug]">["params"]; baseCrumbs: Crumbs }) {
  const { slug } = await params;
  const a = await getArticle(slug);
  return <Breadcrumbs crumbs={a ? [...baseCrumbs, { label: a.title, href: null }] : baseCrumbs} />;
}

async function ArticleDetails({ params }: { params: PageProps<"/vineyard-insights/[slug]">["params"] }) {
  const { slug } = await params;
  const a = await getArticle(slug);
  if (!a) notFound();
  const img = a.image;
  const url = `${site.url}/vineyard-insights/${a.slug}`;
  const share = [
    {
      key: "facebook",
      title: "Facebook",
      icon: faFacebook,
      href: `https://www.facebook.com/sharer.php?u=${url}`,
    },
    {
      key: "twitter",
      title: "X (formerly Twitter)",
      icon: faXTwitter,
      href: `https://twitter.com/share?url=${url}&text=${encodeURIComponent(a.title)}`,
    },
    {
      key: "linkedin",
      title: "LinkedIn",
      icon: faLinkedin,
      href: `https://www.linkedin.com/shareArticle?mini=true&url=${url}`,
    },
  ];

  return (
    <article className="relative">
      {img ? (
        <figure className="m-0 mb-8">
        <Image
          src={img.src}
          width={img.width}
          height={img.height}
          alt={img.alt}
          priority
          sizes="(min-width: 1200px) 1140px, 100vw"
          className="block h-auto max-w-full rounded-[4px]"
          />
        </figure>
      ) : null}
      <div className="relative">
        <h1 className="text-[2.25rem]">{a.title}</h1>
      </div>
      <div className="mb-[10px] flex flex-wrap justify-between" />
      <ArticleInfo category={a.category} published={a.published} publishedDisplay={a.publishedDisplay} hits={a.hits} />

      <div className="mb-4 flex justify-end border-y border-[#f5f5f5] py-4">
        <div className="me-auto self-center">
          <div className="flex items-center">
            <span>Ratings</span>
            <span
              className="ml-[5px] inline-flex text-[1rem]"
              role="img"
              aria-label={`Rated 0 out of 5 (${a.ratingCount} ratings)`}
            >
              {[0, 1, 2, 3, 4].map((i) => (
                <span key={i} className="inline-block pr-[5px]">
                  <Icon icon={faStar} />
                </span>
              ))}
            </span>
            <span className="text-[0.785rem] text-[#4c4b4b]" aria-hidden="true">
              ({a.ratingCount})
            </span>
          </div>
        </div>
        <div>
          <ul className="m-0 list-none p-0" aria-label="Share this article">
            {share.map((s, i) => (
              <li key={s.key} className={`inline-block ${i < share.length - 1 ? "mr-[14px]" : ""}`}>
                <a
                  href={s.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={s.title}
                  aria-label={`Share on ${s.title}`}
                  className="inline-block h-[34px] w-[34px] rounded-full border border-[#ededed] text-center text-[1rem] leading-[34px] text-ink hover:bg-primary hover:text-white focus:bg-primary focus:text-white"
                >
                  <Icon icon={s.icon} />
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div>
        <RichDocument doc={a.body} />
      </div>
    </article>
  );
}
