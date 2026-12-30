import { may, type Role } from "@/lib/roles";

// Apart from authz.ts, which needs a web request: the worker uses these too.

export interface CurrentUser {
  id: string;
  name: string;
  username: string;
  role: Role;
  locale: string;
  /** Ticked on their login by the Global Admin (DECISIONS 117). Left out = no. */
  addsPeople?: boolean;
  addsLogins?: boolean;
}

/** May put a new person on the list. Changing the ones that are there is everybody's. */
export const mayAddPeople = (user: CurrentUser) => may(user.role, "accounts") || user.addsPeople === true;
/** May make a login for somebody. Its password, switching off and deleting stay with the Global Admin. */
export const mayAddLogins = (user: CurrentUser) => may(user.role, "accounts") || user.addsLogins === true;

/** The login as the actor of a history entry. */
export const actorOf = (user: CurrentUser) => ({ kind: "user" as const, id: user.id, name: user.name });
