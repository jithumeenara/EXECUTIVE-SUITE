// Whether the mascot speaks aloud: on this device only, and off until somebody chooses it in Settings
// (owner, 1 Jan 2027: no button on the picture itself).

const KEY = "es.mascot.voice";
const EVENT = "es-mascot-voice";

export const voice = {
  subscribe(changed: () => void) {
    window.addEventListener(EVENT, changed);
    window.addEventListener("storage", changed);
    return () => {
      window.removeEventListener(EVENT, changed);
      window.removeEventListener("storage", changed);
    };
  },
  on() {
    try {
      return localStorage.getItem(KEY) === "1";
    } catch {
      return false;
    }
  },
  /** False: this browser keeps nothing (private mode). */
  set(on: boolean) {
    try {
      if (on) localStorage.setItem(KEY, "1");
      else localStorage.removeItem(KEY);
    } catch {
      return false;
    }
    window.dispatchEvent(new Event(EVENT));
    return true;
  },
};
