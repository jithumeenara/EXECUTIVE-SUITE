import { ListBox, ListRow } from "@/components/ui/list-box";
import { SectionTitle } from "@/components/ui/page";
import type { Dictionary } from "@/i18n/dictionaries/en";
import { prisma } from "@/lib/db";
import { botName } from "@/server/telegram/settings";

/** What one's own login still lacks (owner, 30 Dec 2026): each line opens where it is done, and goes once it is. */
export async function SafetyCard({ t, userId }: { t: Dictionary; userId: string }) {
  const [me, linked, bot] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { passwordGiven: true, twoFactorEnabled: true } }),
    prisma.telegramLink.count({ where: { userId, refusedAt: null } }),
    botName(),
  ]);
  const w = t.safety;
  if (!me.passwordGiven && me.twoFactorEnabled && (linked || !bot)) return null;
  return (
    <>
      <SectionTitle icon="shield">{w.title}</SectionTitle>
      <ListBox small className="safety">
        {me.passwordGiven ? <ListRow href="/settings/password" icon="key" tone="yellow" title={w.password} note={w.passwordNote} /> : null}
        {me.twoFactorEnabled ? null : <ListRow href="/settings/security/two-step" icon="shield" tone="green" title={w.mfa} note={w.mfaNote} />}
        {linked || !bot ? null : <ListRow href="/settings/telegram" icon="bell" tone="blue" title={w.telegram} note={w.telegramNote} />}
      </ListBox>
    </>
  );
}
