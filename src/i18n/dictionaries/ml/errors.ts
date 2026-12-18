import type { Strings } from "../../index";
import type { errors as en } from "../en/errors";

export const errors: Strings<typeof en> = {
  notAllowed: "ഇത് ചെയ്യാൻ അനുവാദമില്ല",
  wrong: "എന്തോ കുഴപ്പം പറ്റി",
  tryLater: "ഒന്നുകൂടി ശ്രമിക്കുക. ആവർത്തിച്ചാൽ അഡ്മിനെ അറിയിക്കുക.",
  reference: "റഫറൻസ്: {digest}",
  tryAgain: "വീണ്ടും ശ്രമിക്കുക",
  dashboard: "ഡാഷ്ബോർഡിലേക്ക് പോകുക",
  notFoundTitle: "പേജ് കണ്ടില്ല",
  notFoundText: "ഇത് ഒഴിവാക്കിയിരിക്കാം, അല്ലെങ്കിൽ ഇത് കാണാൻ നിങ്ങൾക്ക് അനുവാദമില്ലായിരിക്കാം.",
};
