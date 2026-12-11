import type { Metadata } from "next";
import { AuthCard } from "./auth-card";
import { LoginForm } from "./login-form";
import { ClearOfflineDay } from "@/components/offline-day";
import { getDictionary } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).login.title };
}

export default async function LoginPage() {
  const t = await getDictionary();
  return (
    <AuthCard title={t.login.title} subtitle={t.login.subtitle}>
      <ClearOfflineDay />
      <LoginForm />
    </AuthCard>
  );
}
