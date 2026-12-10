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

/** Turning two-step verification off, which is refused when the organisation requires it. */
export function isTwoFactorDisablePath(pathname: string): boolean {
  return normalizeAuthPath(pathname) === "/api/auth/two-factor/disable";
}
