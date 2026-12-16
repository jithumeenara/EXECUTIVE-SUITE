# Design

How the app looks and behaves **today**, taken from the code (16 Dec 2026). Tokens live in
`src/app/globals.css`, components in `src/components/ui.tsx`, `form.tsx` and `dialog.tsx`. When the
code changes, change this file too. Where a design skill disagrees, this file wins.

## Idea

A calm tool that a PA and a driver can use on a phone without learning it. Light surfaces, dark
text, one red. One idea per screen. What matters now comes first; the rest is one tap away. Nothing
is shown only because there is room for it. A page that has become busy is rebuilt, not patched, and
the shared template may change too.

## Colours

| Token | Value | Use |
|---|---|---|
| `canvas` | `#f6f7f9` | page background, hover of quiet buttons |
| `surface` | `#ffffff` | cards, bars, fields, popups |
| `line` / `line-strong` | `#e6e8ec` / `#d5d9e0` | card edges and dividers / field and button edges |
| `ink` / `ink-soft` | `#1f2329` / `#3a4048` | text / labels and icons |
| `muted` | `#5b6472` | second line, hints |
| `brand-50` `100` `200` | `#fdf2f4` `#fbe4e8` `#f6c4cd` | chosen item, soft danger, focus ring |
| `brand-500` `600` `700` | `#dc2f45` `#c8102e` `#a30d25` | accent / main button, "now", focus / hover, red text |
| `success-50` / `600` | `#ecf7f1` / `#1e7b4f` | confirmed, done |
| `warning-50` / `600` | `#fdf5e7` / `#8f5400` | on the way, needs care |
| `info-50` / `600` | `#edf3f9` / `#2e5c8a` | planned, information |
| `fill` / `fill-strong` / `done` | `#c8102e` / `#a30d25` / `#1e7b4f` | solid red (and its hover) and green behind white text, the same in both themes |

Red is for the one main action, "now" and danger. Colour never carries the meaning alone: there is
always a word or an icon. No hex values or Tailwind palette colours in components.

**Themes:** System (follows the device, the default), Light and Dark, chosen in Settings and kept on
that device. The values above are the light theme. The dark theme gives the same names other values in
`globals.css` (`:root[data-theme="dark"]`): 50 to 200 become deep tints, 600 and 700 light text. So:

- White text goes only on `fill`, `fill-strong` or `done`, never on `brand-600` or `ink` (those are
  light in dark). On `ink` use `text-surface`.
- No `dark:` classes and no fixed colours; a new colour gets a value in both themes, and its pair goes
  into `tests/unit/theme.test.ts` (4.5:1).
- Printed pages are always light.

## Type

- Inter; Malayalam letters in Anek Malayalam. With മ chosen the whole page is Anek Malayalam and
  letter spacing is 0.
- The root size is 16px, and 15px (93.75%) under 640px. Sizes are in rem, so phones get everything a
  little smaller. Fields stay 16px.
- Page title `text-2xl` bold (`1.75rem` from 640px) · popup title `text-lg` bold · card title
  `text-base` semibold · normal and button text `text-sm` · badges, hints and bottom bar `text-xs`.
- Times, counts and money use `tabular-nums`.
- Weights: 400 text, 500 values, 600 labels and buttons, 700 titles.

## Spacing and layout

- 4px grid. Page padding 16px, 24px from 640px, 32px from 1024px; content up to `max-w-7xl`, forms
  `max-w-2xl` or `3xl`.
- Cards: 16px inside (20px from 640px), radius 16px (`rounded-card`), thin line plus `shadow-card`.
  Buttons `rounded-xl`, fields and alerts `rounded-lg`, badges and chips `rounded-full`, popups
  `rounded-2xl`.
- Breakpoints in use: 640px (`sm`) and 1024px (`lg`, side bar appears). Check 360, 390, 820, 1180,
  1280 and 1440px.

## Components

| Component | Notes |
|---|---|
| `buttonClass`, `ButtonLink`, `SubmitButton` | `primary` red, `secondary` white with edge, `ghost`, `danger` white with red text. `md` 44px, `sm` 36px; both at least 44px on touch. One primary button per screen |
| `AddButton` | round + on phones, button with its label from 640px; in `PageHeader add` |
| `PageHeader` | title, short description, back link, add button |
| `Card`, `CardHeader`, `CardBody` | the only surface |
| `Badge` | tones neutral, info, success, warning, danger, brand (from `src/lib/labels.ts`) |
| `Alert` | one short message; danger is read out at once |
| `EmptyState` | dashed box: what is empty and what to do |
| `Chips` | filters, scroll sideways on phones |
| `Detail` | label and value |
| `ActionForm` + `TextField`, `TextAreaField`, `SelectField`, `FormActions` | label above, hint or error below, values kept after an error |
| `FormFold` | a part of a long form that is not needed every time: one row with what is in it, opened with a tap; it opens by itself when the server refuses one of its fields. Only what is always needed stays open |
| `QuickActionForm` | one-tap status buttons; a refusal shows under the button |
| `DialogButton` | native `<dialog>`: from the bottom on phones, 32rem in the middle from 640px |
| `DaySheet` | one day: date, one green, amber or red line, then the list. Call buttons are the icon alone under 640px |
| `DayPeopleRow` | who goes along that day: names in one quiet row above the list, the popup (`PeopleEditor`) to tick people, whole day or from/until |
| `StatusCard` | a programme's status: the badge says what it is now; one line with the next step in red, at most one more step, and "More" for the rest. Cancelling is last in the popup, red text only, never a solid red button beside the main one |
| `CallButton`, `WhatsAppButton` | every Call button is the soft green one with a filled handset; WhatsApp is the quiet white button with the official logo, never redrawn or recoloured (its own green `#25D366` is the one fixed colour allowed, inside `WhatsAppLogo`) |
| `AlertBar` | every alert of a page in one line: one small badge with the number of red and amber ones, then the most serious one cut to the line; a tap shows all with what to do. Never stack alert boxes |
| `ConfirmDay`, `ConfirmBadge` | "Confirm this day" under the day list, and the badge beside the date (confirmed, or changed since) |
| `GapEditor` | in the travel row between two programmes: km, hours and tea break in one popup |
| `Skeleton` | while loading |

Icons are lucide, 16 to 22px, hidden from screen readers when text is beside them. A button with only
an icon has an `aria-label`.

## Button states

- **Hover:** darker red, or `canvas` behind quiet buttons.
- **Press:** scale 0.97, 150ms ease-out; no movement with reduced motion.
- **Focus:** 2px red outline, 2px away. Fields: red edge and a soft ring.
- **Working:** the whole form locks on the first tap: disabled, 60% opacity, "Saving…" on
  `SubmitButton`, a small spinner on one-tap buttons. Every form is an `ActionForm`, `QuickActionForm`
  or `LockForm` (`src/components/form.tsx`); never a plain `<form action>`.
- **Disabled:** 60% opacity, no press movement.

## Motion

Only `transform`, colour and edge transitions of 150ms. No motion library, no entrance animation, no
page transitions; loading uses a quiet pulse. Popups open at once.

One exception, asked for by the office: the icons in the badge of `AlertBar` (`.alert-shake` in
`globals.css`) shake for about half a second every 2.8 seconds, so they are noticed. No glow. Only
`transform` moves, and they stand still when the device asks for less motion. Nothing else moves by
itself.

## Phone rules

- Under 1024px: top bar (logo, language, bell, account) and bottom bar with Today · Schedule ·
  Travel · Tasks · More. From 1024px: side bar with the same places, and the rest under "More".
- Touch targets at least 44px; `pointer-coarse:min-h-[44px]`, because rem is smaller on phones.
- Bars keep clear of the notch and home bar (`env(safe-area-inset-*)`, `.pb-safe-nav`).
- No sideways scroll at 360px. Wide tables become cards.
- Opening a popup with touch does not open the keyboard.

## Words

- English and Malayalam, the same keys in both dictionaries. Short, plain, one idea per line.
- Sentence case. Buttons say what they do ("Give login", "Cancel trip"). No technical words.
- Errors say what is wrong and what to do next.
- All alerts of a page share one line (`AlertBar`); details open on a tap. The time between two
  programmes is one line too (`GapRow`). Printed sheets have no taps: everything is written out
  (`IssueSheet`).
- Dates and times in IST, money in ₹ with Indian grouping (₹1,23,456.50).
- A screen never shows a user name's hidden address, an internal id or a raw status code.
