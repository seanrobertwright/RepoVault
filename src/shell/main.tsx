import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/orbitron/index.css";
import "@fontsource-variable/fira-code/index.css";
import "@fontsource/rajdhani/latin-300.css";
import "@fontsource/rajdhani/latin-400.css";
import "@fontsource/rajdhani/latin-500.css";
import "@fontsource/rajdhani/latin-600.css";
import "@fontsource/rajdhani/latin-700.css";
import "@/app/globals.css";
import "./fonts.css";
import { createShell, Shell } from "./shell";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Shell {...createShell()} />
  </StrictMode>,
);
