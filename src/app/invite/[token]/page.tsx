import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { Alert, Skeleton } from "@/components/ui";
import { prisma } from "@/lib/db";
import { hashInviteToken, isInviteTokenShape } from "@/lib/invite-token";
import { ROLE_HINTS, ROLE_LABELS, ROLES, type Role } from "@/lib/permissions";
import { formatDateTime } from "@/lib/time";
import { AuthCard } from "@/app/login/auth-card";
import { AcceptForm } from "./accept-form";
import { ClearOfflineDay } from "@/components/offline-day";

export const metadata: Metadata = { title: "Accept invitation", referrer: "no-referrer" };

export default function InvitePage({ params }: PageProps<"/invite/[token]">) {
  return (
    <AuthCard title="Join Executive Suite" subtitle="Check your details, then choose a password.">
      <ClearOfflineDay />
      <Suspense fallback={<Skeleton className="h-48" />}>
        <Invite params={params} />
      </Suspense>
    </AuthCard>
  );
}

async function Invite({ params }: { params: PageProps<"/invite/[token]">["params"] }) {
  const { token } = await params;
  const inv = isInviteTokenShape(token) ? await prisma.invitation.findUnique({ where: { tokenHash: hashInviteToken(token) } }) : null;
  const valid = inv && !inv.acceptedAt && !inv.revokedAt && inv.expiresAt > new Date() && (ROLES as readonly string[]).includes(inv.role) && inv.role !== "superadmin";
  if (!valid) {
    return (
      <div className="space-y-4">
        <Alert tone="danger">This invitation link is not valid any more. Links work once, for 3 days. Ask your administrator for a new one.</Alert>
        <Link href="/login" className="block text-center text-sm font-semibold text-brand-700 hover:underline">
          Go to sign in
        </Link>
      </div>
    );
  }
  const role = inv.role as Role;
  return (
    <div className="space-y-4">
      <dl className="space-y-2 rounded-lg border border-line bg-canvas p-3 text-sm">
        <div className="flex justify-between gap-3"><dt className="text-muted">Name</dt><dd className="text-right font-semibold">{inv.name}</dd></div>
        <div className="flex justify-between gap-3"><dt className="text-muted">Email</dt><dd className="break-all text-right font-semibold">{inv.email}</dd></div>
        <div className="flex justify-between gap-3"><dt className="text-muted">Role</dt><dd className="text-right font-semibold">{ROLE_LABELS[role]}</dd></div>
      </dl>
      <p className="text-xs text-muted">
        {ROLE_HINTS[role]} Link valid until {formatDateTime(inv.expiresAt)}.
      </p>
      <AcceptForm token={token} />
    </div>
  );
}
