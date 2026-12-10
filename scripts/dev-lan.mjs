#!/usr/bin/env node
// Development server reachable from phones and tablets on the same Wi-Fi.
//
//   npm run dev:lan
//
// Finds this computer's private network address (192.168.x.x, 10.x.x.x, 172.16-31.x.x) and
// starts `next dev` with that address allowed for Next.js dev requests and Better Auth sign-in.
// Use only on a trusted home/office network: anyone on it can reach the login page.
import { spawn } from "node:child_process";
import { networkInterfaces } from "node:os";

const PORT = process.env.PORT ?? "3000";
const isPrivate = (ip) => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);

const addresses = Object.values(networkInterfaces())
  .flat()
  .filter((a) => a && a.family === "IPv4" && !a.internal && isPrivate(a.address))
  .map((a) => a.address);

if (addresses.length === 0) {
  console.error("No private network address found. Connect to Wi-Fi, or use `npm run dev` for this computer only.");
  process.exit(1);
}

const origins = addresses.map((ip) => `http://${ip}:${PORT}`);
console.log("\nOpen on a phone or tablet on the same Wi-Fi:");
for (const o of origins) console.log(`  ${o}`);
console.log("On this computer: http://localhost:" + PORT);
console.log("If Windows asks, allow Node.js on Private networks only.\n");

const env = {
  ...process.env,
  DEV_ALLOWED_HOSTS: addresses.join(","),
  BETTER_AUTH_TRUSTED_ORIGINS: [process.env.BETTER_AUTH_TRUSTED_ORIGINS, ...origins].filter(Boolean).join(","),
};
const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "--hostname", "0.0.0.0", "--port", PORT], { stdio: "inherit", env });
child.on("exit", (code) => process.exit(code ?? 0));
