import { redirect } from "next/navigation";
import { Suspense } from "react";
import { LanguageToggle } from "@/components/shell/language-toggle";
import { getCurrentUser } from "@/lib/authz";
import { getDictionary } from "@/i18n/server";
import { LoginForm } from "./login-form";

export const metadata = { title: "Sign in · Executive Suite" };

export default function LoginPage() {
  return (
    <main className="login-page">
      <Suspense fallback={null}>
        <Login />
      </Suspense>
    </main>
  );
}

async function Login() {
  if (await getCurrentUser()) redirect("/");
  const t = await getDictionary();
  return (
    <div className="login-card">
      <div className="login-top">
        <LanguageToggle />
      </div>
      <div className="login-brand">
        <span className="brand-mark" aria-hidden="true">
          ES
        </span>
        <div>
          <h1>Executive Suite</h1>
          <p>{t.login.lead}</p>
        </div>
      </div>
      <LoginForm />
    </div>
  );
}
