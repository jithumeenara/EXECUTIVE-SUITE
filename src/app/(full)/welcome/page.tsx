import { io } from "next/cache";
import Link from "next/link";
import { redirect } from "next/navigation";
import { OwnPasswordForm } from "@/app/(tabs)/settings/password/form";
import { QuickForm } from "@/components/form";
import { signedIn } from "@/components/page-boundary";
import { TwoStepWizard, WhyTwoStep } from "@/components/two-step-wizard";
import { Note, PageHeader } from "@/components/ui/page";
import { getDictionary } from "@/i18n/server";
import type { CurrentUser } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { endWelcome } from "./actions";
import "@/app/system.css";
import "@/app/trip.css";

// The first sign-in with a password somebody else gave (owner, 30 Dec 2026): change it now, and make the
// account safer; both may wait. Also after a new password was set for them.
export default signedIn(async function WelcomePage({ searchParams, user }: PageProps<"/welcome"> & { user: CurrentUser }) {
  await io();
  const [t, sp, me] = await Promise.all([getDictionary(), searchParams, prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { asksFirst: true, passwordGiven: true, twoFactorEnabled: true } })]);
  if (!me.asksFirst) redirect("/");
  const w = t.welcome;
  const password = me.passwordGiven && sp.step !== "2";
  return (
    <>
      <PageHeader title={`${w.title}, ${user.name}`} />
      <div className="prog-page">
        <div className="prog-pad welcome">
          {password ? (
            <>
              <h2>{w.passwordAsk}</h2>
              <Note>{w.passwordWhy}</Note>
              <OwnPasswordForm />
              <Link href="/welcome?step=2" className="btn-big btn-sec">
                {w.later}
              </Link>
            </>
          ) : (
            <>
              {me.twoFactorEnabled ? null : (
                <>
                  <h2>{w.secureAsk}</h2>
                  <Note>{w.secureWhy}</Note>
                  <WhyTwoStep />
                </>
              )}
              <TwoStepWizard on={me.twoFactorEnabled} after="/welcome?step=2">
                <Note>{w.ready}</Note>
              </TwoStepWizard>
              <QuickForm action={endWelcome} values={{}} className={`btn-big ${me.twoFactorEnabled ? "btn-pri" : "btn-sec"}`}>
                {me.twoFactorEnabled ? w.toApp : w.later}
              </QuickForm>
              {me.twoFactorEnabled ? null : <Note>{w.laterNote}</Note>}
            </>
          )}
        </div>
      </div>
    </>
  );
});
