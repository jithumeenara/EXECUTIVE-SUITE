import Link from "next/link";
import { buttonClass } from "@/components/ui";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-3 px-4 text-center">
      <p className="text-sm font-semibold text-brand-700">404</p>
      <h1 className="text-2xl font-bold">Page not found</h1>
      <p className="text-muted">It may have been deleted, or you may not have access to it.</p>
      <Link href="/" className={buttonClass("primary")}>
        Go to dashboard
      </Link>
    </main>
  );
}
