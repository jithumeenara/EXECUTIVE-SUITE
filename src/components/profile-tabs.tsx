import { Tabs } from "@/components/ui/tabs";
import type { Dictionary } from "@/i18n/dictionaries/en";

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
