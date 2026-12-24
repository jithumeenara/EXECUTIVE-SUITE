import "server-only";
import { ALERT_KEYS, recipientsFor, type AlertKey, type Recipients } from "@/lib/alerts";
import { prisma } from "@/lib/db";

/** Who receives each alert: the Global Admin's choice, else the default. */
export async function allRecipients(): Promise<Record<AlertKey, Recipients>> {
  const rows = await prisma.alertRecipient.findMany();
  const saved = new Map(rows.map((r) => [r.alert, { executive: r.executive, pa: r.pa, along: r.along, driver: r.driver }]));
  return Object.fromEntries(ALERT_KEYS.map((k) => [k, recipientsFor(k, saved.get(k))])) as Record<AlertKey, Recipients>;
}
