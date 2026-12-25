// Telegram messages are sent as HTML (parse_mode "HTML", set for every message in
// src/server/telegram/api.ts). Everything that comes from people or the database (titles, names,
// places) goes through esc(), so it can never add a link, bold text or a broken tag. Pure.

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export const b = (s: string) => `<b>${esc(s)}</b>`;
export const i = (s: string) => `<i>${esc(s)}</i>`;

/** The same message as plain text: sent instead when Telegram refuses the HTML, so nothing is lost. */
export const plainOf = (html: string) =>
  html
    .replace(/<\/?(?:b|i|u|s|code|pre|blockquote)>/g, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&");

/**
 * The lines joined, cut at a whole line when the message is too long (every line closes its own
 * tags), with `more` as the last line. Telegram counts the text without tags, so the HTML length is
 * a safe upper bound.
 */
export function fitLines(lines: string[], max: number, more: string): string {
  const whole = lines.join("\n");
  if (whole.length <= max) return whole;
  const out: string[] = [];
  let used = more.length;
  for (const l of lines) {
    if (used + l.length + 1 > max) break;
    out.push(l);
    used += l.length + 1;
  }
  return [...out, more].join("\n");
}
