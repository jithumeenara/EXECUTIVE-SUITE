import type { Metadata } from "next";
import { AuthCard } from "./auth-card";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <AuthCard title="Sign in" subtitle="Use the account your administrator created for you.">
      <LoginForm />
    </AuthCard>
  );
}
