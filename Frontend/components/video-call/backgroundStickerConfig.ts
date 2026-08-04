import birthdayCakeSticker from "../../assets/video-call/generated-stickers/decorative/birthday-cake.png";
import crownSticker from "../../assets/video-call/generated-stickers/decorative/crown.png";
import heartClusterSticker from "../../assets/video-call/generated-stickers/decorative/heart-cluster.png";
import magicWandSticker from "../../assets/video-call/generated-stickers/decorative/magic-wand.png";
import rainbowCloudSticker from "../../assets/video-call/generated-stickers/decorative/rainbow-cloud.png";
import rocketSticker from "../../assets/video-call/generated-stickers/decorative/rocket.png";

export type BackgroundStickerConfig = {
  assetSrc?: string;
  id: string;
  emoji: string;
  label: string;
  name: string;
  defaultSize: number;
};

export const BACKGROUND_STICKER_CONFIGS: BackgroundStickerConfig[] = [
  { id: "background-bubbles", emoji: "🫧", label: "비눗방울을 띄워요", name: "비눗방울", defaultSize: 1.08 },
  { id: "background-stars", emoji: "⭐", label: "반짝이는 별을 띄워요", name: "별빛", defaultSize: 1 },
  { id: "background-heart-cluster", emoji: "💗", label: "말랑한 하트 스티커를 붙여요", name: "말랑 하트", defaultSize: 0.9, assetSrc: heartClusterSticker },
  { id: "background-rainbow-cloud", emoji: "🌈", label: "말랑한 무지개 구름 스티커를 붙여요", name: "무지개 구름", defaultSize: 1, assetSrc: rainbowCloudSticker },
  { id: "background-crown", emoji: "👑", label: "반짝이는 왕관 스티커를 붙여요", name: "왕관", defaultSize: 0.88, assetSrc: crownSticker },
  { id: "background-magic-wand", emoji: "🪄", label: "별 마술봉 스티커를 붙여요", name: "별 마술봉", defaultSize: 0.92, assetSrc: magicWandSticker },
  { id: "background-confetti", emoji: "🎊", label: "축하 꽃가루를 뿌려요", name: "축하 꽃가루", defaultSize: 1 },
  { id: "background-birthday-cake", emoji: "🎂", label: "생일 케이크 스티커를 붙여요", name: "생일 케이크", defaultSize: 0.9, assetSrc: birthdayCakeSticker },
  { id: "background-petals", emoji: "🌸", label: "꽃잎을 날려요", name: "꽃잎", defaultSize: 1 },
  { id: "background-rocket", emoji: "🚀", label: "말랑한 로켓 스티커를 붙여요", name: "로켓", defaultSize: 0.9, assetSrc: rocketSticker },
  { id: "background-snow", emoji: "❄️", label: "눈송이를 내려요", name: "눈송이", defaultSize: 1 },
  { id: "background-balloons", emoji: "🎈", label: "풍선을 띄워요", name: "풍선", defaultSize: 1 },
];

const BACKGROUND_STICKER_IDS = new Set(
  BACKGROUND_STICKER_CONFIGS.map(({ id }) => id),
);

export function isBackgroundStickerEffect(optionId: string) {
  return BACKGROUND_STICKER_IDS.has(optionId);
}

export function getBackgroundStickerConfig(optionId: string) {
  return BACKGROUND_STICKER_CONFIGS.find(({ id }) => id === optionId);
}
