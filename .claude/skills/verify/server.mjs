// The test server on its own: the same database, port and build folder as `npm run test:e2e`.
import { spawn } from "node:child_process";
import { E2E_PORT, e2eEnv } from "../../../scripts/e2e-env.mjs";

const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "--port", String(E2E_PORT)], {
  stdio: "inherit",
  env: { ...process.env, ...e2eEnv() },
});
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill());
child.on("exit", (code) => process.exit(code ?? 0));
