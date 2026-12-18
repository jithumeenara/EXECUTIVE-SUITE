// The first account of a new installation: the one Global Administrator, who then invites the others.
//   npm run first-admin -- "Full name" name@example.org
// Only while there is none. The password is shown once, here; it is to be changed after signing in.
import "dotenv/config";
import { randomBytes, randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";

async function main() {
  const input = z.object({ name: z.string().trim().min(2).max(120), email: z.email().trim().toLowerCase().max(200) }).safeParse({ name: process.argv[2], email: process.argv[3] });
  if (!input.success || input.data.email.endsWith(".invalid")) throw new Error('Use: npm run first-admin -- "Full name" name@example.org');
  const { name, email } = input.data;
  const password = randomBytes(15).toString("base64url");
  const hash = await hashPassword(password);
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('first-admin', 0))`;
    if ((await tx.user.count({ where: { role: "superadmin" } })) > 0) throw new Error("There is a Global Administrator already. Others are invited in the app: Settings → Users.");
    const id = randomUUID();
    await tx.user.create({ data: { id, name, email, emailVerified: true, role: "superadmin", accounts: { create: { id: randomUUID(), accountId: id, providerId: "credential", password: hash } } } });
    await audit(tx, { actorId: null, action: "user.create", entityType: "user", entityId: id, summary: `First account: Global Administrator ${name}` });
  });
  console.log(`\nSign in with ${email}\nPassword (shown only now): ${password}\n\nThen: change it under Settings → Sign-in and security, and turn on two-step verification.`);
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
