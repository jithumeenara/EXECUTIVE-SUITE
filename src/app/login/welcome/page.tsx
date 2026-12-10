import type { Metadata } from "next";
import { AuthCard } from "../auth-card";
import { LoginForm } from "../login-form";

export const metadata: Metadata = { title: "Account ready" };

export default function WelcomePage() {
  return (
    <AuthCard title="Your account is ready" subtitle="Sign in with your email and the password you just chose.">
      <LoginForm />
    </AuthCard>
  );
}
