// What the Telegram bot says, in the person's language (src/lib/tg-lang.ts). Pure. HTML: every
// name or title passed in is escaped here. The English words are the ones the bot always used.
import { formatTime } from "./time";
import { b, esc } from "./tg-html";
import { say, sayLong, type TgLang } from "./tg-lang";

const LINK_HOW_ML = "ആപ്പ് → Settings → Telegram തുറന്ന്";

export function botWords(lang: TgLang, requestMinutes = 10) {
  const two = say(lang);
  const long = sayLong(lang);
  const t = (title: string) => esc(title);
  return {
    sharePhone: `📱 ${two("എന്റെ ഫോൺ നമ്പർ പങ്കിടുക", "Share my phone number")}`,
    notLinked: long(
      `ഈ ചാറ്റ് Executive Suite-മായി ബന്ധിപ്പിച്ചിട്ടില്ല. താഴെയുള്ള “എന്റെ ഫോൺ നമ്പർ പങ്കിടുക” അമർത്തുക (ഓഫീസ് നിങ്ങളുടെ നമ്പർ ആപ്പിൽ ചേർത്തിരിക്കണം), അല്ലെങ്കിൽ ${LINK_HOW_ML} “Link Telegram” അമർത്തുക.`,
      "This chat is not linked to Executive Suite. Tap “Share my phone number” below (your office must have your number in the app), or open the app → Settings → Telegram and tap “Link Telegram”.",
    ),
    driverHelp: long(
      "നിങ്ങൾ കൂടെ പോകുന്ന ദിവസങ്ങളും ഓടിക്കുന്ന യാത്രകളും ഇവിടെ വരും; പരിപാടി കഴിഞ്ഞോ എന്നും ചോദിക്കും. നിർത്താൻ /unlink അയയ്ക്കുക.",
      "You are linked to Executive Suite. The days you go along and the trips you drive will come here, and you are asked when a programme is over. Send /unlink to stop.",
    ),
    officeDriver: long(
      `നിങ്ങൾ ഓടിക്കുന്ന യാത്രകൾ ഇവിടെ വരും. ഷെഡ്യൂളും ഇവിടെ ചോദിക്കാൻ: ${LINK_HOW_ML} ${requestMinutes} മിനിറ്റിനകം പാസ്‌വേഡ് നൽകി ഉറപ്പിക്കുക.`,
      `The trips you drive will come here. To ask for the schedule here too, open the app → Settings → Telegram and confirm with your password within ${requestMinutes} minutes.`,
    ),
    oldButton: two("ഈ ബട്ടൺ ഇപ്പോൾ പ്രവർത്തിക്കില്ല.", "That button is no longer valid."),
    oldButtonSchedule: two("ഈ ബട്ടൺ ഇപ്പോൾ പ്രവർത്തിക്കില്ല. schedule എന്ന് ടൈപ്പ് ചെയ്യുക.", "That button is no longer valid. Type schedule."),
    phoneRequest: long(
      `ഏകദേശം കഴിഞ്ഞു. ഈ നമ്പർ ഒരു Executive Suite അക്കൗണ്ടിന്റേതാണെങ്കിൽ ${LINK_HOW_ML} ${requestMinutes} മിനിറ്റിനകം പാസ്‌വേഡ് നൽകി ഉറപ്പിക്കുക.`,
      `Almost done. If this number belongs to an Executive Suite account, open the app → Settings → Telegram and confirm with your password within ${requestMinutes} minutes.`,
    ),
    phoneRefused: {
      "not-own": long("“എന്റെ ഫോൺ നമ്പർ പങ്കിടുക” ബട്ടൺ ഉപയോഗിക്കുക: സ്വന്തം നമ്പർ കൊണ്ടു മാത്രമേ ഈ ചാറ്റ് ബന്ധിപ്പിക്കാനാവൂ.", "Please use the “Share my phone number” button: only your own number can link this chat."),
      unknown: long("ഈ നമ്പർ Executive Suite-ൽ ഇല്ല. നിങ്ങളുടെ സ്റ്റാഫ് വിവരങ്ങളിൽ ചേർക്കാൻ ഓഫീസിനോട് പറഞ്ഞ് വീണ്ടും പങ്കിടുക.", "This number is not in Executive Suite yet. Ask your office to add it to your staff record, then share it again."),
      several: long("ഈ നമ്പർ ഒന്നിലധികം പേർക്ക് സേവ് ചെയ്തിട്ടുണ്ട്. ശരിയാക്കാൻ ഓഫീസിനോട് പറഞ്ഞ് വീണ്ടും പങ്കിടുക.", "This number is saved for more than one person. Ask your office to correct it, then share it again."),
      "not-allowed": long("ഈ അക്കൗണ്ടിന് ഇപ്പോൾ Telegram ഉപയോഗിക്കാനാവില്ല (തടഞ്ഞതാണ്, അല്ലെങ്കിൽ ആദ്യം two-step verification വേണം). അഡ്മിനിസ്ട്രേറ്ററോട് ചോദിക്കുക.", "This account cannot use Telegram now (blocked, or two-step verification is needed first). Ask your administrator."),
      "too-many": long("ഒരുപാട് ശ്രമങ്ങൾ. ഒരു മണിക്കൂർ കഴിഞ്ഞ് വീണ്ടും ശ്രമിക്കുക.", "Too many tries. Please wait an hour and try again."),
    },
    cannotUseBot: two("ഈ അക്കൗണ്ടിന് ബോട്ട് ഉപയോഗിക്കാനാവില്ല. അഡ്മിനിസ്ട്രേറ്ററോട് ചോദിക്കുക.", "This account cannot use the bot. Ask your administrator."),
    twoStepFirst: two("ആദ്യം ആപ്പിൽ two-step verification ഓണാക്കുക (Settings → Sign-in and security).", "Turn on two-step verification in the app first (Settings → Sign-in and security)."),
    linkedAs: (name: string) => `✅ ${b(two(`${name} ആയി ബന്ധിപ്പിച്ചു`, `Linked as ${name}`))}`,
    linkedToSuite: (name: string) => `✅ ${b(two(`Executive Suite-ൽ ${name} ആയി ബന്ധിപ്പിച്ചു`, `Linked to Executive Suite as ${name}`))}`,
    hello: (name: string) => `👋 ${b(two(`നമസ്കാരം ${name}`, `Hello ${name}`))}`,
    unlinkedStaff: two("ബന്ധം ഒഴിവാക്കി. ഇനി ഇവിടെ സന്ദേശങ്ങൾ വരില്ല.", "Unlinked. You will get no more messages here."),
    unlinkedAccount: two("ബന്ധം ഒഴിവാക്കി. ഇനി ഇവിടെ സന്ദേശങ്ങൾ വരില്ല. ആപ്പിൽ നിന്ന് എപ്പോൾ വേണമെങ്കിലും വീണ്ടും ബന്ധിപ്പിക്കാം.", "Unlinked. You will get no more messages here. Link again from the app at any time."),
    linkExpired: two(
      `ഈ ലിങ്കിന്റെ സമയം കഴിഞ്ഞു, അല്ലെങ്കിൽ നേരത്തേ ഉപയോഗിച്ചു. ${LINK_HOW_ML} “Link Telegram” വീണ്ടും അമർത്തുക.`,
      "This link has expired or was already used. Open the app → Settings → Telegram and tap “Link Telegram” again.",
    ),
    linkUsed: two("ഈ ലിങ്ക് നേരത്തേ ഉപയോഗിച്ചു. ആപ്പിൽ പുതിയത് ഉണ്ടാക്കുക.", "This link was already used. Create a new one in the app."),
    whichMonth: two("ഏത് മാസം?", "Which month?"),
    whichDate: (month: string) => two(`${month}-ലെ ഏത് തീയതി? ഒരു തീയതി അമർത്തുക, അല്ലെങ്കിൽ ടൈപ്പ് ചെയ്യുക (ഉദാ. 15).`, `Which date in ${month}? Tap a date, or type it (for example 15).`),
    otherDate: `‹ ${two("മറ്റൊരു തീയതി", "Other date")}`,
    months: two("മാസങ്ങൾ", "Months"),
    notUnderstood: two("ക്ഷമിക്കണം, മനസ്സിലായില്ല.", "Sorry, I did not understand that."),
    finishedNotYours: two("ഈ പരിപാടി കഴിഞ്ഞു, അല്ലെങ്കിൽ ഇനി നിങ്ങൾക്ക് മാറ്റാനാവില്ല.", "This programme has finished or is no longer yours to update."),
    howManyMore: (title: string, min: number, max: number) =>
      `⏱ “${t(title)}”: ${b(two("ഇനി എത്ര മിനിറ്റ് കൂടി?", "how many more minutes?"))}\n${two(`${min} മുതൽ ${max} വരെയുള്ള ഒരു സംഖ്യ ടൈപ്പ് ചെയ്യുക, ഉദാ. 20.`, `Type a number from ${min} to ${max}, for example 20.`)}`,
    notMinutes: (min: number, max: number) =>
      two(`സേവ് ആയില്ല: ${min} മുതൽ ${max} വരെയുള്ള മിനിറ്റല്ല. വീണ്ടും ശ്രമിക്കാൻ “മറ്റൊന്ന്…” അമർത്തുക.`, `Not saved: that is not a number of minutes from ${min} to ${max}. Tap “Other…” again to try once more.`),
    couldNotSave: two("സേവ് ആയില്ല. ആപ്പിൽ തുറന്ന് ശ്രമിക്കുക.", "Could not save. Open the app and try there."),
    saved: two("സേവ് ചെയ്തു.", "Saved."),
    alreadyDone: two("നേരത്തേ ചെയ്തു.", "Already done."),
    done: { start: two("തുടങ്ങി എന്ന് രേഖപ്പെടുത്തി", "marked started"), held: two("നടന്നു എന്ന് രേഖപ്പെടുത്തി", "recorded as held"), done: two("കഴിഞ്ഞു എന്ന് രേഖപ്പെടുത്തി", "marked completed") },
    changed: (title: string, what: string, name: string, at: string) => `✅ “${t(title)}” ${what}\n👤 ${esc(name)} · ${at}`,
    alreadyStatus: (title: string, statusMl: string, statusEn: string) =>
      `ℹ️ “${t(title)}” ${two(`ഇപ്പോൾ തന്നെ ${statusMl} ആണ്. ഒന്നും മാറ്റിയില്ല.`, `is already ${statusEn}. Nothing changed.`)}`,
    alreadyLonger: (title: string, end: Date) =>
      `ℹ️ “${t(title)}” ${two(`നേരത്തേ മാറ്റി: ${formatTime(end)}-ന് കഴിയും. ഒന്നും മാറ്റിയില്ല.`, `was already updated: expected to end ${formatTime(end)}. Nothing changed.`)}`,
    madeLonger: (title: string, minutes: number, end: Date, name: string, at: string) =>
      `⏱ “${t(title)}” ${two(`+${minutes} മിനിറ്റ് നീളും`, `runs over: +${minutes} min`)}\n${two("കഴിയുന്നത്", "Expected to end")} ${b(formatTime(end))}\n👤 ${esc(name)} · ${at}`,
    noExecutive: two("നിങ്ങൾക്ക് ഇതുവരെ ഒരു എക്സിക്യൂട്ടീവിനെയും നൽകിയിട്ടില്ല.", "No executive is assigned to you yet."),
    goodMorning: `☀️ ${b(two("സുപ്രഭാതം", "Good morning"))}`,
    next: {
      label: (title: string) => `⏭ ${b(two(`അടുത്തത്: ${title}`, `Next: ${title}`))}`,
      today: two("ഇന്ന്", "Today"),
      clash: b(`⚠️ ${two("ക്ലാഷ്: അവിടെ എത്താൻ സമയം പോരാ.", "Clash: not enough time to get there.")}`),
      leaveBy: (time: string) => `🚗 ${b(two(`${time}-ന് പുറപ്പെടണം`, `Leave by ${time}`))}`,
      startsAbout: (time: string) => `⏱ ${two(`ഏകദേശം ${time}-ന് തുടങ്ങും.`, `Expected to start about ${time}.`)}`,
      callFromApp: two("ആപ്പിൽ നിന്ന് വിളിക്കുക:", "Call from the app:"),
      nothing: two("അടുത്ത 7 ദിവസം ഒന്നുമില്ല.", "Nothing in the next 7 days."),
      more: (n: number) => two(`+${n} പേർ കൂടി`, `+${n} more`),
    },
    evening: {
      title: (day: string) => b(`🌙 ${two("ദിവസത്തെ ചുരുക്കം", "End of day")} · ${day}`),
      none: two("ഇന്ന് പരിപാടികളില്ല.", "No programmes today."),
      totals: (completed: number, missed: number, off: number) =>
        two(`കഴിഞ്ഞത് ${completed} · രേഖപ്പെടുത്താത്തത് ${missed} · റദ്ദാക്കി/മാറ്റിവച്ചു ${off}`, `Completed ${completed} · Not marked ${missed} · Cancelled/postponed ${off}`),
      ranOver: (n: number, extra: string) => two(`നീണ്ടത് ${n} (+${extra})`, `Ran over ${n} (+${extra})`),
      stillGoing: (title: string, from: string) => `   ▶️ ${two("ഇപ്പോഴും നടക്കുന്നു", "Still going")}: ${t(title)} (${two(`${from} മുതൽ`, `from ${from}`)})`,
      toCome: (title: string, at: string) => `   ⏭ ${two("ഇനി വരാനുള്ളത്", "Still to come")}: ${t(title)} (${at})`,
      notMarked: (title: string, at: string) => `   ❓ ${two("രേഖപ്പെടുത്തിയില്ല", "Not marked")}: ${t(title)} (${at})`,
      tomorrowFirst: (at: string, title: string, venue: string | null) => `📅 ${two("നാളെ ആദ്യം", "Tomorrow first")}: ${b(at)} ${t(title)}${venue ? ` · ${t(venue)}` : ""}`,
      tomorrowNone: `📅 ${two("നാളെ ഒന്നുമില്ല.", "Tomorrow: nothing scheduled.")}`,
      confirmed: `✅ ${two("നാളത്തെ ദിവസം ഉറപ്പിച്ചു.", "Tomorrow is confirmed.")}`,
      changedSince: b(`⚠️ ${two("ഉറപ്പിച്ച ശേഷം നാളത്തെ ദിവസം മാറി. വീണ്ടും നോക്കുക.", "Tomorrow changed after it was confirmed. Please look at it again.")}`),
      notConfirmed: `⏳ ${two("നാളത്തെ ദിവസം ഇതുവരെ ഉറപ്പിച്ചിട്ടില്ല.", "Tomorrow is not confirmed yet.")}`,
    },
    test: (name: string) =>
      `✅ ${b(two(`${name}-നുള്ള ടെസ്റ്റ് സന്ദേശം`, `Test message for ${name}`))}\n${two("Executive Suite-ന്റെ ഓർമ്മപ്പെടുത്തലുകളും അലേർട്ടുകളും ഈ ചാറ്റിൽ വരും.", "Reminders and alerts from Executive Suite will arrive in this chat.")}\n${two("ഇത് കിട്ടിയെങ്കിൽ താഴെ “കിട്ടി” അമർത്തുക.", "If you got this, tap “I got it” below.")}`,
    /** The button under a test message; the tap shows the office that this chat really gets messages. */
    gotIt: `👍 ${two("കിട്ടി", "I got it")}`,
    testReceived: (name: string) => `✅ ${b(two(`${name}: ടെസ്റ്റ് സന്ദേശം കിട്ടി`, `${name}: test message received`))}\n${two("സന്ദേശങ്ങൾ ഈ ചാറ്റിൽ വരും.", "Messages arrive in this chat.")}`,
    testThanks: two("നന്ദി. ടെസ്റ്റ് രേഖപ്പെടുത്തി.", "Thank you. The test is recorded."),
    confirmedLink: (name: string) => `✅ ${b(two(`Executive Suite-ൽ ${name} ആയി ബന്ധിപ്പിച്ചു`, `Linked to Executive Suite as ${name}`))}\n${two("ഷെഡ്യൂളിന് “today” അല്ലെങ്കിൽ “tomorrow” എന്ന് ടൈപ്പ് ചെയ്യുക.", "Type “today” or “tomorrow” for the schedule.")}`,
  };
}
export type BotWords = ReturnType<typeof botWords>;
