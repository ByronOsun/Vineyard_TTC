import { describe, expect, it } from "vitest";
import { entities } from "@/lib/cms/entities";
import { fallbackPublications } from "@/lib/cms/fallback";
import { books } from "@/lib/content/books";

/** The owner's exact Amazon addresses, one per book (query strings included). */
const expected: Record<string, string> = {
  "the-biological-father-wound":
    "https://www.amazon.com.mx/Biological-Father-Wound-Fatherlessness-Responsible/dp/B0HQ4XB3T9/ref=mp_s_a_1_3?dib=eyJ2IjoiMSJ9.DXaHAyLNp5vqFUprKCNlYwEoTKigsor0tCAvp-bUYv8YJw407gdXsqJx7WraYNwmpxINQlWaHS3GbPWEZDimaMy_XL6JyVmwS60bVcwPVXvp2LeEzqgKecvw6yXTNi7eA2Vx0mTythlzk7MqnqFgEHJs8WnSTGLXOdke7j4lx644dvZSvpPG6WKwWCI3oiMpPuoE8bzrNyw5edf1jzCqgw.MevPJax4AVm_U4lF12VnyWhicvwfR4YGHRnmNtQlLTQ&dib_tag=se&qid=1796976663&refinements=p_27%3AMuGo+MuGo&s=books&sr=1-3&ufe=app_do%3Aamzn1.fos.8a90e69c-45ea-4ce4-8795-da8fd1ef78a6",
  "ushering-bible-basics-on-serving-as-an-usher":
    "https://www.amazon.com.mx/Bible-Basics-Serving-Usher-Church/dp/B0HQ72Q58V/ref=mp_s_a_1_1?crid=ATI789VUM5DF&dib=eyJ2IjoiMSJ9.V1U8trmSyWCxiYgwLdLlllxOBszuyte7NFdEgueFvdE.besmqEbJRtCFik0MmDKEqOZnfkKPtk_FkjOA_99SWAs&dib_tag=se&keywords=the+usher+by+susan+daisy+muga&qid=1796976762&s=books&sprefix=the+usher+by+susan+daisy+muga%2Cbooks%2C521&sr=1-1&ufe=app_do%3Aamzn1.fos.8a90e69c-45ea-4ce4-8795-da8fd1ef78a6",
  "the-inspired-and-indispensable-secretary":
    "https://www.amazon.com.mx/Inspired-Indispensable-Secretary-Secretarial-Profession/dp/B0HQ56KHHY/ref=mp_s_a_1_1?crid=SX4PUF1TCC8V&dib=eyJ2IjoiMSJ9.t1v6sL7iuWobUNwa1Q_rlQ.1AluwUjlQsWiTJpbWJR5H9A05lQ5fxyQfgu9-B49GtI&dib_tag=se&keywords=the+inspired+and+indispensable+secretary+by+susan+daisy+muga&qid=1796976810&s=books&sprefix=the+inspired+and+indispensable+secretsry+by+susan+daisy+muga%2Cbooks%2C515&sr=1-1&ufe=app_do%3Aamzn1.fos.8a90e69c-45ea-4ce4-8795-da8fd1ef78a6",
  "the-psychology-of-administrative-science":
    "https://www.amazon.com.mx/Psychology-Administrative-Science-power-English-ebook/dp/B0HPY3YTVL/ref=mp_s_a_1_1?crid=60SDQTC8NUUJ&dib=eyJ2IjoiMSJ9.yEsIGeS1o0dEzypbbYMzuQ.8blHDxpsz77iLNPbcias6UiKU8_539xt8exA_HA7hgE&dib_tag=se&keywords=the+administrative+by+susan+daisy+muga&qid=1796976859&s=books&sprefix=the+administrative+by+susan+daisy+muga%2Cbooks%2C561&sr=1-1",
};

describe("Amazon product pages", () => {
  it("every book has exactly its own address", () => {
    expect(Object.fromEntries(books.map((b) => [b.slug, b.amazonUrl]))).toEqual(expected);
    expect(new Set(books.map((b) => b.amazonUrl)).size).toBe(books.length);
  });

  it("the built-in content passes the addresses through unchanged", () => {
    expect(Object.fromEntries(fallbackPublications().books.map((b) => [b.slug, b.amazonUrl]))).toEqual(expected);
  });

  it("the CMS accepts these addresses or none, and refuses unsafe ones", () => {
    const b = fallbackPublications().books[0];
    const snapshot = { position: 0, slug: b.slug, title: b.title, shortTitle: b.shortTitle, author: b.author, coverId: null, coverAlt: b.coverAlt, tagline: b.tagline, quote: b.quote, overview: b.overview, excerpt: b.excerpt, formats: b.formats };
    for (const url of Object.values(expected)) expect(entities.books.validate({ ...snapshot, amazonUrl: url }).amazonUrl).toBe(url);
    expect(entities.books.validate({ ...snapshot, amazonUrl: null }).amazonUrl).toBeNull();
    expect(entities.books.validate(snapshot).amazonUrl).toBeNull(); // versions saved before the field existed
    for (const bad of ["http://www.amazon.com/dp/X", "javascript:alert(1)", "//amazon.com/dp/X", "https://amazon .com/x", "www.amazon.com/dp/X"])
      expect(() => entities.books.validate({ ...snapshot, amazonUrl: bad }), bad).toThrow();
  });
});
