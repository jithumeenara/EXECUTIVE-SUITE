import { Building2, CalendarDays, CheckSquare, ChartColumn, House, IdCard, Layers, Mail, MapPinned, Settings, Wallet, Ellipsis } from "lucide-react";
import type { NavKey } from "./nav-items";

const ICONS = {
  home: House,
  calendar: CalendarDays,
  programmes: Layers,
  invitations: Mail,
  travel: MapPinned,
  tasks: CheckSquare,
  venues: Building2,
  finance: Wallet,
  reports: ChartColumn,
  staff: IdCard,
  settings: Settings,
  more: Ellipsis,
} as const;

export function NavIcon({ name, className }: { name: NavKey | "more"; className?: string }) {
  const Icon = ICONS[name];
  return <Icon className={className ?? "size-5"} aria-hidden="true" strokeWidth={1.9} />;
}
