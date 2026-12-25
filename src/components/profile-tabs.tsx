import { getMember } from "@/server/member";
import { titleOf } from "@/lib/member-title";
import { Tabs } from "@/components/ui/tabs";
import type { Dictionary } from "@/i18n/dictionaries/en";

/** പ്രൊഫൈൽ holds two: the member's, under the post chosen in Settings, and that of the person signed in (DECISIONS 25). */
export async function ProfileTabs({ t, current }: { t: Dictionary; current: "member" | "me" }) {
  return (
    <Tabs
      label={t.more.profile}
      current={current}
      tabs={[
        { key: "member", label: titleOf(t, await getMember()), href: "/profile" },
        { key: "me", label: t.profile.mine, href: "/profile/me" },
      ]}
    />
  );
}
