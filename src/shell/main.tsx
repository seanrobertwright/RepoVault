import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles";
import { saveApiDownloads } from "./desktop";
import { createShell, Shell } from "./shell";

saveApiDownloads();
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Shell {...createShell()} />
  </StrictMode>,
);
