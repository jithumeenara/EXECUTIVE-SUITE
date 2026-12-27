// Words for the conflict engine's issues (src/lib/conflicts.ts), in English and Malayalam.
// Pure (no server or browser code), so screens, tests and later Telegram can share it.
// Every issue gets a one-line title (shown first) and a short detail (shown when opened).

import { clockWords } from "@/i18n/format";
import type { Locale } from "@/i18n/locale";
import type { Issue, IssueFacts } from "./conflicts";
import { formatTime } from "./time";

export interface IssueText {
  title: string;
  detail: string;
}

/** "1 h 30 min" / "1 മണിക്കൂർ 30 മിനിറ്റ്". */
export function durationText(minutes: number, locale: Locale): string {
  const m = Math.abs(Math.round(minutes));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (locale === "ml") {
    if (h === 0) return `${r} മിനിറ്റ്`;
    return r ? `${h} മണിക്കൂർ ${r} മിനിറ്റ്` : `${h} മണിക്കൂർ`;
  }
  if (h === 0) return `${r} min`;
  return r ? `${h} h ${r} min` : `${h} h`;
}

const q = (s: string | undefined) => `“${s ?? ""}”`;

export function issueText(issue: Pick<Issue, "kind" | "facts">, locale: Locale): IssueText {
  const f: IssueFacts = issue.facts ?? {};
  const d = (n: number | undefined) => durationText(n ?? 0, locale);
  const t = (x: Date | null | undefined) => (x ? clockWords(formatTime(x)) : "–");
  const a = q(f.a);
  const b = q(f.b);
  // Same place, so only the tea break takes time.
  const onlyTea = !f.travel && !!f.brk;

  if (locale === "ml") {
    const est = f.estimate ? " യാത്രാസമയം ഏകദേശ കണക്കാണ്; യാത്ര പ്ലാൻ ചെയ്ത് ഉറപ്പാക്കുക." : "";
    switch (issue.kind) {
      case "IMPOSSIBLE_TRAVEL":
        if (f.far) return { title: `${b}: കാറിൽ പോകാവുന്ന ദൂരമല്ല; വിമാനമോ ട്രെയിനോ ചേർക്കണം`, detail: "" };
        return {
          title: `${b} സമയത്ത് എത്തില്ല (${d(f.late)} വൈകും)`,
          detail: `${onlyTea ? `ചായസമയത്തിന് ${d(f.brk)} വേണം` : `യാത്രയ്ക്ക് ${f.estimate ? "ഏകദേശം " : ""}${d(f.travel)}${f.brk ? `, ചായസമയം ${d(f.brk)}` : ""} വേണം`}, ഇടയിൽ ${d(f.available)} മാത്രം. ${f.moveOnly ? `${b} മാറ്റാൻ ആവശ്യപ്പെടുക.` : `${a} ${t(f.leaveBy)}-ന് മുമ്പ് വിടുക, അല്ലെങ്കിൽ ${b} മാറ്റാൻ ആവശ്യപ്പെടുക.`}${f.longRoad ? " ഇത്ര ദൂരമുള്ള റോഡ് യാത്രയെക്കാൾ ട്രെയിനോ വിമാനമോ വേഗത്തിലാകാം." : ""}${est}`,
        };
      case "OVERLAP":
        return {
          title: `${a}, ${b} ഒരേ സമയത്ത് (${d(f.overlap)})`,
          detail: `${a} ${t(f.aEnd)} വരെ എന്ന് കണക്കാക്കി; ${b}-ൽ ${t(f.bStart)}-ന് എത്തണം. ഒന്ന് മാറ്റാൻ സംഘാടകരോട് പറയുക.`,
        };
      case "TIGHT_BUFFER":
        return {
          title: `${b}-ന് മുമ്പ് സമയം കുറവ്`,
          detail: `${f.spare ? `${d(f.spare)} മാത്രം ബാക്കി` : "ഒട്ടും സമയം ബാക്കിയില്ല"}; ഇടവേള ${d(f.buffer)} വേണം.${f.brk ? ` ചായസമയം ${d(f.brk)} കൂട്ടിയിട്ടുണ്ട്.` : ""} ${a} ${t(f.leaveBy)}-ന് വിടുക.${est}`,
        };
      case "NO_TRAVEL_PLAN":
        return {
          title: `${b}-ലേക്ക് യാത്ര പ്ലാൻ ചെയ്തിട്ടില്ല`,
          detail:
            f.travel !== undefined
              ? `യാത്രയ്ക്ക് ഏകദേശം ${d(f.travel)}${f.brk ? `, ചായസമയം ${d(f.brk)}` : ""}. ${a} ${t(f.leaveBy)}-ന് വിടുക.${est}`
              : `${a}, ${b} ഇടയിൽ ${d(f.available)}. യാത്രാസമയം നോക്കാൻ യാത്ര പ്ലാൻ ചെയ്യുക.`,
        };
      case "MISSING_VENUE":
        return { title: `${a}-ന് സ്ഥലം ചേർത്തിട്ടില്ല`, detail: "യാത്ര നോക്കാൻ സ്ഥലം ചേർക്കുക." };
      case "EARLY_DEPARTURE":
        return { title: `${a} തീരും മുമ്പ് യാത്ര പുറപ്പെടും`, detail: `യാത്ര ${t(f.depart)}-ന്; ${a} ${t(f.aEnd)} വരെ എന്ന് കണക്കാക്കി. സമയം പരിശോധിക്കുക.` };
      case "LATE_ARRIVAL":
        return {
          title: `${b}-ൽ വൈകി എത്തും (${t(f.arrive)})`,
          detail: `${t(f.arriveBy)}-ന് മുമ്പ് എത്തണം (${t(f.bStart)}-ന് ${d(f.buffer)} മുമ്പ്). നേരത്തെ ഇറങ്ങുക, അല്ലെങ്കിൽ യാത്ര മാറ്റുക.`,
        };
      case "KNOCK_ON_DELAY":
        return {
          title: `${b} ഏകദേശം ${d(f.late)} വൈകി തുടങ്ങും`,
          detail: `${f.brk ? "മുമ്പത്തെ വൈകലോ ചായസമയമോ" : `${f.a ? `${a}-ലെ` : "മുമ്പത്തെ പരിപാടിയിലെ"} വൈകൽ`} കാരണം ${t(f.bStart)}-ന് പകരം ഏകദേശം ${t(f.expected)}-ന്. സംഘാടകരെ അറിയിക്കുക. ഔദ്യോഗിക സമയം മാറില്ല.`,
        };
      case "DUPLICATE":
        return {
          title: `${a} ഈ ദിവസം ${f.starts?.length ?? 2} തവണ`,
          detail: `${(f.starts ?? []).map(t).join(", ")} സമയങ്ങളിൽ, ഒരേ സ്ഥലത്ത്. രണ്ടു തവണ ചേർത്തതാണെങ്കിൽ ഒന്ന് നീക്കുക.`,
        };
    }
  }

  const est = f.estimate ? " Travel time is an estimate: plan the travel to confirm." : "";
  switch (issue.kind) {
    case "IMPOSSIBLE_TRAVEL":
      if (f.far) return { title: `${b}: too far by car; add a flight or train`, detail: "" };
      return {
        title: `Can't reach ${b} on time (${d(f.late)} late)`,
        detail: `${onlyTea ? `The tea break takes ${d(f.brk)}` : `Travel takes ${f.estimate ? "about " : ""}${d(f.travel)}${f.brk ? `, tea break ${d(f.brk)}` : ""}`}, but there is only ${d(f.available)} between them. ${f.moveOnly ? `Ask to move ${b}.` : `Leave ${a} by ${t(f.leaveBy)}, or ask to move ${b}.`}${f.longRoad ? " A train or flight may be quicker for a road trip this long." : ""}${est}`,
      };
    case "OVERLAP":
      return { title: `${a} and ${b} overlap (${d(f.overlap)})`, detail: `${a} is counted until ${t(f.aEnd)}; ${b} is at ${t(f.bStart)}. Ask the organisers to move one.` };
    case "TIGHT_BUFFER":
      return {
        title: `Little time before ${b}`,
        detail: `${f.spare ? `Only ${d(f.spare)} spare` : "No spare time"}; the buffer is ${d(f.buffer)}.${f.brk ? ` The tea break (${d(f.brk)}) is counted.` : ""} Leave ${a} by ${t(f.leaveBy)}.${est}`,
      };
    case "NO_TRAVEL_PLAN":
      return {
        title: `No travel planned to ${b}`,
        detail:
          f.travel !== undefined
            ? `Travel takes about ${d(f.travel)}${f.brk ? `, tea break ${d(f.brk)}` : ""}. Leave ${a} by ${t(f.leaveBy)}.${est}`
            : `${d(f.available)} between ${a} and ${b}. Plan the journey so travel time can be checked.`,
      };
    case "MISSING_VENUE":
      return { title: `${a} has no place`, detail: "Add a place so travel can be checked." };
    case "EARLY_DEPARTURE":
      return { title: `Journey leaves before ${a} ends`, detail: `The journey leaves at ${t(f.depart)}; ${a} is counted until ${t(f.aEnd)}. Check either time.` };
    case "LATE_ARRIVAL":
      return {
        title: `Arrives late at ${b} (${t(f.arrive)})`,
        detail: `Should arrive by ${t(f.arriveBy)} (${d(f.buffer)} before ${t(f.bStart)}). Leave earlier or change the travel.`,
      };
    case "KNOCK_ON_DELAY":
      return {
        title: `${b} may start ${d(f.late)} late`,
        detail: `Expected about ${t(f.expected)} instead of ${t(f.bStart)}, because of the delay ${f.brk ? "or the tea break after" : "at"} ${f.a ? a : "an earlier programme"}. Tell the organisers. Official times stay as they are.`,
      };
    case "DUPLICATE":
      return {
        title: `${a} is on the day ${f.starts?.length === 3 ? "3 times" : (f.starts?.length ?? 2) > 3 ? `${f.starts!.length} times` : "twice"}`,
        detail: `At ${(f.starts ?? []).map(t).join(", ")}, at the same place. If it was entered twice, remove one.`,
      };
  }
}
