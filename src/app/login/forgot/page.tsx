import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { Alert, Skeleton } from "@/components/ui";
import { emailConfigured } from "@/server/mailer";
import { AuthCard } from "../auth-card";
import { ForgotForm } from "./forgot-form";

export const metadata: Metadata = { title: "Forgot password" };

export default function ForgotPasswordPage() {
  return (
    <AuthCard title="Forgot password" subtitle="We will email you a link to choose a new password. The link works once, for 30 minutes.">
      <Suspense fallback={<Skeleton className="h-32" />}>
        <Body />
      </Suspense>
      <p className="mt-4 text-center text-sm">
        <Link href="/login" className="font-semibold text-brand-700 hover:underline">
          Back to sign in
        </Link>
      </p>
    </AuthCard>
  );
}

async function Body() {
  await connection();
  const canEmail = (await emailConfigured()) || process.env.NODE_ENV !== "production";
  if (!canEmail) {
    return <Alert tone="info">Email is not set up for this office yet. Ask your administrator to reset your password.</Alert>;
  }
  return <ForgotForm />;
}
