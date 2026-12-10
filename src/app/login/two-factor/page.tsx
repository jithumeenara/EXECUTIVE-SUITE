import type { Metadata } from "next";
import { AuthCard } from "../auth-card";
import { TwoFactorForm } from "./two-factor-form";

export const metadata: Metadata = { title: "Verify sign-in" };

export default function TwoFactorPage() {
  return (
    <AuthCard title="Two-step verification" subtitle="Enter the 6-digit code from your authenticator app.">
      <TwoFactorForm />
    </AuthCard>
  );
}
