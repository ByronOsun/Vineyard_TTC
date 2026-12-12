import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const published = { articles: ["old"], books: ["book-a"] };
const reads = vi.fn(async () => ({ articles: [...published.articles], books: [...published.books] }));
vi.mock("@/lib/db/client", () => ({ getDatabase: () => ({}) }));
vi.mock("@/lib/cms/read", () => ({ readPublishedSlugs: () => reads() }));

describe("published slugs for the proxy's 404 check", () => {
  beforeEach(async () => {
    vi.useFakeTimers();
    (await import("@/lib/cms/slugs")).forgetPublishedSlugs();
    reads.mockClear();
  });
  afterEach(() => vi.useRealTimers());

  it("finds a newly published article on the next request after 5 seconds, without waiting for the 30-second list", async () => {
    const { isPublishedSlug } = await import("@/lib/cms/slugs");
    expect(await isPublishedSlug("articles", "old")).toBe(true);
    published.articles.push("new");
    // Within 5 seconds, a miss does not query again (unknown addresses cannot flood the database).
    expect(await isPublishedSlug("articles", "new")).toBe(false);
    expect(await isPublishedSlug("articles", "nope")).toBe(false);
    expect(reads).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(6_000);
    expect(await isPublishedSlug("articles", "new")).toBe(true);
    expect(reads).toHaveBeenCalledTimes(2);
    // A hit never queries.
    expect(await isPublishedSlug("books", "book-a")).toBe(true);
    expect(reads).toHaveBeenCalledTimes(2);
  });
});
