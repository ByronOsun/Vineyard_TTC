/**
 * JSON for a <script type="application/ld+json"> element. Characters that could end the element or be read as HTML
 * (<, >, &) and the JavaScript line separators are escaped, so content from the CMS (e.g. the organisation name) can
 * never break out of the script element. The JSON value is unchanged.
 */
export function jsonLdHtml(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}
