export type FaceInferenceSchedulerMode = "shared-round-robin" | "legacy";

export const FACE_INFERENCE_SCHEDULER_MODE =
  "shared-round-robin" as FaceInferenceSchedulerMode;
export const SHARED_FACE_INFERENCE_MAX_FPS = 28;
export const SHARED_FACE_INFERENCE_INTERVAL_MS =
  1000 / SHARED_FACE_INFERENCE_MAX_FPS;

export type FaceInferenceReadiness = "inactive" | "waiting" | "ready";

type FaceInferenceParticipant = {
  source: string;
  getReadiness: (rafTimestamp: number) => FaceInferenceReadiness;
  execute: (rafTimestamp: number) => boolean | Promise<boolean>;
};

type RegisteredParticipant = FaceInferenceParticipant & {
  id: number;
};

export type FaceInferenceSchedulerRegistration = {
  unregister: () => void;
  wake: () => void;
};

export type FaceInferenceSchedulerDiagnostics = {
  mode: FaceInferenceSchedulerMode;
  grantedBySource: Record<string, number>;
  inferenceBySource: Record<string, number>;
  skippedBySource: Record<string, number>;
  sameRafInferenceCount: number;
};

const participants = new Map<number, RegisteredParticipant>();
let nextParticipantId = 1;
let animationFrameId: number | null = null;
let inferenceInFlight = false;
let lastGrantedParticipantId: number | null = null;
let nextGrantAt: number | null = null;

let grantedBySource: Record<string, number> = {};
let inferenceBySource: Record<string, number> = {};
let skippedBySource: Record<string, number> = {};
let sameRafInferenceCount = 0;
let lastInferenceRafTimestamp: number | null = null;

function incrementCounter(counter: Record<string, number>, source: string) {
  counter[source] = (counter[source] ?? 0) + 1;
}

function cancelScheduledFrame() {
  if (animationFrameId === null) return;
  window.cancelAnimationFrame(animationFrameId);
  animationFrameId = null;
}

function resetSchedulerStateWhenEmpty() {
  if (participants.size > 0) return;
  cancelScheduledFrame();
  lastGrantedParticipantId = null;
  nextGrantAt = null;
}

function scheduleFrame() {
  if (
    participants.size === 0 ||
    inferenceInFlight ||
    animationFrameId !== null
  ) {
    return;
  }
  animationFrameId = window.requestAnimationFrame(runSchedulerFrame);
}

function chooseRoundRobinParticipant(
  readyParticipantIds: Set<number>,
): RegisteredParticipant | null {
  const registered = [...participants.values()];
  if (registered.length === 0 || readyParticipantIds.size === 0) return null;

  const lastIndex = lastGrantedParticipantId === null
    ? -1
    : registered.findIndex(({ id }) => id === lastGrantedParticipantId);

  for (let offset = 1; offset <= registered.length; offset += 1) {
    const index = (lastIndex + offset + registered.length) % registered.length;
    const candidate = registered[index];
    if (readyParticipantIds.has(candidate.id)) return candidate;
  }

  return null;
}

function isGrantDue(now: number) {
  return nextGrantAt === null || now >= nextGrantAt;
}

function advanceGrantDeadline(now: number) {
  if (
    nextGrantAt === null ||
    now - nextGrantAt > SHARED_FACE_INFERENCE_INTERVAL_MS
  ) {
    nextGrantAt = now + SHARED_FACE_INFERENCE_INTERVAL_MS;
    return;
  }

  nextGrantAt += SHARED_FACE_INFERENCE_INTERVAL_MS;
}

async function runSchedulerFrame(rafTimestamp: number) {
  animationFrameId = null;
  if (participants.size === 0 || inferenceInFlight) return;

  const readinessByParticipant = new Map<number, FaceInferenceReadiness>();
  participants.forEach((participant) => {
    try {
      readinessByParticipant.set(
        participant.id,
        participant.getReadiness(rafTimestamp),
      );
    } catch {
      readinessByParticipant.set(participant.id, "inactive");
    }
  });

  const shouldKeepPolling = [...readinessByParticipant.values()].some(
    (readiness) => readiness !== "inactive",
  );
  const readyParticipantIds = new Set(
    [...readinessByParticipant.entries()]
      .filter(([, readiness]) => readiness === "ready")
      .map(([id]) => id),
  );

  const now = performance.now();
  const selected = isGrantDue(now)
    ? chooseRoundRobinParticipant(readyParticipantIds)
    : null;

  readyParticipantIds.forEach((id) => {
    if (id === selected?.id) return;
    const participant = participants.get(id);
    if (participant) incrementCounter(skippedBySource, participant.source);
  });

  if (!selected) {
    if (shouldKeepPolling) scheduleFrame();
    return;
  }

  lastGrantedParticipantId = selected.id;
  advanceGrantDeadline(now);
  incrementCounter(grantedBySource, selected.source);
  inferenceInFlight = true;

  let inferenceExecuted = false;
  try {
    inferenceExecuted = await selected.execute(rafTimestamp);
  } catch {
    inferenceExecuted = false;
  } finally {
    inferenceInFlight = false;

    if (inferenceExecuted) {
      incrementCounter(inferenceBySource, selected.source);
      if (lastInferenceRafTimestamp === rafTimestamp) {
        sameRafInferenceCount += 1;
      }
      lastInferenceRafTimestamp = rafTimestamp;
    } else {
      incrementCounter(skippedBySource, selected.source);
    }

    if (participants.size > 0) scheduleFrame();
  }
}

export function registerFaceInferenceParticipant(
  participant: FaceInferenceParticipant,
): FaceInferenceSchedulerRegistration {
  const id = nextParticipantId;
  nextParticipantId += 1;
  participants.set(id, { ...participant, id });
  let registered = true;
  scheduleFrame();

  return {
    unregister: () => {
      if (!registered) return;
      registered = false;
      participants.delete(id);
      if (lastGrantedParticipantId === id) lastGrantedParticipantId = null;
      resetSchedulerStateWhenEmpty();
    },
    wake: () => {
      if (!registered || !participants.has(id)) return;
      scheduleFrame();
    },
  };
}

export function resetFaceInferenceSchedulerDiagnostics() {
  grantedBySource = {};
  inferenceBySource = {};
  skippedBySource = {};
  sameRafInferenceCount = 0;
  lastInferenceRafTimestamp = null;
}

export function getFaceInferenceSchedulerDiagnostics(): FaceInferenceSchedulerDiagnostics {
  return {
    mode: FACE_INFERENCE_SCHEDULER_MODE,
    grantedBySource: { ...grantedBySource },
    inferenceBySource: { ...inferenceBySource },
    skippedBySource: { ...skippedBySource },
    sameRafInferenceCount,
  };
}
