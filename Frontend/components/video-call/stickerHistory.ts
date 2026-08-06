import type { PlacedSticker } from "./StickerStudio";

export const STICKER_HISTORY_LIMIT = 20;

export type StickerActionKind =
  | "add"
  | "delete"
  | "move"
  | "resize"
  | "replace-filter"
  | "replace-background"
  | "clear-all";

export type StickerHistoryAction = {
  actionId: string;
  kind: StickerActionKind;
  before: PlacedSticker[];
  after: PlacedSticker[];
};

export type StickerHistoryState = {
  past: StickerHistoryAction[];
  future: StickerHistoryAction[];
};

export const EMPTY_STICKER_HISTORY: StickerHistoryState = {
  past: [],
  future: [],
};

function copyStickers(stickers: readonly PlacedSticker[]) {
  return stickers.map((sticker) => ({ ...sticker }));
}

export function createStickerHistoryAction(
  kind: StickerActionKind,
  before: readonly PlacedSticker[],
  after: readonly PlacedSticker[],
  actionId: string,
): StickerHistoryAction {
  return {
    actionId,
    kind,
    before: copyStickers(before),
    after: copyStickers(after),
  };
}

export function recordStickerAction(
  history: StickerHistoryState,
  action: StickerHistoryAction,
): StickerHistoryState {
  return {
    past: [...history.past, action].slice(-STICKER_HISTORY_LIMIT),
    future: [],
  };
}

export function undoStickerAction(history: StickerHistoryState): {
  history: StickerHistoryState;
  stickers: PlacedSticker[] | null;
} {
  const action = history.past.at(-1);
  if (!action) return { history, stickers: null };

  return {
    history: {
      past: history.past.slice(0, -1),
      future: [action, ...history.future],
    },
    stickers: copyStickers(action.before),
  };
}

export function redoStickerAction(history: StickerHistoryState): {
  history: StickerHistoryState;
  stickers: PlacedSticker[] | null;
} {
  const [action, ...future] = history.future;
  if (!action) return { history, stickers: null };

  return {
    history: {
      past: [...history.past, action].slice(-STICKER_HISTORY_LIMIT),
      future,
    },
    stickers: copyStickers(action.after),
  };
}

export function createCommandId(prefix: string) {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
