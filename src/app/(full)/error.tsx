"use client";

import { PageError } from "@/components/page-error";

export default function Failed({ retry }: { error: unknown; retry: () => void }) {
  return <PageError retry={retry} />;
}
