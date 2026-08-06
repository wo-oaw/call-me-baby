import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { DesktopViewportGuard } from "../components/common/DesktopViewportGuard";
import { ParentVideoCallPage } from "../pages/ParentVideoCallPage";
import "../globals.css";

const rootElement = document.getElementById("root");

if (rootElement === null) {
  throw new Error("Parent video call prototype root element was not found.");
}

createRoot(rootElement).render(
  <StrictMode>
    <>
      <DesktopViewportGuard />
      <BrowserRouter>
        <ParentVideoCallPage
          childName={new URLSearchParams(window.location.search).get("childName") ?? undefined}
        />
      </BrowserRouter>
    </>
  </StrictMode>,
);
