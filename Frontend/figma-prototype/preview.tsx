import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { CallMeBabyPrototype } from "./index";

const rootElement = document.getElementById("root");

if (rootElement === null) {
  throw new Error("Prototype preview root element was not found.");
}

createRoot(rootElement).render(
  <StrictMode>
    <CallMeBabyPrototype />
  </StrictMode>,
);
