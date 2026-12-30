import type { Dictionary } from "@/i18n/dictionaries/en";
import { may, type Role } from "@/lib/roles";

// Nobody else learns that there is a Global Admin (owner, 25 Dec 2026). The words go to the browser
// with every page, so the ones of the Global Admin's own pages are left out for everybody else.

/** Whole parts that only the Global Admin's pages use in the browser. */
const PARTS = ["system", "history", "logins", "alertsPage", "privacy"] as const;
/** Single words of parts that everybody uses. */
const WORDS = {
  settings: ["gaOnly", "gaNote", "adminNote", "alerts", "alertsCount", "history", "historyNote", "privacy", "privacyNote"],
  security: ["twoStep", "twoStepNote", "twoStepIsOn", "setUp", "scan", "qr", "orType", "spare", "turnOn", "turnOff", "codeOrSpare", "guessed"],
  refusals: ["notGa", "twoStepOn", "twoStepOff", "botOk", "botNoWorker", "botElsewhere", "monthsAsk", "lookShort", "leaderReplace"],
  people: ["needsLogin", "needsLoginHint", "otherLogins", "deleteHintLogin", "offNoteLogin", "officeLeaderHint", "leaderReplace", "inChargeHere", "inChargeHereHint", "inChargeNow"],
  stay: ["inCharge", "inChargeHint", "inChargeNone"],
} as const;

/** For a login that may add logins: the words of a new login, and nothing about who gave that right. */
const NEW_LOGIN = { logins: ["one", "username", "usernameHint", "password", "passwordHint", "label", "labelNote", "labels", "create", "creating"], people: ["needsLogin", "needsLoginHint"] } as const;

const pick = (o: object, keys: readonly string[]) => Object.fromEntries(Object.entries(o).filter(([k]) => keys.includes(k)));
const without = (o: object, keys: readonly string[]) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));

/** The words that may go to this person's browser; `role` null: nobody has signed in. */
export function clientWords(t: Dictionary, role: Role | null, addsLogins = false): Dictionary {
  if (may(role, "accounts")) return t;
  const out = without(t, PARTS);
  for (const [part, keys] of Object.entries(WORDS)) out[part] = without(t[part as keyof Dictionary] as object, keys);
  if (role && addsLogins) {
    out.logins = pick(t.logins, NEW_LOGIN.logins);
    out.people = { ...(out.people as object), ...pick(t.people, NEW_LOGIN.people) };
  }
  return out as unknown as Dictionary;
}
