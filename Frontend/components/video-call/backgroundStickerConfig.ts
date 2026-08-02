export type BackgroundStickerConfig = {
  id: string;
  emoji: string;
  label: string;
  name: string;
  defaultSize: number;
};

export const BACKGROUND_STICKER_CONFIGS: BackgroundStickerConfig[] = [
  { id: "background-bubbles", emoji: "🫧", label: "비눗방울을 날려요", name: "비눗방울", defaultSize: 1.08 },
  { id: "background-stars", emoji: "⭐", label: "반짝이는 별을 띄워요", name: "별빛", defaultSize: 1 },
  { id: "background-hearts", emoji: "💖", label: "하트가 두근두근 떠올라요", name: "하트", defaultSize: 1 },
  { id: "background-clouds", emoji: "☁️", label: "몽글몽글 구름을 띄워요", name: "구름", defaultSize: 1 },
  { id: "background-rainbow", emoji: "🌈", label: "무지개가 촤르륵 펼쳐져요", name: "무지개", defaultSize: 1.08 },
  { id: "background-sunshine", emoji: "☀️", label: "따뜻한 햇살이 반짝여요", name: "햇살", defaultSize: 0.96 },
  { id: "background-confetti", emoji: "🎉", label: "생일 축하 폭죽이 팡팡 터져요", name: "축하 폭죽", defaultSize: 1 },
  { id: "background-butterflies", emoji: "🦋", label: "노란 나비 떼가 날아다녀요", name: "나비 떼", defaultSize: 1.08 },
  { id: "background-petals", emoji: "🌸", label: "분홍 꽃잎이 살랑살랑 날려요", name: "꽃잎", defaultSize: 1 },
  { id: "background-fireflies", emoji: "✨", label: "반딧불이 반짝이며 날아다녀요", name: "반딧불", defaultSize: 1 },
  { id: "background-snow", emoji: "❄️", label: "눈송이가 사르르 내려요", name: "눈송이", defaultSize: 1 },
  { id: "background-balloons", emoji: "🎈", label: "알록달록 풍선이 둥실 떠올라요", name: "풍선", defaultSize: 1 },
];

const BACKGROUND_STICKER_IDS = new Set(
  BACKGROUND_STICKER_CONFIGS.map(({ id }) => id),
);

export function isBackgroundStickerEffect(optionId: string) {
  return BACKGROUND_STICKER_IDS.has(optionId);
}
