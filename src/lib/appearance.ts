// Where the browser stores the theme and glow, and what applies when nothing is
// stored. ThemeProvider, GlowProvider and the script below share these.
export const THEME_STORAGE_KEY = "thegridcn-theme";
export const GLOW_STORAGE_KEY = "thegridcn-glow";
export const DEFAULT_THEME = "tron";
export const DEFAULT_GLOW = "light";

/**
 * Runs in the page's head, before the browser draws anything, so the stored theme
 * and glow never flash in after the defaults.
 */
export const THEME_SCRIPT = `try{var d=document.documentElement.dataset;d.theme=localStorage.getItem('${THEME_STORAGE_KEY}')||'${DEFAULT_THEME}';d.glow=localStorage.getItem('${GLOW_STORAGE_KEY}')||'${DEFAULT_GLOW}'}catch(e){}`;
