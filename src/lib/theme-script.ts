/**
 * Runs in the page's head, before the browser draws anything, so the stored theme
 * and glow never flash in after the defaults. The keys and defaults are those of
 * ThemeProvider and GlowProvider.
 */
export const THEME_SCRIPT = `try{var d=document.documentElement.dataset;d.theme=localStorage.getItem('thegridcn-theme')||'tron';d.glow=localStorage.getItem('thegridcn-glow')||'light'}catch(e){}`;
