# Design

The MP / MLA edition. How a screen looks is decided by the prototypes in `docs/rebuild/prototypes/`
(open them at 390 px); behaviour by `docs/rebuild/REBUILD.md` and `docs/rebuild/DECISIONS.md`.
This file says how the app carries the prototypes over. Where they disagree, the prototype wins.

## Rules

- White, charcoal and one red. Colour is for status, and a status always has its sign too. The other
  uses (DECISIONS 26, 27, 33): the light square of an icon (groups a section), light blue second
  buttons and choices (`--btn`), the light green call button.
- Simple and small: little on each screen, details after a tap. Settings rows and the parts of the
  programme page start with an `IconTile`; elsewhere do not add cards, icons or headings.
- A long page is put into parts with `Panels` (tabs in place) before anything is made smaller.
- A clash or something left empty in a programme form is a `Popup`, closed with OK. A file is chosen
  with `FilePick`.
- Font: Anek Malayalam for every word, English included (`--font-ml`). Body 16 px / 1.5; small text
  13 px at least; 12 px only for the bottom bar labels, map labels, counts and the time in a chat bubble.
- Everything that can be tapped is at least 44 × 44 px. Respect the safe areas (`env(safe-area-inset-*)`).
- Malayalam is checked first: long words wrap, never cut (except a place name on one card line).
- Every word is in both dictionaries (`src/i18n/dictionaries/en.ts`, `ml.ts`). English is the default.

## Tokens (`src/app/globals.css`)

Taken as they are from the `:root` blocks of `app.html`, light and dark through `light-dark()`;
`data-theme` on `<html>` (`src/lib/theme.ts`) can fix one. `--bg`, `--soft`, `--ink`, `--mute`,
`--line`, `--red` (text), `--fill` (solid red behind white text), and for each status a main colour,
a tint and an ink on the tint:

| Status | Class | Main / tint / ink | Sign |
|---|---|---|---|
| upcoming | `st-next` | `--next` / `--nextT` / `--nextI` (yellow) | clock |
| attended | `st-done` | `--done` / `--doneT` / `--doneI` (green) | tick |
| over, not marked | `st-ask` | `--ask` / `--askT` / `--askI` (orange) | ! |
| not attended / cancelled | `st-no` | `--no` / `--noT` / `--noI` (red) | cross |
| postponed | `st-put` | `--put` / `--putT` / `--putI` (violet) | arrow + new date |

A status class sets `--t`, `--k`, `--c` for everything inside it. Also `--del`/`--delI` (Delhi mark)
and the map colours `--sea`, `--land`, `--road`, `--blue`.

## Parts (`src/components/ui/`, styles in `src/app/ui.css`)

| Part | Component | Prototype |
|---|---|---|
| Page header (quiet, line below; photo or back on the left) | `PageHeader`, `BackLink` | `.hd.ph` |
| Page body, section title, empty line, note | `PageBody`, `SectionTitle`, `Empty`, `Note` | `.sb`, `h2.s`, `.nil`, `.note` |
| Tinted card, large (now / next) | `NowCard` | `.nw` |
| Tinted card that asks for an answer | `AskCard` | `.rq` |
| One tinted line (next programme under the month) | `LineCard` | `.nx` |
| Day timeline and the date-grouped list (very light status colour, DECISIONS 16) | `Timeline`, `TimelineItem`, `DateHead` | `.tl .e .cd`, `#ll`, `.dh` |
| Box of rows | `ListBox`, `ListRow` | `.box .row`, `.aw` |
| Filter chips (scroll sideways, links) | `FilterChips` | `.ch` |
| Tabs (red line under the chosen one, links) | `Tabs` | `.seg` |
| Bottom sheet (native dialog) | `Sheet` | `#sheet` |
| Round add button | `AddButton` | `.fab` |
| Big buttons | `.btn-big .btn-pri / .btn-sec` | `.big .pri / .sec` |
| Main menu | `MainNav` (`src/components/shell/`) | `#bar` |

- **Main menu:** ഇന്ന് · കലണ്ടർ · പരിപാടികൾ · ഫണ്ട് · കൂടുതൽ. Bottom bar on the phone, 62 px plus the
  safe area; a tinted marker slides under the place opened and its icon lifts briefly (off with reduced
  motion). Tablet (640–1023 px): one column, at most 720 px. Desktop (from 1024 px): a 264 px side bar
  (office name on top, the four places, കൂടുതൽ's five pages listed directly, language at the foot), a
  work area up to 1120 px, the add button as a labelled button at the top right, lists at most
  760 px, and two parts side by side from 1180 px with `.split` (`data-tab-off` hides the other tab's
  part on smaller screens; `.split-tabs` hides the tabs there). Hover only with a mouse.
  Pages under കൂടുതൽ mark കൂടുതൽ. The bar shows on the main pages (route group `(tabs)`) and not on
  the full-screen day, programme, invitation and add form.
- **Language switch** EN | മ: on കൂടുതൽ under the list and at the foot of the side bar.
- Each page's content is wrapped by `suspended()` (`src/components/page-boundary.tsx`), so moving
  between pages starts at once. Today's date is read after `await io()`.
- Pressing anything scales it to 0.97.

## Motion: few places, short

Page change (short slide, bars stay still) · tapped programme grows into its page · Kerala / Delhi
icon when the place changes · map opens from the place name, green markers drop in · the green
tick draws itself on "attended". Each under half a second, once. With Reduce motion nothing moves.
CSS only; no animation library and no React `ViewTransition` (DECISIONS 22). Also: the bottom sheet's
slide up, the message popup, and icons and rows coming in once on ഇന്ന് and in settings (DECISIONS 26).

## Checks for every screen

A picture at 390 × 844 in light and dark beside the matching file in `docs/rebuild/screens/`; no
sideways scroll at 360, 390 and 412 px; no tap target under 44 px; no console errors.
