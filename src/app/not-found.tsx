import { Suspense } from "react";
import Link from "next/link";
import { buttonClass } from "@/components/ui";
import { getDictionary } from "@/i18n/server";
import { en } from "@/i18n/dictionaries/en";

// The words follow the language cookie. Reading it must wait behind Suspense (Cache Components),
// so the English page shows first and is replaced at once.
export default function NotFound() {
  return (
    <Suspense fallback={<NotFoundView t={en.errors} />}>
      <Chosen />
    </Suspense>
  );
}

async function Chosen() {
  return <NotFoundView t={(await getDictionary()).errors} />;
}

function NotFoundView({ t }: { t: typeof en.errors }) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-3 px-4 text-center">
      <p className="text-sm font-semibold text-brand-700">404</p>
      <h1 className="text-2xl font-bold">{t.notFoundTitle}</h1>
      <p className="text-muted">{t.notFoundText}</p>
      <Link href="/" className={buttonClass("primary")}>
        {t.dashboard}
      </Link>
    </main>
  );
}
