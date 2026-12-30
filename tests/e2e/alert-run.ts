// One round of the worker for the tests: `npx tsx --conditions=react-server tests/e2e/alert-run.ts`
// with the steps as JSON in E2E_STEPS. Runs only beside the played Telegram (fake-google.mjs), which
// refuses to load on any database but the test one.
import "dotenv/config";
import { prisma } from "@/lib/db";
import { runAlertJobs } from "@/server/alert-jobs";
import { showAnswers } from "@/server/alert-send";
import { refreshAlerts } from "@/server/alerts";
import { roadTo } from "@/server/breaks";
import { botToken, getUpdates } from "@/server/telegram/api";
import { handleUpdate } from "@/server/telegram/bot";

type Step = { do: "refresh" | "jobs"; at?: string } | { do: "answers" } | { do: "poll" } | { do: "road"; id: string } | { do: "updates"; list: unknown[]; together?: boolean };

async function main() {
  if (!process.env.E2E_TELEGRAM_DIR || !/\/executive_suite_mp2_e2e$/.test(process.env.DATABASE_URL ?? "")) throw new Error("only for the e2e test database");
  const token = await botToken();
  const out: unknown[] = [];
  for (const s of JSON.parse(process.env.E2E_STEPS ?? "[]") as Step[]) {
    if (s.do === "refresh") out.push(await refreshAlerts(s.at ? new Date(s.at) : new Date()));
    if (s.do === "jobs") out.push(await runAlertJobs(token, s.at ? new Date(s.at) : new Date()));
    if (s.do === "road") out.push(await roadTo(s.id));
    if (s.do === "answers") out.push(await showAnswers(token!));
    if (s.do === "poll") out.push({ got: (await getUpdates(token!, 0, 0)).length });
    if (s.do === "updates") {
      if (s.together) await Promise.all(s.list.map((u) => handleUpdate(u, token!)));
      else for (const u of s.list) await handleUpdate(u, token!);
    }
  }
  console.log(`RESULT ${JSON.stringify(out)}`);
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
