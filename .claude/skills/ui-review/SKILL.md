---
name: ui-review
description: Review Executive Suite screens and components (React/TSX, CSS) against a pinned copy of the Web Interface Guidelines plus this project's design and bug rules, and report findings as file:line. Use when asked to review a UI, check accessibility, audit design or UX, or before finishing any change to a screen.
argument-hint: <file-or-pattern>
---

# UI review

Checks UI files against two rule sets, both stored in this folder. Nothing is fetched when it runs.

1. `rules/web-interface-guidelines.md`: Vercel's Web Interface Guidelines, pinned copy (MIT, see
   `rules/LICENSE-web-interface-guidelines`). Use its **Rules** and **Output Format** sections;
   ignore its frontmatter and the `$ARGUMENTS` line.
2. `rules/project-overrides.md`: this app's changes and additions. **Where the two disagree, the
   overrides win.** Read it first.

Also read `DESIGN.md` (repo root) and the "Bug rules" in `AGENTS.md`.

## Steps

1. Take the files or pattern given. If none, take the changed UI files: `git diff --name-only HEAD`
   plus untracked `*.tsx` and `*.css`. If there are none either, ask which files.
2. Read the overrides, then the Rules section of the guidelines, then `DESIGN.md`.
3. Read each file fully and check it against every rule.
4. Report in the guidelines' output format: grouped by file, `file:line - finding`, terse, `✓ pass`
   for a clean file, no preamble. Paths from the repo root.
5. After the list, one line for each finding you are unsure about, with the reason. Do not pad.

This reads code only. How a screen really looks is checked with the `verify` skill.

## Fixing

Only when asked. Smallest change per finding, then `npm run typecheck`, `npm run lint` and
`npm test`, then look at the screen (`verify`).

## Updating the pinned rules

Upstream: https://github.com/vercel-labs/web-interface-guidelines (`command.md`), commit
`4ecfb9fb8d1d3b7009674869b3aaee2f904042e1`, sha256
`d246b026f4f29b5823a9cc857f9edf3d2507002e055e32040cadeaf3b38e0234` (checked 16 Dec 2026).
To update: read the whole diff first, then replace the file and change the commit and hash here.
