"use client";

import { createAuthClient } from "better-auth/react";
import { twoFactorClient } from "better-auth/client/plugins";

// User management is not done from the browser: it goes through Server Actions in
// src/app/(app)/settings/actions.ts, which enforce the role hierarchy.
export const authClient = createAuthClient({
  plugins: [
    twoFactorClient({
      onTwoFactorRedirect() {
        // Full navigation on purpose: the 2FA page must load with the pending-2FA cookie.
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination
        window.location.href = "/login/two-factor" + window.location.search;
      },
    }),
  ],
});
