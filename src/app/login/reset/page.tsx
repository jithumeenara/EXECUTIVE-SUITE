import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui";
import { AuthCard } from "../auth-card";
import { ResetForm } from "./reset-form";

export const metadata: Metadata = { title: "Choose a new password" };

export default function ResetPasswordPage() {
  return (
    <AuthCard title="Choose a new password" subtitle="At least 12 characters. You will be signed out on every device.">
      <Suspense fallback={<Skeleton className="h-40" />}>
        <ResetForm />
      </Suspense>
    </AuthCard>
  );
}
