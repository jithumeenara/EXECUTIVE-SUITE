// Prints every line the mascot says aloud, as JSON, for the voice to be made from: npx tsx scripts/mascot-voice.ts
import { existsSync } from "node:fs";
import { en } from "../src/i18n/dictionaries/en";
import { ml } from "../src/i18n/dictionaries/ml";
import type { Dictionary } from "../src/i18n/dictionaries/en";
import { allClips } from "../src/lib/mascot-voice";

const all = (["ml", "en"] as const).flatMap((l) => allClips((l === "ml" ? (ml as unknown as Dictionary) : (en as unknown as Dictionary)).mascotSay, l).map((c) => ({ ...c, lang: l, made: existsSync(`public/voice/${c.file}.mp3`) })));
console.log(JSON.stringify(all, null, 1));
