import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { WorkbenchApp } from "./WorkbenchApp";
import compiledCss from "@/styles/globals.css?inline";

function registerDocumentHelpers(css: string) {
  if (!document.getElementById("fbwb-host-lock-style")) {
    const lockStyle = document.createElement("style");
    lockStyle.id = "fbwb-host-lock-style";
    lockStyle.textContent = `
      html.fbwb-lock, html.fbwb-lock body {
        overflow: hidden !important;
      }
      html.fbwb-lock {
        font-size: 16px !important;
      }
    `;
    document.head.appendChild(lockStyle);
  }

  if (!document.getElementById("fbwb-tw-properties")) {
    const propMatches = css.match(/@property\s+[^{]+\{[^}]*\}/g);
    if (propMatches && propMatches.length) {
      const propStyle = document.createElement("style");
      propStyle.id = "fbwb-tw-properties";
      propStyle.textContent = propMatches.join("\n");
      document.head.appendChild(propStyle);
    }
  }
}

function mountWorkbench() {
  if (document.getElementById("fbwb-host")) return;
  registerDocumentHelpers(compiledCss);

  const host = document.createElement("div");
  host.id = "fbwb-host";
  document.body.appendChild(host);

  const shadow = host.attachShadow({ mode: "open" });
  const shadowCss = compiledCss.replace(/:root\b/g, ":host, :root");
  const styleEl = document.createElement("style");
  styleEl.textContent = shadowCss;
  shadow.appendChild(styleEl);

  const mountEl = document.createElement("div");
  mountEl.id = "fbwb-shadow-root";
  shadow.appendChild(mountEl);

  createRoot(mountEl).render(
    <StrictMode>
      <WorkbenchApp />
    </StrictMode>,
  );
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", mountWorkbench, { once: true });
} else {
  mountWorkbench();
}
