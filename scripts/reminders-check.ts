// Dry run of the timed reminders: prints what the worker would send at a given time, and whether
// each one was already sent. Sends nothing and writes nothing.
//
//   npm run reminders:check                         (now)
//   npm run reminders:check -- --at "2026-12-11 06:35"   (IST)
//   add --text to see the whole day sheets and trip messages of staff
import "dotenv/config";
import { previewReminders } from "@/server/reminders";
import { previewStaffMessages } from "@/server/staff-messages";
import { previewStationQuestions } from "@/server/station-questions";
import { previewAtRisk, previewEscalationsAndTasks } from "@/server/schedule-alerts";
import { previewMissedFunctions } from "@/server/missed-functions";
import { prisma } from "@/lib/db";

function parseAt(argv: string[]): Date {
  const i = argv.indexOf("--at");
  if (i === -1) return new Date();
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})$/.exec(argv[i + 1] ?? "");
  if (!m) {
    console.error('Use --at "YYYY-MM-DD HH:MM" (IST).');
    process.exit(2);
  }
  return new Date(`${m[1]}T${m[2]}:00+05:30`);
}

async function main() {
  const at = parseAt(process.argv.slice(2));
  const { settings, due } = await previewReminders(at);
  console.log(`Reminders due at ${at.toISOString()} (settings: morning ${settings.morning}, evening ${settings.evening}, leave-by ${settings.departureLead} min)`);
  if (due.length === 0) console.log("Nothing is due.");
  for (const r of due) {
    const to = "userName" in r ? r.userName : `${r.userIds.length} user(s)`;
    const first = ("text" in r ? r.text : r.title).split("\n")[0];
    console.log(`- ${r.kind.padEnd(9)} → ${to}${r.alreadySent ? " (already sent)" : ""}: ${first}`);
  }
  const full = process.argv.includes("--text");
  for (const r of await previewStaffMessages(at)) {
    const state = r.alreadySent ? " (already sent)" : r.waits ? " (after a few quiet minutes)" : "";
    console.log(`- ${r.kind.padEnd(9)} → ${r.name}${state}: ${full ? `\n${r.text.replace(/^/gm, "    ")}` : r.text.split("\n")[0]}`);
  }
  for (const r of await previewStationQuestions(at)) {
    console.log(`- station   → ${r.to.join(", ") || "nobody on Telegram"}: ${full ? `\n${r.text.replace(/^/gm, "    ")}` : r.text.split("\n").slice(1, 2).join("")}`);
  }
  for (const r of await previewAtRisk(at)) {
    console.log(`- at-risk   → ${r.executive}${r.alreadySent ? " (already sent)" : ""}: May be late: ${r.title}, ${r.text}`);
  }
  for (const r of [...(await previewEscalationsAndTasks(at)), ...(await previewMissedFunctions(at))]) {
    console.log(`- ${r.kind.padEnd(9)} →${r.alreadySent ? " (already sent)" : ""} ${r.text}`);
  }
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
