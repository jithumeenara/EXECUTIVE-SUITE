import { NextResponse, connection } from "next/server";
import { prisma } from "@/lib/db";

// Used by the deploy script and uptime monitor. Reveals nothing but "ok"/"error".
export async function GET() {
  await connection(); // always run at request time, never at build
  try {
    await prisma.$queryRaw`SELECT 1`;
    return NextResponse.json({ status: "ok" }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ status: "error" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
