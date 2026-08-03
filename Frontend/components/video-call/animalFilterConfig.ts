export const ANIMAL_FILTER_IDS = [
  "animal-pig",
  "animal-rabbit",
  "animal-dog",
  "animal-cat",
  "animal-elephant",
] as const;

export type AnimalFilterId = (typeof ANIMAL_FILTER_IDS)[number];

export type AnimalFilterConfig = {
  id: AnimalFilterId;
  emoji: string;
  label: string;
  name: string;
  anchor: "center";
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
  { id: "animal-dog", emoji: "🐶", label: "강아지로 변신", name: "강아지", anchor: "center", baseScale: 1, offsetX: 0, offsetY: 0, soundAsset: "/sounds/animals/dog.wav", soundLabel: "멍멍" },
  { id: "animal-elephant", emoji: "🐘", label: "코끼리로 변신", name: "코끼리", anchor: "center", baseScale: 1.08, offsetX: 0, offsetY: 1, soundAsset: "/sounds/animals/elephant.wav", soundLabel: "뿌우" },
] as const;

export function isAnimalFilterId(optionId: string): optionId is AnimalFilterId {
  return (ANIMAL_FILTER_IDS as readonly string[]).includes(optionId);
}

export function getAnimalFilterConfig(optionId: string) {
  return ANIMAL_FILTER_CONFIGS.find((filter) => filter.id === optionId);
}
