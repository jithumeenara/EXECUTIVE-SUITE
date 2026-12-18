/**
 * A link that stays on this site: one leading "/", no "//", no backslash and no control characters
 * (browsers drop tabs and line breaks, which could turn "/\t/x" into "//x"). Anything else is null.
 */
export function sameSiteHref(href: string | null | undefined): string | null {
  if (!href || !href.startsWith("/") || href.startsWith("//") || href.includes("\\")) return null;
  for (let i = 0; i < href.length; i++) {
    const c = href.charCodeAt(i);
    if (c < 0x20 || c === 0x7f) return null;
  }
  return href;
}
