import { BellRing, CheckCheck, IdCard, MessageCircle, ScrollText, ShieldCheck, SlidersHorizontal, UserRound, Users, UserSquare2 } from "lucide-react";
import type { SettingsKey } from "./settings-items";

const ICONS = { profile: UserRound, security: ShieldCheck, telegram: MessageCircle, alerts: BellRing, approvals: CheckCheck, users: Users, staff: IdCard, executives: UserSquare2, audit: ScrollText, system: SlidersHorizontal } satisfies Record<SettingsKey, unknown>;

export function SettingsIcon({ name, className = "size-5" }: { name: SettingsKey; className?: string }) {
  const Icon = ICONS[name];
  return <Icon className={className} aria-hidden="true" strokeWidth={1.9} />;
}
