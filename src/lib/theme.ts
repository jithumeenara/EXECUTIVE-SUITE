// Theme: System, Light or Dark, kept in this browser only (no server call, no database).
// The script runs in <head> before the first paint and sets data-theme on <html>; the colour
// tokens in globals.css follow it through color-scheme.
export const THEME_KEY = "es.theme.v1";

export const THEME_SCRIPT = `(function(){try{var v=localStorage.getItem(${JSON.stringify(THEME_KEY)});var r=document.documentElement;if(v==="light"||v==="dark")r.dataset.theme=v;else delete r.dataset.theme}catch(e){}})();`;
