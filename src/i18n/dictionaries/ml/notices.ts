import type { Strings } from "../../index";
import type { notices as en } from "../en/notices";

export const notices: Strings<typeof en> = {
  title: "അറിയിപ്പുകൾ",
  unread: "{count} വായിക്കാത്തവ",
  caughtUp: "എല്ലാം വായിച്ചു",
  markAll: "എല്ലാം വായിച്ചതായി അടയാളപ്പെടുത്തുക",
  filter: "ഫിൽട്ടർ",
  all: "എല്ലാം",
  unreadFilter: "വായിക്കാത്തവ",
  critical: "അടിയന്തരം",
  none: "പുതിയതൊന്നുമില്ല",
  noneHint: "പുതിയ അറിയിപ്പുകൾ ഇവിടെ വരും. തുറന്നാലോ വായിച്ചാലോ അവ 'മുമ്പുള്ളവ'യിലേക്ക് മാറും.",
  earlier: "മുമ്പുള്ളവ",
  noneEarlier: "അടുത്ത് വായിച്ചതൊന്നുമില്ല",
  noneEarlierHint: "കഴിഞ്ഞ {days} ദിവസം തുറന്നതോ വായിച്ചതോ ആയ അറിയിപ്പുകൾ ഇവിടെ കാണാം.",
  new: "പുതിയത്",
  callDriver: "{name}-നെ വിളിക്കുക",
  driver: "ഡ്രൈവർ",
  open: "തുറക്കുക",
  markRead: "വായിച്ചു",
};
