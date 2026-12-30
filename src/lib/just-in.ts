/** Set in this tab when somebody signs in; the page after it looks for other devices, once. */
export const JUST_IN = "es.justIn";
export const markJustIn = () => {
  try {
    sessionStorage.setItem(JUST_IN, "1");
  } catch {
    // Storage is closed in this browser: no popup, the list is under Settings.
  }
};
