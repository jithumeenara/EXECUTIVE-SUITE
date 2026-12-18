// What the Global Administrator can configure (Settings → System configuration).
// Plain data, shared by the page, the form and the Server Action.
//
// General and Sign-in security take effect at once. The other sections only store values in the
// basic version: nothing here sends messages or calls a paid API. Telegram notifications,
// travel-time estimates and train/flight status come in later phases.
import { TWO_FACTOR_POLICIES } from "./two-factor-policy";

export type SettingKind = "text" | "secret" | "choice";

export interface SettingField {
  key: string;
  label: string;
  kind: SettingKind;
  hint?: string;
  max?: number;
  /** Optional format check for the value (applied after trimming). */
  pattern?: { regex: string; message: string };
  /** For kind "choice": allowed values. The first is the default (stored as no value). */
  options?: { value: string; label: string }[];
}

export interface SettingSection {
  id: string;
  title: string;
  description: string;
  /** Shown as a note: what the setting is used for today. */
  status: string;
  fields: SettingField[];
}

export const SETTING_SECTIONS: SettingSection[] = [
  {
    id: "general",
    title: "General",
    description: "Shown across the app.",
    status: "In use.",
    fields: [{ key: "org.name", label: "Organisation name", kind: "text", max: 80, hint: "Shown under “Executive Suite” in the menu. Leave empty for “Office Management”." }],
  },
  {
    id: "security",
    title: "Sign-in security",
    description: "Two-step verification: a 6-digit code from an authenticator app (Google Authenticator, Microsoft Authenticator) after the password.",
    status: "In use. People it covers must set it up at their next page view and cannot turn it off.",
    fields: [
      {
        key: "security.require2fa",
        label: "Require two-step verification for",
        kind: "choice",
        options: Object.entries(TWO_FACTOR_POLICIES).map(([value, p]) => ({ value, label: p.label })),
        hint: "Recommended: Administrators and PAs. Before switching on, make sure you have set it up yourself.",
      },
    ],
  },
  {
    id: "travel",
    title: "Travel",
    description: "When someone taps “Arrived” on a road journey, the app works out the average speed from the departure and arrival times and the distance.",
    status: "In use. A faster average sends an alert to Global Administrators, Admins (Lead PA) and the executive's PAs.",
    fields: [
      {
        key: "travel.speedAlertKmh",
        label: "Alert when the average speed is above (km/h)",
        kind: "text",
        max: 3,
        hint: "Leave empty for 70 km/h. An average is always lower than the top speed: stops and towns pull it down.",
        pattern: { regex: "^(3[0-9]|[4-9][0-9]|1[0-4][0-9]|150)$", message: "Enter a number from 30 to 150." },
      },
      { key: "travel.flightTransfer", label: "At the airport before a flight (minutes)", kind: "text", max: 3, hint: "Leave empty for 90. A leg that reaches the airport later is shown as too tight.", pattern: { regex: "^([3-9][0-9]|[12][0-9][0-9]|300)$", message: "Enter 30 to 300." } },
      { key: "travel.trainTransfer", label: "At the station before a train (minutes)", kind: "text", max: 3, hint: "Leave empty for 20.", pattern: { regex: "^([0-9]|[1-9][0-9]|1[01][0-9]|120)$", message: "Enter 0 to 120." } },
      { key: "programme.defaultMinutes", label: "Length of a new programme (minutes)", kind: "text", max: 3, hint: "Leave empty for 60. One of 30, 60, 90, 120, 180, 240.", pattern: { regex: "^(30|60|90|120|180|240)$", message: "Use 30, 60, 90, 120, 180 or 240." } },
      { key: "travel.defaultBuffer", label: "Buffer before each programme, for a new executive (minutes)", kind: "text", max: 3, hint: "Leave empty for 15. Each executive's own buffer is set on their profile.", pattern: { regex: "^([0-9]|[1-9][0-9]|1[01][0-9]|120)$", message: "Enter 0 to 120." } },
      { key: "escalation.minutes", label: "Tell the Lead PA when a programme is not marked started after (minutes)", kind: "text", max: 3, hint: "Leave empty for 30.", pattern: { regex: "^(1[0-9]|[2-9][0-9]|1[01][0-9]|120)$", message: "Enter 10 to 120." } },
      { key: "travel.stationEscalate", label: "Tell the Lead PA when nobody answers “Arrived at the station?” within (minutes)", kind: "text", max: 2, hint: "Leave empty for 10.", pattern: { regex: "^([5-9]|[1-5][0-9]|60)$", message: "Enter 5 to 60." } },
    ],
  },
  {
    id: "email",
    title: "Email (SMTP)",
    description: "Sends password-reset links and invitations, for example through your office mail server or Gmail with an app password.",
    status: "In use when filled in. Without it, people ask an administrator to reset their password, and invitation links are shared by hand.",
    fields: [
      { key: "smtp.host", label: "SMTP server", kind: "text", max: 120, hint: "For example smtp.gmail.com", pattern: { regex: "^[A-Za-z0-9.-]+\\.[A-Za-z]{2,}$", message: "Enter a server name such as smtp.example.com." } },
      { key: "smtp.port", label: "Port", kind: "text", max: 5, hint: "587 (STARTTLS) or 465 (TLS). Mail is never sent unencrypted.", pattern: { regex: "^(25|465|587|2525)$", message: "Use 587, 465, 2525 or 25." } },
      { key: "smtp.user", label: "Username", kind: "text", max: 200 },
      { key: "smtp.password", label: "Password or app password", kind: "secret", max: 200, hint: "Stored encrypted." },
      { key: "smtp.from", label: "From address", kind: "text", max: 200, hint: "For example Executive Suite <office@example.com>", pattern: { regex: "^[^\\r\\n<>]*<?[^\\s@<>]+@[^\\s@<>]+\\.[^\\s@<>]+>?$", message: "Enter an email address, optionally with a name." } },
    ],
  },
  {
    id: "telegram",
    title: "Telegram bot",
    description: "Bot created with @BotFather in Telegram. People ask it for a day's schedule, and alerts from the bell are forwarded to it.",
    status: "Runs with the worker (npm run worker) or, in production, a webhook (npm run telegram:webhook). People link their own chat in Settings → Telegram.",
    fields: [
      {
        key: "telegram.botUsername",
        label: "Bot username",
        kind: "text",
        max: 40,
        hint: "For example ExecutiveSuiteOfficeBot (Telegram bot names end in “bot”).",
        pattern: { regex: "^@?[A-Za-z][A-Za-z0-9_]{2,30}[Bb][Oo][Tt]$", message: "Enter the bot username, ending in “bot”." },
      },
      {
        key: "telegram.botToken",
        label: "Bot token",
        kind: "secret",
        max: 100,
        hint: "From @BotFather. Stored encrypted and never shown again.",
        pattern: { regex: "^[0-9]{5,15}:[A-Za-z0-9_-]{30,60}$", message: "That does not look like a bot token (numbers:letters)." },
      },
    ],
  },
  {
    id: "reminders",
    title: "Reminders",
    description: "Sent by the worker (npm run worker). Morning schedule, end-of-day summary and the start/finish questions go to Telegram; the reminder before departure goes to the bell (and on to Telegram). Staff linked to Telegram get the days they go along and the trips they drive.",
    status: "In use when the worker runs. Reminders never change a programme.",
    fields: [
      {
        key: "reminders.morning",
        label: "Morning schedule at",
        kind: "text",
        max: 5,
        hint: "24-hour India time, e.g. 06:30. Leave empty for 06:30; type off to stop it.",
        pattern: { regex: "^(off|([01][0-9]|2[0-3]):[0-5][0-9])$", message: "Enter a time like 06:30, or off." },
      },
      {
        key: "reminders.evening",
        label: "End-of-day summary at",
        kind: "text",
        max: 5,
        hint: "Leave empty for 21:00; type off to stop it. Goes to office staff and executives. Staff who go along get tomorrow's day at the same time.",
        pattern: { regex: "^(off|([01][0-9]|2[0-3]):[0-5][0-9])$", message: "Enter a time like 21:00, or off." },
      },
      {
        key: "reminders.departureLead",
        label: "Remind before departure (minutes)",
        kind: "text",
        max: 3,
        hint: "Leave empty for 30 minutes; 5 to 180, or off. Goes to the executive and their PAs; the driver gets the trip with Departed and Arrived buttons.",
        pattern: { regex: "^(off|[5-9]|[1-9][0-9]|1[0-7][0-9]|180)$", message: "Enter 5 to 180, or off." },
      },
    ],
  },
  {
    id: "maps",
    title: "Google Maps Platform",
    description: "Find a place by its name, take the km and time between two programmes, and show a map on programme and trip pages. Google is asked only when somebody taps for it.",
    status: "Optional. Each day the app stops before Google's free amount for the month can run out. Without the keys, or switched off, everything is typed by hand, and the links to Google Maps still work.",
    fields: [
      {
        key: "maps.enabled",
        label: "Use Google",
        kind: "choice",
        options: [
          { value: "on", label: "On" },
          { value: "off", label: "Off" },
        ],
        hint: "On works only when the keys are saved. Off stops every call to Google at once and keeps the keys; places and km are then typed by hand.",
      },
      {
        key: "maps.apiKey",
        label: "Server key",
        kind: "secret",
        max: 200,
        hint: "For Places API (New) and Routes API only. Stored encrypted; never sent to browsers.",
        pattern: { regex: "^[A-Za-z0-9_.-]{20,200}$", message: "That does not look like a Google API key." },
      },
      {
        key: "maps.embedKey",
        label: "Map key",
        kind: "secret",
        max: 200,
        hint: "Another key, for Maps Embed API only, limited to this app's web address. The browsers of signed-in people use it to show the map.",
        pattern: { regex: "^[A-Za-z0-9_.-]{20,200}$", message: "That does not look like a Google API key." },
      },
      { key: "maps.dailyLimit", label: "Most look-ups a day, of each kind", kind: "text", max: 3, hint: "0 to 300; 0 stops Google completely. Empty = 300, which stays inside Google's free amount all month. At this number the app stops asking until the next day.", pattern: { regex: "^([0-9]|[1-9][0-9]|[12][0-9][0-9]|300)$", message: "Enter 0 to 300." } },
    ],
  },
  {
    id: "train",
    title: "Train status API",
    description: "Live running status for train legs.",
    status: "Phase 4. Not used yet: train details are entered by hand. Nothing is sent to a provider.",
    fields: [
      { key: "train.provider", label: "Provider name", kind: "text", max: 80, hint: "Check the provider's terms allow commercial use before buying a plan." },
      { key: "train.apiKey", label: "API key", kind: "secret", max: 200, hint: "Stored encrypted." },
    ],
  },
  {
    id: "flight",
    title: "Flight status API",
    description: "Live status for flight legs.",
    status: "Phase 4. Not used yet: flight details are entered by hand. Nothing is sent to a provider.",
    fields: [
      { key: "flight.provider", label: "Provider name", kind: "text", max: 80, hint: "Check the provider's terms allow commercial use before buying a plan." },
      { key: "flight.apiKey", label: "API key", kind: "secret", max: 200, hint: "Stored encrypted." },
    ],
  },
];

export const SETTING_FIELDS: Record<string, SettingField> = Object.fromEntries(SETTING_SECTIONS.flatMap((s) => s.fields.map((f) => [f.key, f])));

/** What the page may know about a setting. Secret values never leave the server. */
export interface SettingView {
  set: boolean;
  value?: string;
  updatedAt?: string;
  updatedBy?: string | null;
}
