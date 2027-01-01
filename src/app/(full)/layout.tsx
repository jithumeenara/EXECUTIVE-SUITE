import { AppShell } from "@/components/shell/app-shell";

// Full-screen pages: the calendar day, the programme page, the programme form and the trip page.
// The bottom bar stands there too, except on forms (nav-items.ts, noBar): home is one tap away from everywhere.
export default function FullLayout({ children }: LayoutProps<"/">) {
  return <AppShell full>{children}</AppShell>;
}
