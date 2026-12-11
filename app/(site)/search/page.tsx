import { faMagnifyingGlass } from "@fortawesome/free-solid-svg-icons";
import { site } from "@/lib/site";
import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { Suspense } from "react";
import { Icon } from "@/components/ui/Icon";
import { searchText } from "@/lib/content/search";
import { getSearchIndex } from "@/lib/cms/content";
import { search, tokenise } from "@/lib/search";

export const metadata: Metadata = {
  title: "Search",
  alternates: { canonical: "/search" },
  // Result pages are not useful in search engines.
  robots: { index: false, follow: true },
};

function SearchForm({ q }: { q: string }) {
  return (
    <Form action="/search" role="search" className="mb-4">
      <h1 className="visually-hidden">{searchText.formHeading}</h1>
      <label htmlFor="search-q" className="mb-1 inline-block">
        {searchText.termsLabel}
      </label>
      <div className="flex w-full max-w-[510px] flex-nowrap">
        <input
          id="search-q"
          type="search"
          name="q"
          defaultValue={q}
          autoComplete="off"
          className="block min-w-0 flex-auto rounded-l-[0.375rem] border border-[#ced4da] bg-white px-3 py-1.5 text-base leading-normal text-[#212529] outline-none focus:border-[#86b7fe] focus:shadow-[0_0_0_0.25rem_rgba(13,110,253,0.25)] sm:max-w-[226px]"
        />
        <button
          type="submit"
          className="inline-flex items-center gap-1 rounded-r-[0.375rem] border border-primary bg-primary px-3 py-1.5 text-base leading-normal text-white hover:border-primary-hover hover:bg-primary-hover"
        >
          <Icon icon={faMagnifyingGlass} /> {searchText.button}
        </button>
      </div>
    </Form>
  );
}

/** Highlights the query terms in an excerpt (Joomla Smart Search marks matches the same way). */
function Highlighted({ text, terms }: { text: string; terms: string[] }) {
  if (terms.length === 0) return <>{text}</>;
  const escaped = terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const parts = text.split(new RegExp(`(${escaped.join("|")})`, "gi"));
  return (
    <>
      {parts.map((p, i) => (i % 2 === 1 ? <mark key={i} className="bg-[#fcf8e3] px-0.5">{p}</mark> : p))}
    </>
  );
}

async function Results({ searchParams }: { searchParams: PageProps<"/search">["searchParams"] }) {
  const sp = await searchParams;
  const raw = Array.isArray(sp.q) ? sp.q[0] : sp.q;
  const q = (raw ?? "").trim().slice(0, 200);
  const results = q ? search(q, await getSearchIndex()) : [];
  const terms = tokenise(q);

  return (
    <>
      <SearchForm q={q} />
      {!q ? (
        <p>{searchText.emptyQuery}</p>
      ) : results.length === 0 ? (
        <div>
          <h2 className="mt-8">{searchText.noResultsHeading}</h2>
          <p>{searchText.noResults(q)}</p>
        </div>
      ) : (
        <>
          <p className="mt-6" role="status">
            {searchText.resultsCount(results.length, q)}
          </p>
          <ol className="m-0 mt-6 list-none p-0">
            {results.map((r) => (
              <li key={r.url} className="mb-8">
                <p className="mb-1 text-[1.25rem] leading-[1.3]">
                  <Link href={r.url}>{r.title}</Link>
                </p>
                <p className="mb-1 text-[0.875rem] text-[#6c757d]">{`${site.url}${r.url === "/" ? "/" : r.url}`}</p>
                <p className="m-0">
                  <Highlighted text={r.excerpt} terms={terms} />
                </p>
              </li>
            ))}
          </ol>
        </>
      )}
    </>
  );
}

/** Site search (replaces the original off-canvas Joomla Smart Search, whose index was empty). */
export default function SearchPage({ searchParams }: PageProps<"/search">) {
  return (
    <section className="py-[100px]">
      <div className="container-bs">
        <Suspense fallback={<SearchForm q="" />}>
          <Results searchParams={searchParams} />
        </Suspense>
      </div>
    </section>
  );
}
