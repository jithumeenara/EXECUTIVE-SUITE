// "Where now" (REBUILD.md 9): from what was marked, the latest wins. Pure. The app never guesses:
// a place whose state is not known, a trip on its way to another state and news older than a day
// all read "not known now", with the last known place and time.
import { stateFromName, stateFromText } from "./where-region";
import type { StateCode } from "./state-names";

export interface Sighting {
  at: Date;
  /** null: the place has no position and its words do not say the state. */
  region: { state: StateCode; parliament: boolean } | null;
  place: string;
  latitude?: number | null;
  longitude?: number | null;
  /** Somebody said so themself: no place name to show. */
  byHand?: boolean;
}

/** Something after which an older place is not sure any more: a trip that left and has not arrived, a programme that is over and not marked. */
export interface Maybe {
  at: Date;
  to: StateCode | null;
}

/** Older news than this is only "last known". */
export const KNOWN_HOURS = 24;

export type Found = { known: true; last: Sighting & { region: NonNullable<Sighting["region"]> } } | { known: false; last: Sighting | null };

export function pickWhere(sightings: readonly Sighting[], maybes: readonly Maybe[], now: Date): Found {
  let last: Sighting | null = null;
  // The later one in the list wins a tie: what a person said comes last.
  for (const s of sightings) if (s.at <= now && (!last || s.at >= last.at)) last = s;
  if (!last?.region) return { known: false, last };
  if (now.getTime() - last.at.getTime() > KNOWN_HOURS * 3_600_000) return { known: false, last };
  const { at, region } = last;
  if (maybes.some((m) => m.at > at && m.at <= now && m.to !== region.state)) return { known: false, last };
  return { known: true, last: { ...last, region: last.region } };
}

/** Where flights and trains of the office go; only names that mean one place. */
const CITIES: Record<string, StateCode> = {
  thiruvananthapuram: "KL", trivandrum: "KL", kollam: "KL", kochi: "KL", cochin: "KL", ernakulam: "KL", nedumbassery: "KL", thrissur: "KL", kozhikode: "KL", calicut: "KL", karipur: "KL", kannur: "KL", palakkad: "KL", kottayam: "KL", alappuzha: "KL", kasaragod: "KL",
  "തിരുവനന്തപുരം": "KL", "കൊല്ലം": "KL", "കൊച്ചി": "KL", "എറണാകുളം": "KL", "നെടുമ്പാശ്ശേരി": "KL", "തൃശൂർ": "KL", "തൃശ്ശൂർ": "KL", "കോഴിക്കോട്": "KL", "കരിപ്പൂർ": "KL", "കണ്ണൂർ": "KL", "പാലക്കാട്": "KL", "കോട്ടയം": "KL", "ആലപ്പുഴ": "KL", "കാസർകോട്": "KL",
  "hazrat nizamuddin": "DL", nizamuddin: "DL", mumbai: "MH", "മുംബൈ": "MH", chennai: "TN", "ചെന്നൈ": "TN", coimbatore: "TN", "കോയമ്പത്തൂർ": "TN", bengaluru: "KA", bangalore: "KA", "ബെംഗളൂരു": "KA", mangaluru: "KA", "മംഗളൂരു": "KA", hyderabad: "TG", "ഹൈദരാബാദ്": "TG", kolkata: "WB", "കൊൽക്കത്ത": "WB",
};

/** The state a flight, train or bus goes to, from the words typed; null when it is not certain. */
export function stateOfStop(text: string): StateCode | null {
  const sure = stateFromName(text);
  if (sure) return sure;
  const bare = text
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/\b(?:international|airport|junction|jn|railway|station|central|terminal|t\d)\b|വിമാനത്താവളം|എയർപോർട്ട്|റെയിൽവേ|സ്റ്റേഷൻ|ജംഗ്ഷൻ/g, " ")
    .split(",")[0]
    .replace(/[^\p{L}\p{M} ]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (Object.hasOwn(CITIES, bare)) return CITIES[bare];
  if (bare === "delhi" || bare === "new delhi" || bare === "ഡൽഹി" || bare === "ന്യൂഡൽഹി") return "DL";
  // "Lucknow, Uttar Pradesh": the part after a comma may name it.
  return text.includes(",") ? stateFromText(text.slice(text.lastIndexOf(",") + 1)) : null;
}

/** A Delhi mark by hand is for at most this many days at once (a long Parliament session). */
export const MAX_DELHI_DAYS = 62;
/** … and not further away than this. */
export const DELHI_REACH_DAYS = 400;
