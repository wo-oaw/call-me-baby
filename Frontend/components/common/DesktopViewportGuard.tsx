import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

export const MINIMUM_PC_VIEWPORT_WIDTH = 1280;

export function isDesktopViewportTooNarrow(viewportWidth: number) {
  return viewportWidth < MINIMUM_PC_VIEWPORT_WIDTH;
}

export function DesktopViewportGuard() {
  const [blocked, setBlocked] = useState(() =>
    typeof window !== "undefined" &&
    isDesktopViewportTooNarrow(window.innerWidth),
  );

  useEffect(() => {
    const mediaQuery = window.matchMedia(
      `(max-width: ${MINIMUM_PC_VIEWPORT_WIDTH - 1}px)`,
    );
    const syncViewport = () => setBlocked(mediaQuery.matches);

    syncViewport();
    mediaQuery.addEventListener("change", syncViewport);
    return () => mediaQuery.removeEventListener("change", syncViewport);
  }, []);

  useEffect(() => {
    const root = document.getElementById("root");

    if (blocked) {
      root?.setAttribute("inert", "");
      root?.setAttribute("aria-hidden", "true");
      document.body.classList.add("desktop-viewport-blocked");
    } else {
      root?.removeAttribute("inert");
      root?.removeAttribute("aria-hidden");
      document.body.classList.remove("desktop-viewport-blocked");
    }

    return () => {
      root?.removeAttribute("inert");
      root?.removeAttribute("aria-hidden");
      document.body.classList.remove("desktop-viewport-blocked");
    };
  }, [blocked]);

  if (!blocked || typeof document === "undefined") return null;

  return createPortal(
    <div className="desktop-viewport-backdrop">
      <section
        aria-describedby="desktop-viewport-description"
        aria-labelledby="desktop-viewport-title"
        aria-modal="true"
        className="desktop-viewport-dialog"
        role="alertdialog"
      >
        <div aria-hidden="true" className="desktop-viewport-mark">PC</div>
        <h1 id="desktop-viewport-title">PC 화면에서 이용해 주세요</h1>
        <p id="desktop-viewport-description">
          이 사이트는 PC 전용 서비스예요.
          <br />
          브라우저 창을 전체 화면으로 넓혀서 이용해 주세요.
        </p>
      </section>
    </div>,
    document.body,
  );
}
