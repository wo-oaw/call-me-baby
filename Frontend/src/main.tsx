import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import CallMeBabyApp from "../CallMeBabyApp";
import "../globals.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <CallMeBabyApp />
  </StrictMode>,
);
