import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Toaster } from "@/components/base/toast/toast";
import { DirectionProvider } from "@/components/foundations/direction/direction";
import { MistakesApp } from "./MistakesApp";
import "@/styles/extension.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <DirectionProvider locale="zh-CN">
      <MistakesApp />
      <Toaster position="top-right" />
    </DirectionProvider>
  </StrictMode>,
);
