import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { MistakesApp } from "./MistakesApp";
import "@/styles/globals.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <MistakesApp />
  </StrictMode>,
);
