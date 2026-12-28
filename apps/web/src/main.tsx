import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { startInterface } from "./i18n"; // initialises i18next before any component calls t()
import "./index.css";
import "./theme/daylight.css";
import App from "./App";
import { ThemeProvider } from "./theme/ThemeProvider";
import { startIcon } from "./theme/app-icon";
import { startLook } from "./theme/look";
import { SessionProvider } from "./auth/SessionProvider";
import { ensureLoopbackHost } from "./auth/client";
import { API_BASE } from "./lib/api";
import { normalizeLegacyRoutes } from "./lib/routes";

// In dev, canonicalise the host to 127.0.0.1 before rendering (and before any
// OAuth state is created); if a redirect is underway, don't mount.
if (!ensureLoopbackHost()) {
  normalizeLegacyRoutes();
  startLook();
  startIcon();
  startInterface(API_BASE);
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <ThemeProvider>
        <SessionProvider>
          <App />
        </SessionProvider>
      </ThemeProvider>
    </StrictMode>,
  );
}
