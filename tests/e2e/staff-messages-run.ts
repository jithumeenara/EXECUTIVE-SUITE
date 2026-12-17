// Runs the worker's staff messages once at a chosen time and prints what would have been sent.
// Telegram is never called: fetch is replaced. Works only on the e2e database.
//   tsx --conditions=react-server tests/e2e/staff-messages-run.ts <ISO time> [--gone | --offline]
import { E2E_DB, assertLocal } from "../../scripts/e2e-env.mjs";

async function main() {
  if (assertLocal(process.env.DATABASE_URL ?? "").pathname !== `/${E2E_DB}`) throw new Error("Only the e2e database");
  const sent: { chat: string; text: string; buttons: unknown }[] = [];
  const gone = process.argv.includes("--gone");
  let calls = 0;
  globalThis.fetch = async (url, init) => {
    if (!String(url).startsWith("https://api.telegram.org/")) throw new Error("No other address may be called");
    calls++;
    if (process.argv.includes("--offline")) throw new TypeError("fetch failed");
    const body = JSON.parse(String(init?.body));
    if (gone) return new Response(JSON.stringify({ ok: false, error_code: 403, description: "Forbidden: bot was blocked by the user" }), { status: 403 });
    sent.push({ chat: body.chat_id, text: body.text, buttons: body.reply_markup?.inline_keyboard ?? [] });
    return new Response(JSON.stringify({ ok: true, result: {} }));
  };
  const { runStaffMessages } = await import("@/server/staff-messages");
  const { prisma } = await import("@/lib/db");
  const result = await runStaffMessages("0:e2e", new Date(process.argv[2]));
  await prisma.$disconnect();
  console.log(`RESULT ${JSON.stringify({ result, sent, calls })}`);
}
main().catch((err) => {
  console.error(err);
  process.exit(1);
});
