// Airports and railway stations the office uses most, with their positions, so that the road to them can be
// worked out without asking Google. Pure. Any other one can be given with a Google Maps link. A position is
// good to a kilometre or two: enough for "leave at", which is an estimate.
import type { Point } from "./travel-estimate";

export interface Station {
  code: string;
  kind: "flight" | "train";
  en: string;
  ml: string;
  at: Point;
  /** Other names it is typed by, lower case. */
  also?: readonly string[];
}

const s = (kind: Station["kind"], code: string, en: string, ml: string, latitude: number, longitude: number, ...also: string[]): Station => ({ code, kind, en, ml, at: { latitude, longitude }, also });

export const STATIONS: readonly Station[] = [
  s("flight", "TRV", "Thiruvananthapuram Airport", "തിരുവനന്തപുരം വിമാനത്താവളം", 8.4821, 76.92, "trivandrum", "thiruvananthapuram", "തിരുവനന്തപുരം"),
  s("flight", "COK", "Kochi Airport", "കൊച്ചി വിമാനത്താവളം", 10.152, 76.4019, "kochi", "cochin", "nedumbassery", "കൊച്ചി", "നെടുമ്പാശ്ശേരി"),
  s("flight", "CCJ", "Kozhikode Airport", "കോഴിക്കോട് വിമാനത്താവളം", 11.1368, 75.9553, "kozhikode", "calicut", "karipur", "കോഴിക്കോട്", "കരിപ്പൂർ"),
  s("flight", "CNN", "Kannur Airport", "കണ്ണൂർ വിമാനത്താവളം", 11.9186, 75.5472, "kannur", "കണ്ണൂർ"),
  s("flight", "DEL", "Delhi Airport", "ഡൽഹി വിമാനത്താവളം", 28.5562, 77.1, "delhi", "new delhi", "igi", "ഡൽഹി", "ന്യൂഡൽഹി"),
  s("flight", "BOM", "Mumbai Airport", "മുംബൈ വിമാനത്താവളം", 19.0896, 72.8656, "mumbai", "മുംബൈ"),
  s("flight", "MAA", "Chennai Airport", "ചെന്നൈ വിമാനത്താവളം", 12.9941, 80.1709, "chennai", "ചെന്നൈ"),
  s("flight", "BLR", "Bengaluru Airport", "ബെംഗളൂരു വിമാനത്താവളം", 13.1986, 77.7066, "bengaluru", "bangalore", "ബെംഗളൂരു"),
  s("flight", "HYD", "Hyderabad Airport", "ഹൈദരാബാദ് വിമാനത്താവളം", 17.2403, 78.4294, "hyderabad", "ഹൈദരാബാദ്"),
  s("flight", "CCU", "Kolkata Airport", "കൊൽക്കത്ത വിമാനത്താവളം", 22.6547, 88.4467, "kolkata", "കൊൽക്കത്ത"),
  s("flight", "CJB", "Coimbatore Airport", "കോയമ്പത്തൂർ വിമാനത്താവളം", 11.03, 77.0434, "coimbatore", "കോയമ്പത്തൂർ"),
  s("flight", "IXE", "Mangaluru Airport", "മംഗളൂരു വിമാനത്താവളം", 12.9613, 74.89, "mangaluru", "mangalore", "മംഗളൂരു"),
  s("train", "TVC", "Thiruvananthapuram Central", "തിരുവനന്തപുരം സെൻട്രൽ", 8.4875, 76.9525, "trivandrum", "thiruvananthapuram", "തിരുവനന്തപുരം"),
  s("train", "TVCN", "Thiruvananthapuram North (Kochuveli)", "തിരുവനന്തപുരം നോർത്ത് (കൊച്ചുവേളി)", 8.509, 76.8975, "kochuveli", "kcvl", "കൊച്ചുവേളി"),
  s("train", "VAK", "Varkala Sivagiri", "വർക്കല ശിവഗിരി", 8.7405, 76.717, "varkala", "വർക്കല"),
  s("train", "QLN", "Kollam Junction", "കൊല്ലം ജംഗ്ഷൻ", 8.8863, 76.595, "kollam", "quilon", "കൊല്ലം"),
  s("train", "KPY", "Karunagappally", "കരുനാഗപ്പള്ളി", 9.063, 76.545),
  s("train", "KYJ", "Kayamkulam Junction", "കായംകുളം ജംഗ്ഷൻ", 9.181, 76.513, "kayamkulam", "കായംകുളം"),
  s("train", "ALLP", "Alappuzha", "ആലപ്പുഴ", 9.4845, 76.322, "alleppey"),
  s("train", "CNGR", "Chengannur", "ചെങ്ങന്നൂർ", 9.319, 76.61),
  s("train", "TRVL", "Tiruvalla", "തിരുവല്ല", 9.388, 76.569, "thiruvalla"),
  s("train", "KTYM", "Kottayam", "കോട്ടയം", 9.595, 76.531),
  s("train", "ERS", "Ernakulam Junction (South)", "എറണാകുളം ജംഗ്ഷൻ (സൗത്ത്)", 9.969, 76.2907, "ernakulam", "ernakulam south", "ernakulam junction", "kochi", "എറണാകുളം", "കൊച്ചി"),
  s("train", "ERN", "Ernakulam Town (North)", "എറണാകുളം ടൗൺ (നോർത്ത്)", 9.9915, 76.2885, "ernakulam north", "ernakulam town"),
  s("train", "AWY", "Aluva", "ആലുവ", 10.108, 76.3565, "alwaye"),
  s("train", "TCR", "Thrissur", "തൃശൂർ", 10.5155, 76.208, "trichur", "തൃശ്ശൂർ"),
  s("train", "SRR", "Shoranur Junction", "ഷൊർണൂർ ജംഗ്ഷൻ", 10.7603, 76.2725, "shoranur", "ഷൊർണൂർ"),
  s("train", "PGT", "Palakkad Junction", "പാലക്കാട് ജംഗ്ഷൻ", 10.801, 76.639, "palakkad", "palghat", "പാലക്കാട്"),
  s("train", "TIR", "Tirur", "തിരൂർ", 10.9145, 75.9215),
  s("train", "CLT", "Kozhikode", "കോഴിക്കോട്", 11.2466, 75.7805, "calicut"),
  s("train", "BDJ", "Vadakara", "വടകര", 11.5935, 75.593),
  s("train", "TLY", "Thalassery", "തലശ്ശേരി", 11.755, 75.493),
  s("train", "CAN", "Kannur", "കണ്ണൂർ", 11.869, 75.365, "cannanore"),
  s("train", "KGQ", "Kasaragod", "കാസർകോട്", 12.492, 74.99, "kasargod"),
  s("train", "CBE", "Coimbatore Junction", "കോയമ്പത്തൂർ ജംഗ്ഷൻ", 10.9965, 76.967, "coimbatore", "കോയമ്പത്തൂർ"),
  s("train", "MAQ", "Mangaluru Central", "മംഗളൂരു സെൻട്രൽ", 12.8645, 74.8425, "mangaluru", "mangalore", "മംഗളൂരു"),
  s("train", "MAS", "Chennai Central", "ചെന്നൈ സെൻട്രൽ", 13.0827, 80.2755, "chennai", "ചെന്നൈ"),
  s("train", "SBC", "Bengaluru City", "ബെംഗളൂരു സിറ്റി", 12.9781, 77.5695, "bengaluru", "bangalore", "ബെംഗളൂരു"),
  s("train", "CSMT", "Mumbai CSMT", "മുംബൈ സി.എസ്.എം.ടി.", 18.9402, 72.8356, "mumbai", "മുംബൈ"),
  s("train", "NDLS", "New Delhi", "ന്യൂഡൽഹി", 28.6429, 77.2191, "delhi", "ഡൽഹി"),
  s("train", "NZM", "Hazrat Nizamuddin", "ഹസ്രത്ത് നിസാമുദ്ദീൻ", 28.5888, 77.2533, "nizamuddin", "delhi nizamuddin", "നിസാമുദ്ദീൻ"),
];

const plain = (v: string) =>
  v
    .toLowerCase()
    .replace(/[​-‍﻿]/g, "")
    .replace(/\b(?:international|airport|junction|jn|railway|station|terminal|t\d)\b|വിമാനത്താവളം|എയർപോർട്ട്|റെയിൽവേ|സ്റ്റേഷൻ|ജംഗ്ഷൻ/g, " ")
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

const INDEX = STATIONS.map((x) => ({ x, names: new Set([x.en, x.ml, x.code, ...(x.also ?? [])].map(plain)) }));

/** The station a typed name means, for a flight or a train; null when it is not one of the list. */
export function stationOf(text: string, mode: string): Station | null {
  if (mode !== "flight" && mode !== "train") return null;
  // "Kollam (QLN)" and "QLN - Kollam": the code alone is sure.
  const code = text.match(/\b[A-Z]{3,4}\b/g)?.map((c) => INDEX.find((i) => i.x.kind === mode && i.x.code === c)).find(Boolean);
  if (code) return code.x;
  const p = plain(text.replace(/\([^)]*\)/g, " ")) || plain(text);
  return p ? (INDEX.find((i) => i.x.kind === mode && i.names.has(p))?.x ?? INDEX.find((i) => i.x.kind === mode && i.names.has(plain(text)))?.x ?? null) : null;
}
