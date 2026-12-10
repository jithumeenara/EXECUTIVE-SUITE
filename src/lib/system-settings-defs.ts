// What the Global Administrator can configure (Settings → System configuration).
// Plain data, shared by the page, the form and the Server Action.
//
// The basic version only stores these values. Nothing here sends messages or calls a paid API:
// Telegram notifications, travel-time estimates and train/flight status come in later phases.

export type SettingKind = "text" | "secret";

export interface SettingField {
  key: string;
  label: string;
  kind: SettingKind;
  hint?: string;
  max?: number;
  /** Optional format check for the value (applied after trimming). */
  pattern?: { regex: string; message: string };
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
    id: "telegram",
    title: "Telegram bot",
    description: "Bot created with @BotFather in Telegram. Used to send reminders and status buttons.",
    status: "Saved for later: Telegram notifications are not switched on in this version.",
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
    id: "maps",
    title: "Google Maps Platform",
    description: "API key for travel-time estimates (Routes API).",
    status: "Not needed now: map and directions links work without a key.",
    fields: [{ key: "maps.apiKey", label: "API key", kind: "secret", max: 200, hint: "Restrict the key to your server's IP address in Google Cloud. Stored encrypted." }],
  },
  {
    id: "train",
    title: "Train status API",
    description: "Live running status for train legs.",
    status: "Not used in this version: train details are entered by hand.",
    fields: [
      { key: "train.provider", label: "Provider name", kind: "text", max: 80, hint: "Check the provider's terms allow commercial use before buying a plan." },
      { key: "train.apiKey", label: "API key", kind: "secret", max: 200, hint: "Stored encrypted." },
    ],
  },
  {
    id: "flight",
    title: "Flight status API",
    description: "Live status for flight legs.",
    status: "Not used in this version: flight details are entered by hand.",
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
