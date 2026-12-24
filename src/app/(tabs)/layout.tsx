import { AppShell } from "@/components/shell/app-shell";

// Main pages: the bottom bar shows (side bar on a wide screen). Full-screen pages (day, programme,
// add form, trip) live in the (full) group and have no bar on the phone.
export default function TabsLayout({ children }: LayoutProps<"/">) {
  return <AppShell>{children}</AppShell>;
}
