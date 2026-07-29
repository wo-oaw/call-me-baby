export const assets = {
  logo: new URL("../assets/call-me-baby-logo.png", import.meta.url).href,
  arrowNext: new URL("../assets/arrow-next.svg", import.meta.url).href,
  navigation: {
    videoCall: new URL("../assets/nav-video-call.svg", import.meta.url).href,
    diary: new URL("../assets/nav-diary.svg", import.meta.url).href,
    childManagement: new URL("../assets/nav-child-management.svg", import.meta.url).href,
    my: new URL("../assets/nav-my.svg", import.meta.url).href,
  },
  feature: {
    videoCall: new URL("../assets/video-call-preview.png", import.meta.url).href,
    diary: new URL("../assets/diary-rabbit.png", import.meta.url).href,
  },
} as const;

export type NavigationId = "video-call" | "diary" | "child-management" | "my";

export interface NavigationItemData {
  id: NavigationId;
  label: string;
  iconSrc: string;
}

export interface FeatureCardData {
  id: Extract<NavigationId, "video-call" | "diary">;
  title: string;
  imageSrc: string;
  imageAlt: string;
  imageVariant: "video" | "diary";
  emphasis?: boolean;
}

export const navigationItems: readonly NavigationItemData[] = [
  { id: "video-call", label: "영상통화", iconSrc: assets.navigation.videoCall },
  { id: "diary", label: "그림일기", iconSrc: assets.navigation.diary },
  { id: "child-management", label: "아이관리", iconSrc: assets.navigation.childManagement },
  { id: "my", label: "마이", iconSrc: assets.navigation.my },
];

export const featureCards: readonly FeatureCardData[] = [
  {
    id: "video-call",
    title: "영상통화 하기",
    imageSrc: assets.feature.videoCall,
    imageAlt: "아이와 보호자가 영상통화를 하는 미리보기",
    imageVariant: "video",
  },
  {
    id: "diary",
    title: "그림일기 보기",
    imageSrc: assets.feature.diary,
    imageAlt: "그림일기 토끼 일러스트",
    imageVariant: "diary",
    emphasis: true,
  },
];
