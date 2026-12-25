// Theme: System, Light or Dark, kept in this browser only (no server call, no database): a phone can
// be dark while the office computer is light.
export const THEME_KEY = "es.theme.v1";
export const THEME_EVENT = "es-theme";
export const THEMES = ["system", "light", "dark"] as const;
export type Theme = (typeof THEMES)[number];

/** Anything else that is stored (or nothing) means: follow the device. */
export const parseTheme = (raw: unknown): Theme => (raw === "light" || raw === "dark" ? raw : "system");

/** The browser's own bar has the colour of the page (--bg in globals.css). */
export const BAR = { light: "#ffffff", dark: "#15171b" } as const;

/**
 * Runs in <head> before the first paint, and again when the choice changes here (THEME_EVENT), in
 * another tab (storage) or on the device. It sets data-theme on <html>; the colour tokens follow it
 * through color-scheme. Constant text: nothing from a person or a request goes in.
 */
export const THEME_SCRIPT = `(function(){
var mq=window.matchMedia("(prefers-color-scheme: dark)");
function apply(){var c=null;try{c=localStorage.getItem(${JSON.stringify(THEME_KEY)})}catch(e){}
var d=c==="dark"||(c!=="light"&&mq.matches);
document.documentElement.dataset.theme=d?"dark":"light";
var m=document.querySelectorAll('meta[name="theme-color"]');
for(var i=0;i<m.length;i++)m[i].setAttribute("content",d?"${BAR.dark}":"${BAR.light}")}
apply();
document.addEventListener("DOMContentLoaded",apply);
mq.addEventListener("change",apply);
window.addEventListener("storage",apply);
window.addEventListener("${THEME_EVENT}",apply);
})()`;
