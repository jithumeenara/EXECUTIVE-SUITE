import { FilterChips } from "@/components/ui/chips";
import type { Dictionary } from "@/i18n/dictionaries/en";

export type SettingsMenu = "office" | "funds" | "people" | "mine" | "admin";

/** The main menus of Settings in one row, on each of them: a tap or a finger goes to the next. */
export function SettingsMenus({ t, current, ga }: { t: Dictionary; current: SettingsMenu; ga: boolean }) {
  const s = t.settings;
  return (
    <FilterChips
      label={s.title}
      current={current}
      chips={[
        { key: "office", label: s.member, href: "/settings?tab=office" },
        { key: "funds", label: s.tabFunds, href: "/settings?tab=funds" },
        { key: "people", label: s.people, href: "/settings/people" },
        { key: "mine", label: s.mine, href: "/settings?tab=mine" },
        ...(ga ? [{ key: "admin", label: s.gaOnly, href: "/settings?tab=admin" }] : []),
      ]}
    />
  );
}
