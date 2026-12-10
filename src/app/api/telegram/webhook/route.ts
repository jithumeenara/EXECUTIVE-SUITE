import { timingSafeEqual } from "node:crypto";
import { NextResponse, after, connection } from "next/server";
import { runActions } from "@/server/telegram/api";
import { handleUpdate } from "@/server/telegram/bot";
import { webhookSecret } from "@/server/telegram/webhook-secret";

// Telegram webhook (production, HTTPS). Telegram sends the secret we gave to setWebhook in the
// X-Telegram-Bot-Api-Secret-Token header; anything else is refused. The first reply is returned in
// the response body (Telegram runs it), the rest are sent after the response.
// Local development uses long polling instead (npm run worker).

const MAX_BODY = 100_000;

export async function POST(request: Request) {
  await connection();
  const given = Buffer.from(request.headers.get("x-telegram-bot-api-secret-token") ?? "");
  const expected = Buffer.from(webhookSecret());
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY) return NextResponse.json({ error: "Too large" }, { status: 413 });
  const text = await request.text();
  if (text.length > MAX_BODY) return NextResponse.json({ error: "Too large" }, { status: 413 });
  let update: unknown;
  try {
    update = JSON.parse(text);
  } catch {
    return NextResponse.json({});
  }
  const [first, ...rest] = await handleUpdate(update);
  if (rest.length > 0) after(() => runActions(rest));
  return NextResponse.json(first ? { method: first.method, ...first.params } : {}, { headers: { "Cache-Control": "no-store" } });
}
