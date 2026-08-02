export type AnimalFilterAnchor = "center" | "mouth";

export type AnimalFilterConfig = {
  id: string;
  emoji: string;
  label: string;
  name: string;
  anchor: AnimalFilterAnchor;
  faceAsset?: string;
  earsAsset?: string;
  noseAsset?: string;
  mouthAsset?: string;
  leftPawAsset?: string;
  rightPawAsset?: string;
  baseScale: number;
  offsetX: number;
  offsetY: number;
  rotationOffset?: number;
  soundAsset?: string;
  soundAssetReady?: boolean;
  soundLabel: string;
};

export const ANIMAL_FILTER_CONFIGS: readonly AnimalFilterConfig[] = [
  { id: "animal-pig", emoji: "🐷", label: "돼지로 변신", name: "돼지", anchor: "center", baseScale: 1, offsetX: 0, offsetY: 0, soundAsset: "/sounds/animals/pig.wav", soundLabel: "꿀꿀" },
  { id: "animal-rabbit", emoji: "🐰", label: "토끼로 변신", name: "토끼", anchor: "center", baseScale: 1.08, offsetX: 0, offsetY: -2, soundAsset: "/sounds/animals/rabbit.wav", soundLabel: "깡총깡총" },
  { id: "animal-cat", emoji: "🐱", label: "고양이로 변신", name: "고양이", anchor: "center", baseScale: 1, offsetX: 0, offsetY: 0, soundAsset: "/sounds/animals/cat.wav", soundLabel: "미야아아아오" },
  { id: "animal-lion", emoji: "🦁", label: "사자로 변신", name: "사자", anchor: "center", baseScale: 1.16, offsetX: 0, offsetY: 0, soundAsset: "/sounds/animals/lion.wav", soundLabel: "어흥" },
  { id: "animal-duck", emoji: "🦆", label: "오리로 변신", name: "오리", anchor: "mouth", baseScale: 0.82, offsetX: 0, offsetY: 0, soundAsset: "/sounds/animals/duck.wav", soundLabel: "꽥꽥" },
  { id: "animal-chicken", emoji: "🐔", label: "닭으로 변신", name: "닭", anchor: "center", baseScale: 1, offsetX: 0, offsetY: 0, soundAsset: "/sounds/animals/chicken.wav", soundLabel: "꼬끼오" },
  { id: "animal-chick", emoji: "🐤", label: "병아리로 변신", name: "병아리", anchor: "center", baseScale: 1, offsetX: 0, offsetY: 0, soundAsset: "/sounds/animals/chick.wav", soundLabel: "삐약삐약" },
  { id: "animal-dog", emoji: "🐶", label: "강아지로 변신", name: "강아지", anchor: "center", baseScale: 1, offsetX: 0, offsetY: 0, soundAsset: "/sounds/animals/dog.wav", soundLabel: "멍멍" },
  { id: "animal-frog", emoji: "🐸", label: "개구리로 변신", name: "개구리", anchor: "center", baseScale: 1, offsetX: 0, offsetY: 0, soundAsset: "/sounds/animals/frog.wav", soundLabel: "개굴개굴" },
  { id: "animal-cow", emoji: "🐮", label: "소로 변신", name: "소", anchor: "center", baseScale: 1.04, offsetX: 0, offsetY: 0, soundAsset: "/sounds/animals/cow.wav", soundLabel: "음메" },
] as const;

// 이전 통화 메시지와 저장 상태를 안전하게 읽기 위한 호환 ID입니다.
export const LEGACY_ANIMAL_FILTER_IDS = new Set([
  "animal-donkey",
  "animal-bear",
  "animal-fox",
  "animal-panda",
  "animal-tiger",
]);

export function getAnimalFilterConfig(optionId: string) {
  return ANIMAL_FILTER_CONFIGS.find((filter) => filter.id === optionId);
}
