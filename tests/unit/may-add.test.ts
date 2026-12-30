import { describe, expect, it } from "vitest";
import { mayAddLogins, mayAddMemberLogin, mayAddPeople, type CurrentUser } from "@/lib/current-user";
import { clientWords } from "@/lib/client-words";
import { en } from "@/i18n/dictionaries/en";
import { ml } from "@/i18n/dictionaries/ml";

// Who may add people and who may add logins is ticked on each login by the Global Admin (owner, 30 Dec 2026).
const user = (v: Partial<CurrentUser>): CurrentUser => ({ id: "u", name: "U", username: "u", role: "office", locale: "en", ...v });

describe("who may add", () => {
  it("an office login: only what was ticked for it, each on its own", () => {
    expect([mayAddPeople(user({})), mayAddLogins(user({}))]).toEqual([false, false]);
    expect([mayAddPeople(user({ addsPeople: true })), mayAddLogins(user({ addsPeople: true }))]).toEqual([true, false]);
    expect([mayAddPeople(user({ addsLogins: true })), mayAddLogins(user({ addsLogins: true }))]).toEqual([false, true]);
  });
  it("the member's login has a tick of its own", () => {
    expect([mayAddMemberLogin(user({ addsPeople: true, addsLogins: true })), mayAddMemberLogin(user({ addsMember: true })), mayAddLogins(user({ addsMember: true })), mayAddMemberLogin(user({ role: "superadmin" }))]).toEqual([false, true, false, true]);
  });
  it("the Global Admin: always both", () => {
    const ga = user({ role: "superadmin" });
    expect([mayAddPeople(ga), mayAddLogins(ga)]).toEqual([true, true]);
  });
  for (const t of [en, ml])
    it("whoever may add logins gets the words for it, and no trace of who gave the right", () => {
      const w = clientWords(t, "office", true);
      expect([w.logins.username, w.people.needsLogin]).toEqual([t.logins.username, t.people.needsLogin]);
      expect([w.logins.rights, w.logins.mayAddPeople, w.logins.mayAddLogins, w.logins.ga]).toEqual([undefined, undefined, undefined, undefined]);
      expect(JSON.stringify(w)).not.toMatch(/global|superadmin|"ga"|ഗ്ലോബൽ|അഡ്മിൻ/i);
      expect(clientWords(t, "office").logins).toBeUndefined();
    });
});
