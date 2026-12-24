import { Suspense, type ReactNode } from "react";
import { requireUser, type CurrentUser } from "@/lib/authz";
import type { Power } from "@/lib/roles";

/**
 * Every page reads request-time things (the language cookie, today's IST date, data), so its
 * content sits in its own <Suspense>: a move from page to page starts at once, and the bar and
 * layout stay while the page streams in. Use: `export default suspended(async function X() {…})`.
 */
export function suspended<P extends object>(Content: (props: P) => Promise<ReactNode>) {
  return function Page(props: P) {
    return (
      <Suspense fallback={<div className="page-head" aria-hidden="true" style={{ height: 61 }} />}>
        <Content {...props} />
      </Suspense>
    );
  };
}

/**
 * A page for signed-in logins: the same as `suspended`, and the login is checked inside (visitors go
 * to /login; a Global Admin page given `power` is "not found" for everybody else).
 */
export function signedIn<P extends object>(Content: (props: P & { user: CurrentUser }) => Promise<ReactNode>, power?: Power) {
  return suspended(async (props: P) => {
    const user = await requireUser(power);
    return <Content {...props} user={user} />;
  });
}
