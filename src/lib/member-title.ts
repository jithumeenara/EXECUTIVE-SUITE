import type { Dictionary } from "@/i18n/dictionaries/en";
import { houseOf, type Post } from "./term";

/** The member as every page calls them: MP or MLA after the post chosen in Settings (owner, 30 Dec 2026), "Member" before that. */
export const titleOf = (t: Dictionary, member: { post: Post } | null): string => (member ? t.member.titles[houseOf(member.post)] : t.profile.executive);

/** "Executive" and "the member" with their endings; the longer ones first. The app's own name stays. */
const WORDS: readonly [RegExp, string][] = [
  [/Executive(?! Suite)/g, "{x}"],
  [/\bthe member\b/g, "the {x}"],
  [/എക്സിക്യൂട്ടീവിന്റേതാക്കുക/g, "{x}-യുടേതാക്കുക"],
  [/(എക്സിക്യൂട്ടീവിന്റെ|(?<!പാർലമെന്റ് |നിയമസഭാ )അംഗത്തിന്റെ)/g, "{x}-യുടെ"],
  [/എക്സിക്യൂട്ടീവിനെ/g, "{x}-യെ"],
  [/അംഗത്തിനും/g, "{x}-ക്കും"],
  [/അംഗത്തിന്(?!റ)/g, "{x}-ക്ക്"],
  [/എക്സിക്യൂട്ടീവും/g, "{x}-യും"],
  [/എക്സിക്യൂട്ടീവ്/g, "{x}"],
];
const said = (v: string, x: string) => WORDS.reduce((s, [from, to]) => s.replace(from, to.replace("{x}", x)), v);
const walk = <T>(v: T, x: string): T => {
  if (typeof v === "string") return said(v, x) as T;
  if (Array.isArray(v)) return v.map((i) => walk(i, x)) as T;
  return v && typeof v === "object" ? (Object.fromEntries(Object.entries(v).map(([k, i]) => [k, walk(i, x)])) as T) : v;
};

/** The words once the member is added: "Executive" is not said any more, but MP or MLA. */
export function withTitle(t: Dictionary, member: { post: Post } | null): Dictionary {
  if (!member) return t;
  const executive = titleOf(t, member);
  const w = walk(t, executive);
  return {
    ...w,
    me: { ...w.me, executive },
    profile: { ...w.profile, executive },
    logins: { ...w.logins, labels: { ...w.logins.labels, executive } },
    alertsPage: { ...w.alertsPage, audiences: { ...w.alertsPage.audiences, executive } },
  };
}
