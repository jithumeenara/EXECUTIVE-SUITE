// Which Better Auth endpoints are open over HTTP (src/app/api/auth/[...all]/route.ts). Pure.
// Only these; everything else (sign-up, email sign-in, password reset, user edits, name checks)
// answers 404. Account changes go through Server Actions that check the role and write the history.

/** Decoded, lower-case path with repeated slashes collapsed; null when the encoding is malformed. */
export function normalizeAuthPath(pathname: string): string | null {
  try {
    return decodeURIComponent(pathname).replace(/\\/g, "/").replace(/\/+/g, "/").replace(/\/$/, "").toLowerCase();
  } catch {
    return null;
  }
}

const OPEN_GET = new Set(["/api/auth/get-session"]);
const OPEN_POST = new Set(["/api/auth/sign-in/username", "/api/auth/sign-out", "/api/auth/two-factor/verify-totp", "/api/auth/two-factor/verify-backup-code"]);

export function isOpenAuthPath(method: "GET" | "POST", pathname: string): boolean {
  const p = normalizeAuthPath(pathname);
  if (p === null) return false;
  return (method === "GET" ? OPEN_GET : OPEN_POST).has(p);
}
