import type { Metadata } from "next";
import { AuthCard } from "./auth-card";
import { LoginForm } from "./login-form";
import { ClearOfflineDay } from "@/components/offline-day";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <AuthCard title="Sign in" subtitle="Use the account your administrator created for you.">
      <ClearOfflineDay />
      <LoginForm />
    </AuthCard>
  );
}
