/** Made by the Vite plugin in about-repovault.ts. */
declare module "virtual:about-repovault" {
  export const version: string;
  /** The text of RepoVault's own licence. */
  export const licence: string;
}

/** Vite gives the text of the file. */
declare module "*.md?raw" {
  const text: string;
  export default text;
}
