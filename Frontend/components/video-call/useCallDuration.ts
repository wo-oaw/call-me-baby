import { useCallback, useEffect, useRef, useState } from "react";
import type { CallTiming } from "../../api/callRooms";

type DurationAnchor = {
  baseElapsedSeconds: number;
  receivedAt: number;
  running: boolean;
};

type UseCallDurationOptions = {
  timing: CallTiming;
  resync?: () => Promise<CallTiming>;
  resyncOnMount?: boolean;
};

export const MINIMUM_DIARY_CALL_DURATION_SECONDS = 60;

export function isCallTooShortForDiary(durationSeconds: number) {
  return durationSeconds < MINIMUM_DIARY_CALL_DURATION_SECONDS;
}

export function calculateCallDurationSeconds(
  anchor: DurationAnchor,
  now: number,
) {
  if (!anchor.running) return anchor.baseElapsedSeconds;
  const elapsedSinceResponse = Math.max(0, now - anchor.receivedAt);
  return anchor.baseElapsedSeconds + Math.floor(elapsedSinceResponse / 1000);
}

export function formatCallDuration(totalSeconds: number) {
  const normalizedSeconds = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(normalizedSeconds / 3600);
  const minutes = Math.floor((normalizedSeconds % 3600) / 60);
  const seconds = normalizedSeconds % 60;

  return [hours, minutes, seconds]
    .map((value) => value.toString().padStart(2, "0"))
    .join(":");
}

function anchorFromTiming(timing: CallTiming, receivedAt: number): DurationAnchor {
  return {
    baseElapsedSeconds: timing.elapsedSeconds,
    receivedAt,
    running: timing.startedAt !== null && timing.endedAt === null,
  };
}

export function useCallDuration({
  timing,
  resync,
  resyncOnMount = false,
}: UseCallDurationOptions) {
  const initialAnchor = useRef(anchorFromTiming(timing, performance.now()));
  const anchorRef = useRef(initialAnchor.current);
  const resyncRef = useRef(resync);
  const syncPromiseRef = useRef<Promise<void> | null>(null);
  const [duration, setDuration] = useState(() =>
    calculateCallDurationSeconds(initialAnchor.current, performance.now()),
  );

  const applyTiming = useCallback((nextTiming: CallTiming) => {
    const nextAnchor = anchorFromTiming(nextTiming, performance.now());
    anchorRef.current = nextAnchor;
    setDuration(nextAnchor.baseElapsedSeconds);
  }, []);

  resyncRef.current = resync;

  useEffect(() => {
    applyTiming(timing);
  }, [
    applyTiming,
    timing.elapsedSeconds,
    timing.endedAt,
    timing.serverNow,
    timing.startedAt,
  ]);

  const resyncDuration = useCallback(() => {
    if (!resyncRef.current) return Promise.resolve();
    if (syncPromiseRef.current) return syncPromiseRef.current;

    const request = resyncRef.current()
      .then(applyTiming)
      .catch(() => {
        // Connection recovery owns user-facing errors. Keep the current
        // monotonic anchor when this best-effort clock resync fails.
      });
    syncPromiseRef.current = request;
    const clearRequest = () => {
      if (syncPromiseRef.current === request) syncPromiseRef.current = null;
    };
    void request.then(clearRequest, clearRequest);
    return request;
  }, [applyTiming]);

  useEffect(() => {
    const updateDuration = () => {
      setDuration(calculateCallDurationSeconds(anchorRef.current, performance.now()));
    };
    const timer = window.setInterval(updateDuration, 250);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (resyncOnMount) void resyncDuration();

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") void resyncDuration();
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [resyncDuration, resyncOnMount]);

  return { duration, resyncDuration };
}
