// The Indian states and union territories: a code, the names in both languages and the words that name them in an address.
// Pure. Shapes are in state-shapes.ts (server only); this file is small and safe for any component.

export const STATE_CODES = [
  "AN", "AP", "AR", "AS", "BR", "CH", "CG", "DH", "DL", "GA", "GJ", "HR", "HP", "JK", "JH", "KA", "KL", "LA", "LD", "MP",
  "MH", "MN", "ML", "MZ", "NL", "OD", "PY", "PB", "RJ", "SK", "TN", "TG", "TR", "UP", "UK", "WB",
] as const;
export type StateCode = (typeof STATE_CODES)[number];

export interface StateInfo {
  en: string;
  ml: string;
  /** Other English ways to write it (lower case, plain words; "&" is read as "and"). The English name counts too. */
  enWords: string[];
  /** Other Malayalam spellings (the Malayalam name counts too; the usual endings such as -ിൽ are allowed after it). */
  mlWords: string[];
}

export const STATES: Record<StateCode, StateInfo> = {
  AN: { en: "Andaman and Nicobar Islands", ml: "ആൻഡമാൻ നിക്കോബാർ ദ്വീപുകൾ", enWords: ["andaman and nicobar", "andaman nicobar islands", "andaman and nicobar island"], mlWords: ["ആൻഡമാൻ നിക്കോബാർ", "ആന്തമാൻ നിക്കോബാർ"] },
  AP: { en: "Andhra Pradesh", ml: "ആന്ധ്രാപ്രദേശ്", enWords: [], mlWords: ["ആന്ധ്ര പ്രദേശ്", "ആന്ധ്ര"] },
  AR: { en: "Arunachal Pradesh", ml: "അരുണാചൽ പ്രദേശ്", enWords: [], mlWords: ["അരുണാചൽപ്രദേശ്"] },
  AS: { en: "Assam", ml: "അസം", enWords: [], mlWords: ["ആസാം", "അസ്സം"] },
  BR: { en: "Bihar", ml: "ബിഹാർ", enWords: [], mlWords: ["ബീഹാർ"] },
  CH: { en: "Chandigarh", ml: "ചണ്ഡീഗഡ്", enWords: [], mlWords: ["ചണ്ഡിഗഢ്", "ചണ്ഡീഗഢ്"] },
  CG: { en: "Chhattisgarh", ml: "ഛത്തീസ്ഗഡ്", enWords: ["chattisgarh", "chhatisgarh"], mlWords: ["ഛത്തീസ്ഗഢ്", "ഛത്തിസ്ഗഡ്"] },
  DH: { en: "Dadra and Nagar Haveli and Daman and Diu", ml: "ദാദ്ര നഗർ ഹവേലി ദമൻ ദിയു", enWords: ["dadra and nagar haveli", "daman and diu", "dadra nagar haveli"], mlWords: ["ദാദ്ര നഗർ ഹവേലി", "ദമൻ ദിയു"] },
  DL: { en: "Delhi", ml: "ഡൽഹി", enWords: ["new delhi", "nct of delhi", "national capital territory of delhi", "delhi nct"], mlWords: ["ന്യൂഡൽഹി", "ന്യൂ ഡൽഹി", "ദില്ലി", "ന്യൂഡെൽഹി"] },
  GA: { en: "Goa", ml: "ഗോവ", enWords: [], mlWords: [] },
  GJ: { en: "Gujarat", ml: "ഗുജറാത്ത്", enWords: [], mlWords: [] },
  HR: { en: "Haryana", ml: "ഹരിയാന", enWords: ["haryana state"], mlWords: ["ഹരിയാണ"] },
  HP: { en: "Himachal Pradesh", ml: "ഹിമാചൽ പ്രദേശ്", enWords: [], mlWords: ["ഹിമാചൽപ്രദേശ്"] },
  JK: { en: "Jammu and Kashmir", ml: "ജമ്മു കശ്മീർ", enWords: ["jammu kashmir"], mlWords: ["ജമ്മു കാശ്മീർ", "ജമ്മു-കശ്മീർ"] },
  JH: { en: "Jharkhand", ml: "ഝാർഖണ്ഡ്", enWords: [], mlWords: ["ജാർഖണ്ഡ്"] },
  KA: { en: "Karnataka", ml: "കർണാടക", enWords: [], mlWords: ["കർണ്ണാടക"] },
  KL: { en: "Kerala", ml: "കേരളം", enWords: ["kerala state", "keralam"], mlWords: ["കേരള"] },
  LA: { en: "Ladakh", ml: "ലഡാക്ക്", enWords: ["ladakh ut"], mlWords: ["ലഡാഖ്"] },
  LD: { en: "Lakshadweep", ml: "ലക്ഷദ്വീപ്", enWords: ["laccadive islands"], mlWords: ["ലക്ഷദ്വീപുകൾ"] },
  MP: { en: "Madhya Pradesh", ml: "മധ്യപ്രദേശ്", enWords: [], mlWords: ["മധ്യ പ്രദേശ്"] },
  MH: { en: "Maharashtra", ml: "മഹാരാഷ്ട്ര", enWords: [], mlWords: [] },
  MN: { en: "Manipur", ml: "മണിപ്പൂർ", enWords: [], mlWords: ["മണിപ്പുർ"] },
  ML: { en: "Meghalaya", ml: "മേഘാലയ", enWords: [], mlWords: [] },
  MZ: { en: "Mizoram", ml: "മിസോറം", enWords: [], mlWords: ["മിസോറാം"] },
  NL: { en: "Nagaland", ml: "നാഗാലാൻഡ്", enWords: [], mlWords: [] },
  OD: { en: "Odisha", ml: "ഒഡീഷ", enWords: ["orissa"], mlWords: ["ഒഡിഷ", "ഒറീസ"] },
  PY: { en: "Puducherry", ml: "പുതുച്ചേരി", enWords: ["pondicherry", "puducherry ut"], mlWords: ["പോണ്ടിച്ചേരി", "പുതുശ്ശേരി"] },
  PB: { en: "Punjab", ml: "പഞ്ചാബ്", enWords: [], mlWords: [] },
  RJ: { en: "Rajasthan", ml: "രാജസ്ഥാൻ", enWords: [], mlWords: [] },
  SK: { en: "Sikkim", ml: "സിക്കിം", enWords: [], mlWords: [] },
  TN: { en: "Tamil Nadu", ml: "തമിഴ്നാട്", enWords: ["tamilnadu"], mlWords: ["തമിഴ് നാട്"] },
  TG: { en: "Telangana", ml: "തെലങ്കാന", enWords: ["telengana"], mlWords: ["തെലുങ്കാന"] },
  TR: { en: "Tripura", ml: "ത്രിപുര", enWords: [], mlWords: [] },
  UP: { en: "Uttar Pradesh", ml: "ഉത്തർപ്രദേശ്", enWords: [], mlWords: ["ഉത്തർ പ്രദേശ്"] },
  UK: { en: "Uttarakhand", ml: "ഉത്തരാഖണ്ഡ്", enWords: ["uttaranchal"], mlWords: ["ഉത്തരാഖണ്ഢ്"] },
  WB: { en: "West Bengal", ml: "പശ്ചിമ ബംഗാൾ", enWords: [], mlWords: ["പശ്ചിമബംഗാൾ"] },
};

/** The name in the person's language. */
export function stateName(code: StateCode, locale: "en" | "ml"): string {
  return STATES[code][locale === "ml" ? "ml" : "en"];
}
