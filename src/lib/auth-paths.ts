// Better Auth's admin plugin endpoints (/api/auth/admin/*) are closed to HTTP requests.
// Its role checks are flat (any admin role may set any role or impersonate), so account
// management only happens through our Server Actions, which enforce
// Global Admin > Admin (Lead PA) > PA / Executive.
export function isAdminPluginPath(pathname: string): boolean {
  let p: string;
  try {
    p = decodeURIComponent(pathname);
  } catch {
    return true; // malformed encoding: refuse
  }
  p = p.replace(/\\/g, "/").replace(/\/+/g, "/").toLowerCase();
  return /^\/api\/auth\/admin(\/|$)/.test(p);
}
