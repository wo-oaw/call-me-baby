import type {
  CallRole,
  CanvasSnapshot,
  CanvasSnapshotObject,
  CanvasSnapshotRequest,
} from "../../api/callRooms";

export const CANVAS_SNAPSHOT_DEBOUNCE_MS = 1_500;
export const LOCAL_CANVAS_SNAPSHOT_RETENTION_MS = 2 * 60 * 60 * 1_000;
export const CANVAS_RASTER_OBJECT_TYPE = "raster";

const DATABASE_NAME = "callmebaby-call-canvas";
const DATABASE_VERSION = 1;
const STORE_NAME = "snapshots";
const LOCAL_SCHEMA_VERSION = 1;

export type CanvasRasterObject = {
  type: typeof CANVAS_RASTER_OBJECT_TYPE;
  dataUrl: string;
  hasDrawing: boolean;
};

export type LocalCanvasSnapshot = CanvasSnapshot & {
  schemaVersion: typeof LOCAL_SCHEMA_VERSION;
  childId: number;
  role: CallRole;
  expiresAt: string;
};

const memorySnapshots = new Map<string, LocalCanvasSnapshot>();

export function canvasSnapshotStorageKey(
  callRoomId: number,
  childId: number,
  role: CallRole,
) {
  return `${callRoomId}:${childId}:${role}`;
}

export function createRasterSnapshotObject(
  dataUrl: string,
  hasDrawing: boolean,
): CanvasRasterObject {
  return {
    type: CANVAS_RASTER_OBJECT_TYPE,
    dataUrl,
    hasDrawing,
  };
}

export function readRasterSnapshotObject(
  objects: CanvasSnapshotObject[] | unknown,
): CanvasRasterObject | null {
  if (!Array.isArray(objects)) return null;
  const raster = objects.find(
    (object) =>
      typeof object === "object" &&
      object !== null &&
      "type" in object &&
      object.type === CANVAS_RASTER_OBJECT_TYPE,
  );
  if (
    !raster ||
    typeof raster.dataUrl !== "string" ||
    !raster.dataUrl.startsWith("data:image/png;base64,") ||
    typeof raster.hasDrawing !== "boolean"
  ) {
    return null;
  }
  return {
    type: CANVAS_RASTER_OBJECT_TYPE,
    dataUrl: raster.dataUrl,
    hasDrawing: raster.hasDrawing,
  };
}

export function chooseLatestCanvasSnapshot<T extends CanvasSnapshot>(
  first: T | null,
  second: T | null,
): T | null {
  if (!first) return second;
  if (!second) return first;
  if (first.version !== second.version) {
    return first.version > second.version ? first : second;
  }
  return Date.parse(first.savedAt) >= Date.parse(second.savedAt)
    ? first
    : second;
}

export function isLocalCanvasSnapshotCompatible(
  snapshot: LocalCanvasSnapshot,
  access: { callRoomId: number; childId: number; role: CallRole },
  now = Date.now(),
) {
  return (
    snapshot.schemaVersion === LOCAL_SCHEMA_VERSION &&
    Number.isInteger(snapshot.callRoomId) &&
    snapshot.callRoomId > 0 &&
    snapshot.callRoomId === access.callRoomId &&
    Number.isInteger(snapshot.childId) &&
    snapshot.childId > 0 &&
    snapshot.childId === access.childId &&
    (snapshot.role === "PARENT" || snapshot.role === "CHILD") &&
    snapshot.role === access.role &&
    Number.isInteger(snapshot.version) &&
    snapshot.version > 0 &&
    Number.isInteger(snapshot.width) &&
    snapshot.width > 0 &&
    Number.isInteger(snapshot.height) &&
    snapshot.height > 0 &&
    typeof snapshot.savedAt === "string" &&
    Number.isFinite(Date.parse(snapshot.savedAt)) &&
    typeof snapshot.expiresAt === "string" &&
    Number.isFinite(Date.parse(snapshot.expiresAt)) &&
    Date.parse(snapshot.expiresAt) > now &&
    readRasterSnapshotObject(snapshot.objects) !== null
  );
}

function openDatabase(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function runStoreRequest<T>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T | null> {
  return openDatabase().then((database) => {
    if (!database) return null;
    return new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, mode);
      const request = operation(transaction.objectStore(STORE_NAME));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      transaction.oncomplete = () => database.close();
      transaction.onerror = () => {
        database.close();
        reject(transaction.error);
      };
    });
  });
}

export async function saveLocalCanvasSnapshot(
  snapshot: Omit<LocalCanvasSnapshot, "schemaVersion" | "expiresAt">,
  now = Date.now(),
) {
  const stored: LocalCanvasSnapshot = {
    ...snapshot,
    schemaVersion: LOCAL_SCHEMA_VERSION,
    expiresAt: new Date(now + LOCAL_CANVAS_SNAPSHOT_RETENTION_MS).toISOString(),
  };
  const key = canvasSnapshotStorageKey(
    stored.callRoomId,
    stored.childId,
    stored.role,
  );
  memorySnapshots.set(key, stored);
  await runStoreRequest("readwrite", (store) => store.put(stored, key));
  return stored;
}

export async function getLocalCanvasSnapshot(access: {
  callRoomId: number;
  childId: number;
  role: CallRole;
}) {
  const key = canvasSnapshotStorageKey(
    access.callRoomId,
    access.childId,
    access.role,
  );
  const stored =
    (await runStoreRequest<LocalCanvasSnapshot>("readonly", (store) =>
      store.get(key),
    )) ?? memorySnapshots.get(key) ?? null;
  if (!stored) return null;
  if (isLocalCanvasSnapshotCompatible(stored, access)) return stored;
  await deleteLocalCanvasSnapshot(access);
  return null;
}

export async function deleteLocalCanvasSnapshot(access: {
  callRoomId: number;
  childId: number;
  role: CallRole;
}) {
  const key = canvasSnapshotStorageKey(
    access.callRoomId,
    access.childId,
    access.role,
  );
  memorySnapshots.delete(key);
  await runStoreRequest("readwrite", (store) => store.delete(key));
}

export class SerialCanvasSnapshotSaver {
  private tail: Promise<void> = Promise.resolve();
  private pendingByVersion = new Map<number, Promise<void>>();

  enqueue(
    snapshot: CanvasSnapshotRequest,
    save: (snapshot: CanvasSnapshotRequest) => Promise<unknown>,
  ) {
    const pending = this.pendingByVersion.get(snapshot.version);
    if (pending) return pending;

    const task = this.tail
      .catch(() => undefined)
      .then(() => save(snapshot))
      .then(() => undefined);
    this.tail = task;
    this.pendingByVersion.set(snapshot.version, task);
    void task.finally(() => {
      if (this.pendingByVersion.get(snapshot.version) === task) {
        this.pendingByVersion.delete(snapshot.version);
      }
    }).catch(() => undefined);
    return task;
  }

  flush() {
    return this.tail;
  }
}

export function createSingleFlightFinalizer<T>(
  finalize: () => Promise<T>,
) {
  let pending: Promise<T> | null = null;
  return () => {
    if (pending) return pending;
    const task = finalize();
    pending = task;
    void task.finally(() => {
      if (pending === task) pending = null;
    }).catch(() => undefined);
    return task;
  };
}
