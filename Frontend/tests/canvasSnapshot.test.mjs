import assert from "node:assert/strict";
import test from "node:test";
import {
  LOCAL_CANVAS_SNAPSHOT_RETENTION_MS,
  SerialCanvasSnapshotSaver,
  canvasSnapshotStorageKey,
  chooseLatestCanvasSnapshot,
  createRasterSnapshotObject,
  createSingleFlightFinalizer,
  getLocalCanvasSnapshot,
  isLocalCanvasSnapshotCompatible,
  saveLocalCanvasSnapshot,
} from "../node_modules/.tmp/canvasSnapshot.mjs";

function snapshot(overrides = {}) {
  return {
    callRoomId: 15,
    childId: 3,
    role: "PARENT",
    version: 1,
    width: 1600,
    height: 1200,
    objects: [
      createRasterSnapshotObject("data:image/png;base64,AAAA", true),
    ],
    savedAt: "2026-08-05T00:00:00.000Z",
    ...overrides,
  };
}

test("server and local snapshots are selected by revision before saved time", () => {
  const server = snapshot({ version: 4, savedAt: "2026-08-05T00:00:00.000Z" });
  const local = snapshot({ version: 5, savedAt: "2026-08-04T00:00:00.000Z" });

  assert.equal(chooseLatestCanvasSnapshot(server, local), local);
  assert.equal(
    chooseLatestCanvasSnapshot(
      server,
      snapshot({ version: 4, savedAt: "2026-08-05T00:00:01.000Z" }),
    )?.savedAt,
    "2026-08-05T00:00:01.000Z",
  );
});

test("local snapshots are isolated by room, child, and role without credentials", async () => {
  const stored = await saveLocalCanvasSnapshot(snapshot());

  assert.equal(
    canvasSnapshotStorageKey(15, 3, "PARENT"),
    "15:3:PARENT",
  );
  assert.equal("livekitToken" in stored, false);
  assert.equal("guestSessionToken" in stored, false);
  assert.equal(
    await getLocalCanvasSnapshot({ callRoomId: 16, childId: 3, role: "PARENT" }),
    null,
  );
  assert.equal(
    await getLocalCanvasSnapshot({ callRoomId: 15, childId: 4, role: "PARENT" }),
    null,
  );
  assert.equal(
    await getLocalCanvasSnapshot({ callRoomId: 15, childId: 3, role: "CHILD" }),
    null,
  );
  assert.equal(
    (await getLocalCanvasSnapshot({ callRoomId: 15, childId: 3, role: "PARENT" }))?.version,
    1,
  );
});

test("expired local snapshots are rejected", () => {
  const now = Date.parse("2026-08-05T03:00:00.000Z");
  const stored = {
    ...snapshot(),
    schemaVersion: 1,
    expiresAt: new Date(
      Date.parse("2026-08-05T00:00:00.000Z") +
        LOCAL_CANVAS_SNAPSHOT_RETENTION_MS,
    ).toISOString(),
  };

  assert.equal(
    isLocalCanvasSnapshotCompatible(
      stored,
      { callRoomId: 15, childId: 3, role: "PARENT" },
      now,
    ),
    false,
  );
});

test("temporary snapshot writes are serialized and duplicate revisions share one request", async () => {
  const saver = new SerialCanvasSnapshotSaver();
  const events = [];
  let releaseFirst;
  const firstGate = new Promise((resolve) => {
    releaseFirst = resolve;
  });
  const first = saver.enqueue(snapshot({ version: 1 }), async () => {
    events.push("first-start");
    await firstGate;
    events.push("first-end");
  });
  const duplicate = saver.enqueue(snapshot({ version: 1 }), async () => {
    events.push("duplicate");
  });
  const second = saver.enqueue(snapshot({ version: 2 }), async () => {
    events.push("second");
  });

  assert.equal(first, duplicate);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(events, ["first-start"]);
  releaseFirst();
  await Promise.all([first, second]);
  assert.deepEqual(events, ["first-start", "first-end", "second"]);
});

test("final upload is single-flight and can retry after a failure", async () => {
  let attempts = 0;
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  const finalize = createSingleFlightFinalizer(async () => {
    attempts += 1;
    if (attempts === 1) {
      await gate;
      throw new Error("upload failed");
    }
    return "saved";
  });

  const first = finalize();
  const duplicate = finalize();
  assert.equal(first, duplicate);
  release();
  await assert.rejects(first, /upload failed/);
  assert.equal(await finalize(), "saved");
  assert.equal(attempts, 2);
});
