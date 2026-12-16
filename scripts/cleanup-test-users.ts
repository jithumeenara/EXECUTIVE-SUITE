// Deletes the accounts the end-to-end tests made (email e2e-…@test.local, or staff user name e2e-…), the same way an
// administrator deletes an account in the app (src/server/accounts.ts): sign-in data removed, the
// name kept for the history. Run: npm run test:cleanup (also run after every e2e run).
// Development and test databases only: it refuses to run with NODE_ENV=production.
import "dotenv/config";
import { prisma } from "@/lib/db";
import { deleteAccount } from "@/server/accounts";

async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("Not in production.");
  // Only a database on this machine (the dev or test database), never a remote one.
  const host = (() => {
    try {
      const u = new URL(process.env.DATABASE_URL ?? "");
      // pg also reads ?host= and similar options, which hostname does not show: refuse any.
      return u.search === "" ? u.hostname : "";
    } catch {
      return "";
    }
  })();
  if (!["localhost", "127.0.0.1", "::1", "[::1]"].includes(host)) throw new Error(`Refusing to clean up a database on "${host || "unknown host"}": local databases only.`);
  const actor = await prisma.user.findFirst({ where: { role: "superadmin", deletedAt: null }, orderBy: { createdAt: "asc" }, select: { id: true, name: true, role: true } });
  if (!actor) throw new Error("No Global Administrator to record the clean-up under.");
  const users = await prisma.user.findMany({
    where: { deletedAt: null, email: { startsWith: "e2e-" }, OR: [{ email: { endsWith: "@test.local" } }, { email: { endsWith: "@staff.invalid" } }] },
    select: { id: true, name: true, role: true },
  });
  let done = 0;
  for (const u of users) {
    if (u.id === actor.id) continue;
    // A Global Administrator is not counted against a limit; the actor here is one.
    await prisma.$transaction((tx) => deleteAccount(tx, { id: actor.id, name: actor.name, role: "superadmin" }, u));
    done++;
  }
  // Invitations the tests made and nobody accepted.
  const inv = await prisma.invitation.updateMany({ where: { email: { startsWith: "e2e-", endsWith: "@test.local" }, acceptedAt: null, revokedAt: null }, data: { revokedAt: new Date() } });
  console.log(`Deleted ${done} test account(s); cancelled ${inv.count} test invitation(s).`);
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
