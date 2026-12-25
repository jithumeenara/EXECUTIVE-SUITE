import { Tabs } from "@/components/ui/tabs";
import type { Dictionary } from "@/i18n/dictionaries/en";

/** The first letters of a name, shown until there is a photo. */
export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => Array.from(w)[0] ?? "")
    .join("")
    .toUpperCase();

/** പ്രൊഫൈൽ holds two: the executive's and that of the person signed in (DECISIONS 25). */
export function ProfileTabs({ t, current }: { t: Dictionary; current: "member" | "me" }) {
  return (
    <Tabs
      label={t.more.profile}
      current={current}
      tabs={[
        { key: "member", label: t.profile.executive, href: "/profile" },
        { key: "me", label: t.profile.mine, href: "/profile/me" },
      ]}
    />
  );
}
