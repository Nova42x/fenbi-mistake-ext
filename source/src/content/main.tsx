import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { DirectionProvider } from "@/components/foundations/direction/direction";
import { WorkbenchApp } from "./WorkbenchApp";
import compiledCss from "@/styles/extension.css?inline";

function registerDocumentHelpers(css: string) {
  // 1. Scroll-lock & 16px root font-size safeguard ONLY while workbench is active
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

  // 2. Register Tailwind v4 @property rules on document so typed custom properties work inside Shadow DOM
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

  // Rewrite :root → :host, :root so BoardUI & Tailwind v4 CSS variables resolve inside ShadowRoot
  const shadowCss = compiledCss.replace(/:root\b/g, ":host, :root");
  const styleEl = document.createElement("style");
  styleEl.textContent = shadowCss;
  shadow.appendChild(styleEl);

  const mountEl = document.createElement("div");
  mountEl.id = "fbwb-shadow-root";
  shadow.appendChild(mountEl);

  createRoot(mountEl).render(
    <StrictMode>
      <DirectionProvider locale="zh-CN">
        <WorkbenchApp />
      </DirectionProvider>
    </StrictMode>,
  );
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", mountWorkbench, { once: true });
} else {
  mountWorkbench();
}
