import { connection } from "next/server";
import { getDictionary, getLocale } from "@/i18n/server";
import { getCurrentUser } from "@/lib/authz";
import { mascotOf } from "@/server/mascot";
import { mascotUrgent } from "@/server/mascot-now";

// What the mascot has to say at once, on whatever page somebody is. After sign-in only, for the logins that
// have it and show it; asked about once a minute while the app is looked at (components/mascot/urgent.tsx).
const answer = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function GET() {
  await connection();
  const user = await getCurrentUser();
  if (!user) return answer({ urgent: null }, 401);
  if (!(await mascotOf(user.id)).on) return answer({ urgent: null });
  try {
    const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
    return answer({ urgent: await mascotUrgent({ user, locale, t, now: new Date() }) });
  } catch (err) {
    console.error("Mascot:", err instanceof Error ? err.name : "error");
    return answer({ urgent: null }, 500);
  }
}
