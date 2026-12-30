# Update 11 (owner, 30 Dec 2026)

## A. Add a person
Asked once: name, phone, photo, designation, whose staff, "drives a vehicle" (licence only then), office, "only for a few
days" (one last day, for the login too), office leader and "in charge here" (Global Admin only), "needs a login" (user name,
password, alerts). In charge of several offices: on each office's own page. The member's own row, when there is one, shows only
phone, photo and "This is the Executive".

## B. Who may add
`user.addsPeople`, `user.addsLogins`; `mayAddPeople` / `mayAddLogins` (`src/lib/current-user.ts`), checked in `savePerson` and
`addPersonLogin`; set by `setRights` (audit `login.rights`), on the login's part of a person's page. The words for a new login
go only to a browser whose login may add one, without a word about who gave the right (`src/lib/client-words.ts`).

## C. The Executive's page (`/settings/member`)
Name, post, how they are addressed (chosen), other position, constituency or state, term; below it the photo and, for the
Global Admin, the login (`addMemberLogin`). When the member stands in the people's list under the same name, the login is that
row's. When they have a login there already, one tap makes it theirs. `renameMember` keeps the login and the row on the
member's name.

## D. Attended, and the calendar
`isThere` (`src/lib/programme-rules.ts`): DECISIONS 119. Calendar: DECISIONS 120.

## Database
`20270125090000_who_may_add`: user `addsPeople` (true once for the office logins there were), `addsLogins`. Safe to run twice.
