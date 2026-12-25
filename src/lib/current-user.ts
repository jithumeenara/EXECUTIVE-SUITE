import type { Role } from "@/lib/roles";

// Apart from authz.ts, which needs a web request: the worker uses these too.

export interface CurrentUser {
  id: string;
  name: string;
  username: string;
  role: Role;
  locale: string;
}

/** The login as the actor of a history entry. */
export const actorOf = (user: CurrentUser) => ({ kind: "user" as const, id: user.id, name: user.name });
