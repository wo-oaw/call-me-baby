import { DEFAULT_CALL_DURATION } from "../constants/ui";

export type MockDiary = {
  id: number;
  childId: number;
  date: string;
  duration: string;
  title: string;
  thumbnail: string | null;
  conversation: Array<{ speaker: "아이" | "보호자"; text: string }>;
};

export const mockDiaries: MockDiary[] = [
  {
    id: 1,
    childId: 1,
    date: "2026-07-21",
    duration: DEFAULT_CALL_DURATION,
    title: "엄마와 그린 무지개",
    thumbnail: null,
    conversation: [
      { speaker: "아이", text: "오늘은 무지개를 일곱 색깔로 그리고 싶어요." },
      { speaker: "보호자", text: "좋아. 가장 좋아하는 색부터 골라볼까?" },
      { speaker: "아이", text: "나는 햇빛처럼 노란색이 제일 좋아요!" },
    ],
  },
  {
    id: 2,
    childId: 2,
    date: "2026-07-19",
    duration: "17분 05초",
    title: "꼬마 탐험가의 우주 여행",
    thumbnail: null,
    conversation: [
      { speaker: "아이", text: "오늘은 별 사이를 여행하는 그림을 그릴 거예요." },
      { speaker: "보호자", text: "멋진 우주선에는 누가 타고 있을까?" },
    ],
  },
  {
    id: 3,
    childId: 1,
    date: "2026-07-16",
    duration: "09분 32초",
    title: "비 오는 날의 작은 정원",
    thumbnail: null,
    conversation: [
      { speaker: "아이", text: "비가 오면 꽃들이 물을 마실 수 있어요." },
      { speaker: "보호자", text: "그럼 정원에는 어떤 꽃을 심어볼까?" },
    ],
  },
];
