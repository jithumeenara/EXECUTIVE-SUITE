import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    // The e2e test server's build (scripts/e2e-env.mjs) and any other build folder.
    ".next-e2e/**",
    ".next-build/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Test output (Playwright report and traces, generated).
    "playwright-report/**",
    "test-results/**",
    "src/generated/**",
  ]),
]);

export default eslintConfig;
