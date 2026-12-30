# Update 12 (asked 30 Dec 2026)

Decisions 121 to 126 in `DECISIONS.md` say what it does. Three migrations, all additive:
`20270126090000_first_sign_in`, `20270127090000_vehicle_offices_photos`, `20270128090000_adds_member_login`.

- First sign-in (`/welcome`), two-step sign-in with its steps for every login, devices with a popup after signing in,
  "Your account" on the dashboard, mail ID as user name, phone and mail checks.
- The right to add the login of the MP or MLA, given by the Global Admin.
- Vehicles: offices and photo; a photo through the ride link; "+" on the tickets page; link icon on Add programme.
- Travel: marks on a flight or train are asked only when they can be true; the driver's own live location is found;
  who fetches them is told when nobody is arranged.

Security review 30 Dec 2026: nothing critical or high, six low findings, all fixed with tests.
