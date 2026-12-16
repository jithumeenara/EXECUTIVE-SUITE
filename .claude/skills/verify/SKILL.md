---
name: verify
description: Prove a change works by using Executive Suite like a real user. Runs the separate test server, opens the changed screens and the main flows at 360px and 1280px, in English and Malayalam, takes a screenshot of each step, reads the browser console and reports pass or fail per step. Use before saying a screen or flow change is done or fixed, and whenever asked "does it work?".
---

# Verify: show that it works

Unit tests check the pieces; a PA uses the whole page. "Done" for a screen or flow change means this
report, not only passing tests.

## 1. Start the test server

Use the e2e database and server, **never** the development data on port 3000: people enter that by
hand.

1. PostgreSQL must run (`npm run db:start`). After a new migration: `npm run db:e2e:migrate`. On a
   new day: `npm run db:e2e:seed`. Never `npm run db:seed` (that is the development database).
2. Start in the background: `node .claude/skills/verify/server.mjs`. It listens on
   http://localhost:3100. If the port is taken, a test run may be using it: wait, do not kill it.
3. If it does not start, that is a failed check: report the error and stop.

## 2. Sign in

Demo logins for `superadmin`, `admin`, `pa` and `executive` are in `.dev/demo-logins.json`. Read the
one you need from a script; never print a password or put it in a report. Pick the role that uses the
changed screen. For a permission change, also sign in as a role that must **not** get in. A staff
login is made on the person's page under Settings → Staff.

## 3. Walk through it like a person

With the `playwright-cli` skill, in its own browser session (`playwright-cli -s=verify open …`).
Never attach to the user's everyday browser.

1. Open the changed screen at **360 × 800**, then **1280 × 800**.
2. Click, type and save as a person would. Do not call functions directly.
3. Switch the language (EN | മ) and look at the changed screen again.
4. Open the main places the change could touch: Today, Schedule (open a programme), Travel (open a
   trip), Tasks, and the changed Settings page.
5. The expected result is what the request said, in the user's words.

## 4. Proof for every step

- A screenshot after each step, saved in `.playwright-cli/` (not in git).
- Read the console after each step (`playwright-cli console`). A red error fails the step, even when
  the page looks right.
- At 360px: nothing cut off, no sideways scroll, every button can be reached.
- Press a save button twice quickly: one record is made.
- A step passes only when the expected result was seen on the screen.

## 5. Clean up and report

Close the browser session and stop the server **you** started. Remove records you made through the
app where that is possible.

Report a table: step · pass/fail · screenshot · what was seen. Say which parts need a real phone
(keyboard, notch, tap feel); browser emulation does not prove those.

- Something failed: fix the cause, then run the whole check again.
- **3 failed rounds: stop.** Say what fails, what was tried and the likely cause.

## Never

- Never change a test, this file or another check to make it pass.
- Never use production or the development database.
- Never commit screenshots with personal data, or `*.auth-state.json`.
