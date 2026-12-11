import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArticleInfo } from "@/components/blog/ArticleInfo";
import { PageTitle } from "@/components/layout/PageTitle";
import { getInsightsContent, getSeo, getSiteSettings } from "@/lib/cms/content";
import { buildMetadata } from "@/lib/cms/metadata";

export async function generateMetadata(): Promise<Metadata> {
  const [seo, settings, insights] = await Promise.all([getSeo("page", "vineyard-insights"), getSiteSettings(), getInsightsContent()]);
  return buildMetadata(seo, settings, "/vineyard-insights", insights.title);
}

/**
 * Vineyard Insights: the Joomla category blog in Helix Ultimate's three-column article list
 * (template.css .article-list .article: 20px padding, 1px #f5f5f5 border, image flush with the card edges).
 */
export default async function InsightsPage() {
  const insights = await getInsightsContent();
  const { articles } = insights;
  return (
    <>
      <PageTitle title={insights.title} crumbs={[{ label: "Home", href: "/" }, { label: insights.title, href: null }]} />
      <section className="py-[100px]">
        <div className="container-bs">
          <div className="-mx-[15px] flex flex-wrap">
            {articles.map((a) => {
              const href = `/vineyard-insights/${a.slug}`;
              const img = a.image;
              return (
                <div key={a.slug} className="w-full px-[15px] lg:w-1/3">
                  <article className="relative mb-[30px] rounded-[3px] border border-[#f5f5f5] p-[20px]">
                    {img ? (
                      <Link href={href} tabIndex={-1} aria-hidden="true">
                        <div className="-mx-[20px] -mt-[20px] mb-[20px] overflow-hidden rounded-t-[3px] border-b border-[#f5f5f5]">
                          <Image
                            src={img.src}
                            width={img.width}
                            height={img.height}
                            alt=""
                            priority
                            sizes="(min-width: 1400px) 410px, (min-width: 992px) 33vw, 100vw"
                            className="block h-auto w-full rounded-t-[3px]"
                          />
                        </div>
                      </Link>
                    ) : null}
                    <div>
                      <h2 className="mt-0 mb-[1.25rem] text-[1.375rem]">
                        <Link href={href} className="text-ink hover:text-[#044cd0] focus:text-[#044cd0]">
                          {a.title}
                        </Link>
                      </h2>
                      <ArticleInfo category={a.category} published={a.published} publishedDisplay={a.publishedDisplay} />
                      {/* The teaser is plain text from the CMS (never injected as HTML). */}
                      <div>
                        <p>{a.excerpt}</p>
                      </div>
                      <div className="text-[0.875rem]">
                        <Link
                          href={href}
                          aria-label={`${insights.readMore} ${a.title}`}
                          className="font-medium text-ink hover:text-[#044cd0] focus:text-[#044cd0]"
                        >
                          {insights.readMore}
                        </Link>
                      </div>
                    </div>
                  </article>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </>
  );
}
