export type BackgroundStickerConfig = {
  id: string;
  emoji: string;
  label: string;
  name: string;
  defaultSize: number;
};

export const BACKGROUND_STICKER_CONFIGS: BackgroundStickerConfig[] = [
  { id: "background-bubbles", emoji: "🫧", label: "비눗방울을 띄워요", name: "비눗방울", defaultSize: 1.08 },
  { id: "background-stars", emoji: "⭐", label: "반짝이는 별을 띄워요", name: "별빛", defaultSize: 1 },
  { id: "background-hearts", emoji: "💖", label: "하트를 띄워요", name: "하트", defaultSize: 1 },
  { id: "background-clouds", emoji: "☁️", label: "몽글몽글 구름을 띄워요", name: "구름", defaultSize: 1 },
  { id: "background-rainbow", emoji: "🌈", label: "무지개를 띄워요", name: "무지개", defaultSize: 1.08 },
  { id: "background-sunshine", emoji: "☀️", label: "따뜻한 햇살을 비춰요", name: "햇살", defaultSize: 0.96 },
  { id: "background-confetti", emoji: "🎊", label: "축하 꽃가루를 뿌려요", name: "축하 꽃가루", defaultSize: 1 },
  { id: "background-butterflies", emoji: "🦋", label: "나비 떼를 날려요", name: "나비 떼", defaultSize: 1.08 },
  { id: "background-petals", emoji: "🌸", label: "꽃잎을 날려요", name: "꽃잎", defaultSize: 1 },
  { id: "background-fireflies", emoji: "✨", label: "반딧불이를 띄워요", name: "반딧불", defaultSize: 1 },
  { id: "background-snow", emoji: "❄️", label: "눈송이를 내려요", name: "눈송이", defaultSize: 1 },
  { id: "background-balloons", emoji: "🎈", label: "풍선을 띄워요", name: "풍선", defaultSize: 1 },
  { id: "animal-lion", emoji: "🦁", label: "사자 배경 스티커", name: "사자", defaultSize: 1 },
  { id: "animal-duck", emoji: "🦆", label: "오리 배경 스티커", name: "오리", defaultSize: 1 },
  { id: "animal-chicken", emoji: "🐔", label: "닭 배경 스티커", name: "닭", defaultSize: 1 },
  { id: "animal-chick", emoji: "🐥", label: "병아리 배경 스티커", name: "병아리", defaultSize: 1 },
  { id: "animal-frog", emoji: "🐸", label: "개구리 배경 스티커", name: "개구리", defaultSize: 1 },
  { id: "animal-cow", emoji: "🐮", label: "소 배경 스티커", name: "소", defaultSize: 1 },
  { id: "animal-sheep", emoji: "🐑", label: "양 배경 스티커", name: "양", defaultSize: 1 },
  { id: "animal-horse", emoji: "🐴", label: "말 배경 스티커", name: "말", defaultSize: 1 },
  { id: "animal-monkey", emoji: "🐵", label: "원숭이 배경 스티커", name: "원숭이", defaultSize: 1 },
];

const BACKGROUND_STICKER_IDS = new Set(
  BACKGROUND_STICKER_CONFIGS.map(({ id }) => id),
);

export function isBackgroundStickerEffect(optionId: string) {
  return BACKGROUND_STICKER_IDS.has(optionId);
}
