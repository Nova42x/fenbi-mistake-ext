import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { DirectionProvider } from "@/components/foundations/direction/direction";
import { PopupApp } from "./PopupApp";
import "@/styles/extension.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <DirectionProvider locale="zh-CN">
      <PopupApp />
    </DirectionProvider>
  </StrictMode>,
);
