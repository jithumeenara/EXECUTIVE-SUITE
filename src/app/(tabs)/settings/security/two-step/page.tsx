import { io } from "next/cache";
import { signedIn } from "@/components/page-boundary";
import { TwoStepWizard, WhyTwoStep } from "@/components/two-step-wizard";
import { BackLink, Note, PageBody, PageHeader } from "@/components/ui/page";
import { getDictionary } from "@/i18n/server";
import type { CurrentUser } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { TwoStepOff } from "../parts";
import "@/app/system.css";
import "@/app/trip.css";

// Two-step sign-in (MFA) for one's own login: what it is good for, and how, step by step.
export default signedIn(async function TwoStepPage({ user }: { user: CurrentUser }) {
  await io();
  const t = await getDictionary();
  const w = t.security;
  const { twoFactorEnabled: on } = await prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { twoFactorEnabled: true } });
  return (
    <>
      <PageHeader title={w.twoStep} leading={<BackLink href="/settings/security" label={t.common.back} />} />
      <PageBody>
        {on ? null : <WhyTwoStep />}
        <TwoStepWizard on={on} after="/settings/security">
          <Note>{w.twoStepIsOn}</Note>
          <TwoStepOff />
        </TwoStepWizard>
      </PageBody>
    </>
  );
});
