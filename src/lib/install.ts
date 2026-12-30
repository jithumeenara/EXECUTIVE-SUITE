// "Install as an app" (owner, 30 Dec 2026). Android's browser hands the page its own install question, which
// may be shown at a tap only. An iPhone has none: the page says how. Kept in this browser only.
export const INSTALL_EVENT = "es-install";
export const LATER_KEY = "es.install.later.v1";
/** "Later" is quiet for this long. */
const LATER_DAYS = 14;

/** in: already the app. ask: the browser can ask. ios, android: the steps. none: a computer that cannot. */
export type InstallWay = "in" | "ask" | "ios" | "android" | "none";

export function installWay(x: { standalone: boolean; canAsk: boolean; ua: string; touchPoints: number }): InstallWay {
  if (x.standalone) return "in";
  if (x.canAsk) return "ask";
  // An iPad calls itself a Mac; no Mac has a touch screen.
  if (/iPhone|iPad|iPod/.test(x.ua) || (/Macintosh/.test(x.ua) && x.touchPoints > 1)) return "ios";
  return /Android/.test(x.ua) ? "android" : "none";
}

export const saidLater = (raw: string | null, now: number) => {
  const at = Number(raw);
  return !!raw && Number.isFinite(at) && now - at < LATER_DAYS * 86_400_000;
};

/** Runs in <head>: the browser may offer its question before React has started. Constant text. */
export const INSTALL_SCRIPT = `(function(){
function tell(e){window.esInstall=e;window.dispatchEvent(new Event("${INSTALL_EVENT}"))}
window.addEventListener("beforeinstallprompt",function(e){e.preventDefault();tell(e)});
window.addEventListener("appinstalled",function(){tell(null)});
})()`;
