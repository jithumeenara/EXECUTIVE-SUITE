// Light, dark or the device's own setting. Kept in this browser only (a phone can be dark while the
// office computer is light), so it works before sign-in and needs no database.

export const THEME_KEY = "es.theme.v1";
export const THEME_EVENT = "es-theme";
export const THEMES = ["system", "light", "dark"] as const;
export type Theme = (typeof THEMES)[number];

/** Anything else that is stored (or nothing) means: follow the device. */
export const parseTheme = (raw: unknown): Theme => (raw === "light" || raw === "dark" ? raw : "system");

/** The browser's own bar takes the colour of the app's top bar (`surface` in globals.css). */
export const BAR_COLOUR = { light: "#ffffff", dark: "#191d24" } as const;

/**
 * Runs in <head> before the first paint, so a dark page never flashes white. It sets
 * `data-theme` on <html>, and sets it again when the choice changes here (THEME_EVENT), in another
 * tab (`storage`) or on the device. `now` is a choice the browser refused to store, else null. Constant text: nothing from a user or a request goes in.
 */
export const THEME_SCRIPT = `(function(){
var mq=window.matchMedia("(prefers-color-scheme: dark)"),now=null;
function read(){if(now)return now;try{return localStorage.getItem("${THEME_KEY}")}catch(e){return null}}
function apply(){var c=read(),d=c==="dark"||(c!=="light"&&mq.matches);
document.documentElement.setAttribute("data-theme",d?"dark":"light");
var m=document.querySelectorAll('meta[name="theme-color"]');
for(var i=0;i<m.length;i++)m[i].setAttribute("content",d?"${BAR_COLOUR.dark}":"${BAR_COLOUR.light}")}
apply();
document.addEventListener("DOMContentLoaded",apply);
if(mq.addEventListener)mq.addEventListener("change",apply);
window.addEventListener("storage",apply);
window.addEventListener("${THEME_EVENT}",function(e){now=e.detail;apply()});
})()`;
