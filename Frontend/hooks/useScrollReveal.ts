import { useEffect, useRef, useState, type CSSProperties } from "react";

type UseScrollRevealOptions = {
  start?: number;
  end?: number;
  scrub?: boolean;
};

const clamp = (value: number) => Math.min(Math.max(value, 0), 1);
const STAGGER_STEP = 0.28;
const STAGGER_WINDOW = 0.18;

/**
 * Maps an element's viewport position to a 0–1 reveal value. Scrolling back up
 * lowers the value again, so the reveal rewinds instead of remaining complete.
 */
export function useScrollReveal<T extends Element>({
  start = 0.9,
  end = 0.5,
  scrub = false,
}: UseScrollRevealOptions = {}) {
  const ref = useRef<T>(null);
  const currentProgressRef = useRef(0);
  const targetProgressRef = useRef(0);
  const [progress, setProgress] = useState(0);
  const [distance, setDistance] = useState(40);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let measureFrameId: number | null = null;
    let animationFrameId: number | null = null;

    const animateProgress = () => {
      animationFrameId = null;

      const currentProgress = currentProgressRef.current;
      const targetProgress = targetProgressRef.current;
      const nextProgress = currentProgress + (targetProgress - currentProgress) * 0.2;

      if (Math.abs(targetProgress - nextProgress) < 0.002) {
        currentProgressRef.current = targetProgress;
        setProgress(targetProgress);
        return;
      }

      currentProgressRef.current = nextProgress;
      setProgress(nextProgress);
      animationFrameId = window.requestAnimationFrame(animateProgress);
    };

    const updateProgress = () => {
      if (reducedMotion.matches) {
        targetProgressRef.current = 1;
        currentProgressRef.current = 1;
        setProgress(1);
        return;
      }

      if (measureFrameId !== null) return;

      measureFrameId = window.requestAnimationFrame(() => {
        measureFrameId = null;

        const viewportHeight = window.innerHeight || document.documentElement.clientHeight;
        const viewportWidth = window.innerWidth || document.documentElement.clientWidth;
        const elementRect = element.getBoundingClientRect();
        const stickyOffset = Math.max(document.querySelector<HTMLElement>(".landing-header")?.getBoundingClientRect().bottom ?? 0, 0);
        const startLine = scrub ? stickyOffset : viewportHeight * start;
        const endLine = scrub ? viewportHeight - elementRect.height : viewportHeight * end;
        const progressRange = scrub ? Math.max(elementRect.height - viewportHeight + stickyOffset, 1) : Math.max(startLine - endLine, 1);
        const nextProgress = scrub
          ? clamp((startLine - elementRect.top) / progressRange)
          : clamp((startLine - elementRect.top) / progressRange);

        targetProgressRef.current = nextProgress;
        setDistance(viewportWidth <= 560 ? 16 : 24);
        if (animationFrameId === null) animationFrameId = window.requestAnimationFrame(animateProgress);
      });
    };

    updateProgress();
    window.addEventListener("scroll", updateProgress, { passive: true });
    window.addEventListener("resize", updateProgress);
    reducedMotion.addEventListener("change", updateProgress);

    return () => {
      window.removeEventListener("scroll", updateProgress);
      window.removeEventListener("resize", updateProgress);
      reducedMotion.removeEventListener("change", updateProgress);
      if (measureFrameId !== null) window.cancelAnimationFrame(measureFrameId);
      if (animationFrameId !== null) window.cancelAnimationFrame(animationFrameId);
    };
  }, [end, scrub, start]);

  return { distance, progress, ref };
}

export function getScrollRevealStyle(progress: number, distance = 24): CSSProperties {
  return {
    "--scroll-reveal-offset": `${(1 - progress) * distance}px`,
    "--scroll-reveal-progress": progress,
  } as CSSProperties;
}

export function getStaggerScrollProgress(progress: number, index: number) {
  const staggerStart = index * STAGGER_STEP;
  return clamp((progress - staggerStart) / STAGGER_WINDOW);
}
