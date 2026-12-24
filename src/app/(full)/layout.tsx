import { AppShell } from "@/components/shell/app-shell";

// Full-screen pages: the calendar day, the programme page, the programme form and the trip page.
// No bottom bar on the phone (REBUILD.md 3); the side bar stays on a wide screen.
export default function FullLayout({ children }: LayoutProps<"/">) {
  return <AppShell full>{children}</AppShell>;
}
