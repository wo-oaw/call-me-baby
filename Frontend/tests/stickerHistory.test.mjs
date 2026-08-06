import assert from "node:assert/strict";
import test from "node:test";

import {
  EMPTY_STICKER_HISTORY,
  STICKER_HISTORY_LIMIT,
  createStickerHistoryAction,
  recordStickerAction,
  redoStickerAction,
  undoStickerAction,
} from "../node_modules/.tmp/stickerHistory.mjs";

function sticker(id, optionId = "background-crown") {
  return {
    id,
    optionId,
    emoji: "test",
    target: "parent",
    x: 50,
    y: 50,
    anchor: optionId.startsWith("animal-") ? "center" : "free",
    offsetX: 0,
    offsetY: 0,
    size: 1,
  };
}

test("새 행동은 redo 기록을 비운다", () => {
  const first = createStickerHistoryAction("add", [], [sticker("one")], "one");
  const recorded = recordStickerAction(EMPTY_STICKER_HISTORY, first);
  const undone = undoStickerAction(recorded);
  assert.equal(undone.history.future.length, 1);

  const second = createStickerHistoryAction(
    "add",
    [],
    [sticker("two")],
    "two",
  );
  const next = recordStickerAction(undone.history, second);
  assert.equal(next.future.length, 0);
  assert.deepEqual(next.past.map(({ actionId }) => actionId), ["two"]);
});

test("모두 지우기를 되돌리면 필터와 배경 스티커가 함께 복원된다", () => {
  const before = [
    sticker("animal", "animal-cat"),
    sticker("background", "background-crown"),
  ];
  const clear = createStickerHistoryAction("clear-all", before, [], "clear");
  const history = recordStickerAction(EMPTY_STICKER_HISTORY, clear);

  const undone = undoStickerAction(history);
  assert.deepEqual(undone.stickers, before);
  assert.equal(undone.history.past.length, 0);
  assert.equal(undone.history.future.length, 1);

  const redone = redoStickerAction(undone.history);
  assert.deepEqual(redone.stickers, []);
});

test("행동 기록은 최근 20개까지만 유지한다", () => {
  let history = EMPTY_STICKER_HISTORY;
  for (let index = 0; index < STICKER_HISTORY_LIMIT + 5; index += 1) {
    history = recordStickerAction(
      history,
      createStickerHistoryAction(
        "add",
        [],
        [sticker(String(index))],
        String(index),
      ),
    );
  }

  assert.equal(history.past.length, STICKER_HISTORY_LIMIT);
  assert.equal(history.past[0].actionId, "5");
  assert.equal(history.past.at(-1).actionId, "24");
});

test("히스토리 스냅샷은 입력 배열과 객체를 복사한다", () => {
  const before = [sticker("one")];
  const action = createStickerHistoryAction("delete", before, [], "delete");
  before[0].offsetX = 99;
  before.push(sticker("two"));

  assert.equal(action.before.length, 1);
  assert.equal(action.before[0].offsetX, 0);
});
