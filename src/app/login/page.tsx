import { redirect } from "next/navigation";
import { Suspense } from "react";
import { InstallBar } from "@/components/install-app";
import { LanguageToggle } from "@/components/shell/language-toggle";
import { getCurrentUser } from "@/lib/authz";
import { getDictionary } from "@/i18n/server";
import { LoginForm } from "./login-form";

export const metadata = { title: "Sign in · Executive Suite" };

export default function LoginPage() {
  return (
    <main className="login-main">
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
    <>
      <div className="login-say">
        <div className="login-brand">
          <span className="login-mark" aria-hidden="true">
            ES
          </span>
          <h1>Executive Suite</h1>
        </div>
        <p className="login-motto">{t.login.motto}</p>
        <p className="login-note">{t.login.mottoNote}</p>
      </div>
      <section className="login-card" aria-labelledby="login-title">
        <div className="login-top">
          <div>
            <h2 id="login-title">{t.login.welcome}</h2>
            <p>{t.login.lead}</p>
          </div>
          <LanguageToggle />
        </div>
        <LoginForm />
        <InstallBar />
      </section>
    </>
  );
}
