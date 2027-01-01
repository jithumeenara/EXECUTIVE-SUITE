import { connection } from "next/server";
import { isUuid } from "@/lib/ids";
import { isMaker, isMp3, keepLine, LARGEST, takeLine } from "@/server/voice-lines";

// For the voice maker (voice-maker/) alone: POST takes the next line, PUT ?id= sends its recording. The key from System
// configuration is the only way in; a signed-in browser has no part here. Without it nothing is said, not even why.

const NO = (status: number) => new Response(null, { status, headers: { "Cache-Control": "no-store" } });

async function maker(request: Request): Promise<Response | null> {
  await connection();
  return (await isMaker(request.headers.get("authorization"))) ? null : NO(404);
}

export async function POST(request: Request) {
  const no = await maker(request);
  if (no) return no;
  const line = await takeLine(new Date());
  return line ? Response.json(line, { headers: { "Cache-Control": "no-store" } }) : NO(204);
}

export async function PUT(request: Request) {
  const no = await maker(request);
  if (no) return no;
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!isUuid(id)) return NO(404);
  // Read piece by piece: the length a request tells of itself may be wrong.
  const parts: Uint8Array[] = [];
  let size = 0;
  for (const reader = request.body?.getReader(); reader; ) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > LARGEST) {
      await reader.cancel().catch(() => undefined);
      return NO(413);
    }
    parts.push(value);
  }
  const audio = new Uint8Array(size);
  let at = 0;
  for (const p of parts) {
    audio.set(p, at);
    at += p.length;
  }
  if (!isMp3(audio)) return NO(415);
  return NO((await keepLine(id, audio, new Date())) ? 201 : 409);
}
