# Project overrides to the Web Interface Guidelines

These win wherever they disagree with `web-interface-guidelines.md`.

## Already handled for the whole app: do NOT flag per file

- **Focus:** `:focus-visible` gives every element a 2px red outline (`src/app/globals.css`). Fields
  (`src/components/form.tsx`) use a red border and ring instead. Flag only a control that removes
  the outline without its own replacement.
- **Field zoom on iPhone:** fields are 16px on touch screens (`globals.css`).
- **Page behind a popup** does not scroll (`html:has(dialog[open])`). Popups are the native
  `<dialog>` (`src/components/dialog.tsx`): focus, Esc and the blocked page behind come with it.
- **Saving state:** `SubmitButton` inside `ActionForm` is disabled and says "Saving…" while the
  server works; server errors appear in the form and under the field.

## NOT handled for the whole app: DO flag

- **Reduced motion:** there is no global rule. Every `transform` transition needs
  `motion-reduce:transform-none`, and `animate-pulse`/`animate-spin` a `motion-reduce:` variant.
- A plain `<form action={…}>` (use `LockForm`, `QuickActionForm` or `ActionForm`; sign-out is the one
  exception), or any other button that is not disabled while the server works.
- Touch targets under 44px on touch screens (`pointer-coarse:min-h-[44px]`; `h-11` alone is 41px on
  a phone, because the root size is 93.75% there).

## Changed rules

- **Sentence case**, not Title Case, for headings, buttons and labels.
- **No dark mode.** The app is light only: skip the dark mode rules.
- **Dates and times** go through `src/lib/time.ts` and `src/i18n/dates.ts` (IST, both languages),
  not a bare `Intl` call in a component. Money goes through the paise helpers.
- **URL reflects state:** needed for filters, search, pages and the chosen day. Not for popups.
- **Virtualise long lists:** flag only lists that can grow without limit and have no paging.
- **Placeholders** end with `…` only when they are a prompt, not when they show an example value.

## Project rules to add to every review

- Every visible word comes from both dictionaries (`src/i18n/dictionaries/en.ts`, `ml.ts`) on pages
  already moved to them. New text typed straight into a component is a finding.
- Malayalam is longer and taller: no fixed width or height on labels, no `whitespace-nowrap` on long
  text without `truncate` and another way to read it, no letter spacing on Malayalam.
- Colours, radius and shadow only from the tokens in `globals.css`. A hex value or a Tailwind palette
  colour (`bg-red-500`) in a component is a finding.
- Use `src/components/ui.tsx`, `form.tsx` and `dialog.tsx` before writing a new button, card or form.
- Empty lists show `EmptyState` or a plain line, never a blank area or a crash on `[0]`.
- A failed action shows a short message near the button. A `catch` that shows nothing is a finding.
- Phone numbers, licence numbers and notes are shown only where the role may see them. A staff login
  page (`src/app/(app)/_staff/*`) reads only from `src/server/staff-view.ts`.
- One idea per screen: a second primary button, or text that repeats what the screen shows, is a
  finding.
- No sideways scroll at 360px.
