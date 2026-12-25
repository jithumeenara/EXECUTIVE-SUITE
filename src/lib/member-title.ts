import type { Dictionary } from "@/i18n/dictionaries/en";
import { houseOf, type Post } from "./term";

/** The member as every page calls them: "Member of Parliament" after the post chosen in Settings, "Member" before that. */
export const titleOf = (t: Dictionary, member: { post: Post } | null): string => (member ? t.member.titles[houseOf(member.post)] : t.profile.executive);

/** The words with that title where the member is one of several to choose from (owner, 25 Dec 2026: never "Executive"). */
export function withTitle(t: Dictionary, member: { post: Post } | null): Dictionary {
  if (!member) return t;
  const executive = titleOf(t, member);
  return {
    ...t,
    me: { ...t.me, executive },
    profile: { ...t.profile, executive },
    logins: { ...t.logins, labels: { ...t.logins.labels, executive } },
    alertsPage: { ...t.alertsPage, audiences: { ...t.alertsPage.audiences, executive } },
  };
}
