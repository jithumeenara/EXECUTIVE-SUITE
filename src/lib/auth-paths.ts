// Path checks for the Better Auth route handler (src/app/api/auth/[...all]/route.ts).

/** Decoded, lower-case path with repeated slashes collapsed; null when the encoding is malformed. */
export function normalizeAuthPath(pathname: string): string | null {
  try {
    return decodeURIComponent(pathname).replace(/\\/g, "/").replace(/\/+/g, "/").replace(/\/$/, "").toLowerCase();
  } catch {
    return null;
  }
}

// Better Auth's admin plugin endpoints (/api/auth/admin/*) are closed to HTTP requests.
// Its role checks are flat (any admin role may set any role or impersonate), so account
// management only happens through our Server Actions, which enforce
// Global Admin > Admin (Lead PA) > PA / Executive.
export function isAdminPluginPath(pathname: string): boolean {
  const p = normalizeAuthPath(pathname);
  return p === null || /^\/api\/auth\/admin(\/|$)/.test(p);
}

/**
 * Changing one's own name or picture over HTTP: closed. Names are shown in the audit log and belong
 * to the office; Settings → Profile goes through its own Server Action (src/app/(app)/settings/actions.ts).
 */
export function isSelfEditPath(pathname: string): boolean {
  return normalizeAuthPath(pathname) === "/api/auth/update-user";
}

/** Turning two-step verification off, which is refused when the organisation requires it. */
export function isTwoFactorDisablePath(pathname: string): boolean {
  return normalizeAuthPath(pathname) === "/api/auth/two-factor/disable";
}

// Endpoints that change the signed-in account. They are checked against a fresh session (not the
// 60-second cookie cache), so a deleted, blocked or signed-out-everywhere account cannot use them.
const ACCOUNT_CHANGE_PATHS = new Set([
  "/api/auth/update-user",
  "/api/auth/change-password",
  "/api/auth/change-email",
  "/api/auth/delete-user",
  "/api/auth/revoke-sessions",
  "/api/auth/revoke-other-sessions",
  "/api/auth/revoke-session",
  "/api/auth/two-factor/enable",
  "/api/auth/two-factor/disable",
  "/api/auth/two-factor/generate-backup-codes",
  "/api/auth/two-factor/get-totp-uri",
]);

export function isAccountChangePath(pathname: string): boolean {
  const p = normalizeAuthPath(pathname);
  return p !== null && ACCOUNT_CHANGE_PATHS.has(p);
}
