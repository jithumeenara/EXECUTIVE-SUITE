"use client";

import { createAuthClient } from "better-auth/react";
import { usernameClient } from "better-auth/client/plugins";

// Only sign-in is done from the browser; everything else goes through Server Actions.
export const authClient = createAuthClient({ plugins: [usernameClient()] });
