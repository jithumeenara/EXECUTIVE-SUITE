import type { Strings } from "../../index";
import type { health as en } from "../en/health";

export const health: Strings<typeof en> = {
  title: "സെർവറിന്റെ നില",
  desc: "ബാക്കപ്പ്, സർട്ടിഫിക്കറ്റ്, ഡിസ്ക്, അയയ്ക്കാനുള്ള സന്ദേശങ്ങൾ.",
  allWell: "എല്ലാം ശരി",
  look: "ഇത് നോക്കുക",
  notHere: "ഇവിടെ ഇല്ല",
  backup: "അവസാന ബാക്കപ്പ്",
  changes: "അതിനു ശേഷമുള്ള മാറ്റങ്ങൾ",
  drill: "അവസാന പുനഃസ്ഥാപന പരീക്ഷണം",
  certificate: "HTTPS സർട്ടിഫിക്കറ്റ്",
  queue: "Telegram-ലേക്ക് പോകാനുള്ളവ",
  disk: "ഡിസ്കിൽ ബാക്കി സ്ഥലം",
  never: "ഇതുവരെ ഇല്ല",
  ago: "{when}",
  ends: "{date}-ന് തീരും ({days} ദിവസം)",
  ended: "{date}-ന് തീർന്നു",
  percent: "{value}%",
  waiting: "{count}, ഏറ്റവും പഴയത് {time}",
  none: "ഒന്നുമില്ല",
  alertTitle: "സെർവർ നോക്കണം: {what}",
  alertBody: "സിസ്റ്റം ക്രമീകരണം → സെർവറിന്റെ നില തുറക്കുക. {detail}",
};
