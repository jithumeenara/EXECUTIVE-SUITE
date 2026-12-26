import "server-only";
import { sendAlerts, showAnswers } from "@/server/alert-send";
import { addDeliveries, refreshAlerts } from "@/server/alerts";
import { endTemporary } from "@/server/people";
import { attendArrived } from "@/server/trip-marks";
import { forgetPhones } from "@/server/privacy";
import { pushAlerts } from "@/server/push";

/** Everything the worker does for the alerts each minute. Each part runs on its own. */
export async function runAlertJobs(token: string | null, now = new Date()): Promise<{ done: Record<string, number>; errors: string[] }> {
  const done: Record<string, number> = {};
  const errors: string[] = [];
  const part = async (name: string, job: () => Promise<Record<string, number>>) => {
    try {
      Object.assign(done, await job());
    } catch (err) {
      errors.push(`${name}: ${err instanceof Error ? err.message : String(err)}`.slice(0, 300));
    }
  };
  await part("temporary", async () => ({ ended: await endTemporary(now) }));
  await part("privacy", async () => ({ forgotten: await forgetPhones(now) }));
  await part("attended", async () => ({ attended: await attendArrived(now) }));
  await part("alerts", () => refreshAlerts(now));
  await part("people", async () => (await addDeliveries(now), {}));
  // Side by side: when one of the two is slow or cannot be reached, the other does not wait for it.
  await Promise.all([
    part("push", async () => ({ pushed: await pushAlerts(now) })),
    (async () => {
      if (!token) return;
      await part("answers", async () => ({ changed: await showAnswers(token) }));
      await part("telegram", async () => ({ ...(await sendAlerts(token, now)) }));
    })(),
  ]);
  return { done, errors };
}
