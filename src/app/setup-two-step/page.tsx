import { loginLabel } from "@/lib/login-name";
import { LockForm } from "@/components/form";
import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Skeleton } from "@/components/ui";
import { EVERYONE, requireUser } from "@/lib/authz";
import { signOutAction } from "@/app/actions/auth";
import { AuthCard } from "@/app/login/auth-card";
import { TwoFactorSettings } from "@/app/(app)/settings/security-forms";

export const metadata: Metadata = { title: "Set up two-step verification" };

// Shown when the Global Administrator requires two-step verification for this person's role
// and they have not turned it on yet. Every other page and action sends them here.
export default function SetupTwoStepPage() {
  return (
    <AuthCard title="Set up two-step verification" subtitle="Your organisation requires a code from an authenticator app each time you sign in.">
      <Suspense fallback={<Skeleton className="h-40" />}>
        <Setup />
      </Suspense>
    </AuthCard>
  );
}

async function Setup() {
  const user = await requireUser(EVERYONE, { allowTwoFactorSetup: true });
  if (!user.mustSetUpTwoFactor) redirect("/");
  return (
    <div className="space-y-4">
      <p className="text-sm text-ink-soft">
        Install <strong>Google Authenticator</strong> or <strong>Microsoft Authenticator</strong> on your phone, then follow the steps. Signed in as {loginLabel(user.email)}.
      </p>
      <TwoFactorSettings enabled={false} required doneHref="/" />
      <LockForm action={signOutAction} className="border-t border-line pt-3 text-center">
        <button type="submit" className="text-sm font-semibold text-muted hover:text-ink">
          Sign out
        </button>
      </LockForm>
    </div>
  );
}
