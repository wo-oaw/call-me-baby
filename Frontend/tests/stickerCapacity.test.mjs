import assert from "node:assert/strict";
import test from "node:test";

import {
  MAX_STICKERS_PER_TARGET,
  STICKER_SELECTION_SUPPRESSION_MS,
  canActivatePlacedSticker,
  canAddBackgroundStickerToTarget,
  countStickersByTarget,
  mergeSynchronizedSticker,
  reconcileStickerState,
} from "../node_modules/.tmp/StickerStudio.mjs";

test("배치 직후 잔여 클릭은 스티커를 활성화하지 않는다", () => {
  const placedAt = 1_000;
  assert.equal(canActivatePlacedSticker(placedAt, placedAt + 1), false);
  assert.equal(
    canActivatePlacedSticker(
      placedAt,
      placedAt + STICKER_SELECTION_SUPPRESSION_MS - 1,
    ),
    false,
  );
  assert.equal(
    canActivatePlacedSticker(
      placedAt,
      placedAt + STICKER_SELECTION_SUPPRESSION_MS,
    ),
    true,
  );
  assert.equal(canActivatePlacedSticker(undefined, placedAt), true);
});

function sticker(id, optionId, target) {
  return {
    id,
    optionId,
    emoji: "test",
    target,
    x: 50,
    y: 50,
    anchor: optionId.startsWith("animal-") ? "center" : "free",
    offsetX: 0,
    offsetY: 0,
    size: 1,
  };
}

const fullCapacity = [
  sticker("parent-animal", "animal-pig", "parent"),
  sticker("parent-background-1", "background-stars", "parent"),
  sticker("parent-background-2", "background-petals", "parent"),
  sticker("parent-background-3", "background-crown", "parent"),
  sticker("child-animal", "animal-rabbit", "child"),
  sticker("child-background-1", "background-bubbles", "child"),
  sticker("child-background-2", "background-snow", "child"),
  sticker("child-background-3", "background-rocket", "child"),
];

test("각 화면은 동물 1개와 배경 3개를 독립적으로 유지한다", () => {
  const reconciled = reconcileStickerState([
    ...fullCapacity,
    fullCapacity[1],
  ]);
  const counts = countStickersByTarget(reconciled);

  assert.equal(MAX_STICKERS_PER_TARGET, 3);
  assert.equal(reconciled.length, 8);
  assert.deepEqual(counts.parent, { animal: 1, background: 3, total: 3 });
  assert.deepEqual(counts.child, { animal: 1, background: 3, total: 3 });
});

test("가득 찬 화면에 배경 스티커를 붙이면 가장 먼저 붙인 스티커가 밀려난다", () => {
  const reconciled = reconcileStickerState(fullCapacity);
  const parentFourth = mergeSynchronizedSticker(
    reconciled,
    sticker("parent-background-4", "background-balloons", "parent"),
  );

  assert.equal(parentFourth.accepted, true);
  assert.deepEqual(countStickersByTarget(parentFourth.stickers).parent, {
    animal: 1,
    background: 3,
    total: 3,
  });
  assert.deepEqual(
    parentFourth.stickers
      .filter(
        ({ target, optionId }) =>
          target === "parent" && !optionId.startsWith("animal-"),
      )
      .map(({ id }) => id),
    ["parent-background-2", "parent-background-3", "parent-background-4"],
  );
  // 다른 화면(child)의 스티커는 영향을 받지 않는다.
  assert.deepEqual(countStickersByTarget(parentFourth.stickers).child, {
    animal: 1,
    background: 3,
    total: 3,
  });
  assert.equal(canAddBackgroundStickerToTarget(reconciled, "parent"), false);
});

test("배경 제한은 다른 화면의 수량과 섞이지 않는다", () => {
  const reconciled = reconcileStickerState(fullCapacity);
  const childWithTwoBackgrounds = reconciled.filter(
    ({ id }) => id !== "child-background-3",
  );
  const childThird = mergeSynchronizedSticker(
    childWithTwoBackgrounds,
    sticker("child-background-4", "background-balloons", "child"),
  );

  assert.equal(childThird.accepted, true);
  assert.equal(countStickersByTarget(childThird.stickers).child.background, 3);
  assert.equal(
    childThird.stickers.some(({ id }) => id === "child-background-2"),
    true,
  );
  assert.equal(
    canAddBackgroundStickerToTarget(childWithTwoBackgrounds, "child"),
    true,
  );
});

test("새 동물 필터는 같은 화면의 동물만 교체한다", () => {
  const replaced = reconcileStickerState([
    sticker("parent-pig", "animal-pig", "parent"),
    sticker("child-cat", "animal-cat", "child"),
    sticker("parent-dog", "animal-dog", "parent"),
  ]);

  assert.deepEqual(
    replaced.map(({ id }) => id),
    ["child-cat", "parent-dog"],
  );
  assert.deepEqual(countStickersByTarget(replaced), {
    child: { animal: 1, background: 0, total: 0 },
    parent: { animal: 1, background: 0, total: 0 },
  });
});

test("동물 필터는 화면별 스티커 제한에 포함되지 않는다", () => {
  const parentAtStickerLimit = fullCapacity.filter(
    ({ target }) => target === "parent",
  );
  const replacedAnimal = mergeSynchronizedSticker(
    parentAtStickerLimit,
    sticker("parent-elephant", "animal-elephant", "parent"),
  );

  assert.equal(replacedAnimal.accepted, true);
  assert.deepEqual(countStickersByTarget(replacedAnimal.stickers).parent, {
    animal: 1,
    background: 3,
    total: 3,
  });
  assert.equal(
    replacedAnimal.stickers.some(({ id }) => id === "parent-elephant"),
    true,
  );
});
