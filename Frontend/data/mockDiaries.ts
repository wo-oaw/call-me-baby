import { DEFAULT_CALL_DURATION } from "../constants/ui";

export type DiaryArtwork = "family" | "house" | "dinosaur" | "space" | "garden";

export type MockDiary = {
  id: number;
  childId: number;
  date: string;
  time: string;
  duration: string;
  title: string;
  thumbnail: string | null;
  artwork: DiaryArtwork;
  story: string;
  memo?: string;
  conversation: Array<{ speaker: "아이" | "보호자"; text: string }>;
};

export const mockDiaries: MockDiary[] = [
  {
    id: 1,
    childId: 1,
    date: "2026-07-22",
    time: "14:00",
    duration: DEFAULT_CALL_DURATION,
    title: "공룡을 만났어요!",
    thumbnail: null,
    artwork: "family",
    story: "오늘은 엄마와 이야기하면서 초록색 공룡을 그렸다. 큰 입을 벌리고 웃는 모습이 무섭지 않고 귀여웠다. 하늘에는 구름이 떠 있었고 옆에는 불이 나는 산도 있었다. 다음에는 공룡 친구를 더 많이 그려 보고 싶다.",
    memo: "서윤이가 오늘은 먼저 공룡 이야기를 꺼냈다. 낯선 주제도 씩씩하게 설명하는 모습이 대견했다. 다음 통화 때는 공룡 책을 함께 읽어봐야겠다.",
    conversation: [
      { speaker: "아이", text: "오늘은 초록색 공룡을 그리고 싶어요." },
      { speaker: "보호자", text: "좋아. 공룡은 어디에서 놀고 있을까?" },
      { speaker: "아이", text: "우리 가족이 사는 집 옆에서 웃고 있어요!" },
    ],
  },
  {
    id: 2,
    childId: 2,
    date: "2026-07-21",
    time: "02:00",
    duration: "17분 05초",
    title: "따뜻한 우리 집",
    thumbnail: null,
    artwork: "house",
    story: "우리 집에는 빨간 지붕과 초록색 문이 있다. 창문을 열면 파란 하늘이 보인다. 집 앞에는 알록달록한 꽃을 가득 심었다.",
    conversation: [
      { speaker: "아이", text: "우리 집 문은 초록색이면 좋겠어요." },
      { speaker: "보호자", text: "문 앞에는 어떤 꽃을 심어볼까?" },
    ],
  },
  {
    id: 3,
    childId: 1,
    date: "2026-07-20",
    time: "02:00",
    duration: "09분 32초",
    title: "웃는 초록 공룡",
    thumbnail: null,
    artwork: "dinosaur",
    story: "숲속에서 커다란 공룡을 만났다. 공룡은 날카로운 이가 있었지만 환하게 웃으며 인사했다. 우리는 화산 옆에서 함께 구름을 구경했다.",
    memo: "좋아하는 공룡을 설명할 때 표정이 아주 밝았다. 다음에는 공룡 이름을 함께 찾아보기.",
    conversation: [
      { speaker: "아이", text: "공룡이 무섭지 않고 웃고 있어요." },
      { speaker: "보호자", text: "우리에게 반갑다고 인사하나 봐." },
    ],
  },
  {
    id: 4,
    childId: 3,
    date: "2026-07-22",
    time: "02:00",
    duration: "13분 18초",
    title: "화산 옆 공룡 친구",
    thumbnail: null,
    artwork: "dinosaur",
    story: "화산 옆에는 씩씩한 공룡 친구가 산다. 뜨거운 용암이 흘러도 공룡은 커다란 나무 그늘에서 즐겁게 노래한다.",
    conversation: [
      { speaker: "아이", text: "공룡은 화산도 안 무서워요." },
      { speaker: "보호자", text: "정말 용감한 공룡이구나!" },
    ],
  },
  {
    id: 5,
    childId: 1,
    date: "2026-07-18",
    time: "16:30",
    duration: "21분 11초",
    title: "가족과 꽃밭 산책",
    thumbnail: null,
    artwork: "family",
    story: "햇살이 좋은 날 가족과 꽃밭을 걸었다. 빨간 꽃과 노란 꽃 사이에서 손을 꼭 잡고 사진도 찍었다.",
    memo: "가족과 함께하고 싶은 일을 자연스럽게 이야기했다. 주말에 가까운 공원에 함께 가기.",
    conversation: [
      { speaker: "아이", text: "엄마 아빠랑 꽃밭에 가고 싶어요." },
      { speaker: "보호자", text: "우리 손잡고 천천히 걸어보자." },
    ],
  },
  {
    id: 6,
    childId: 4,
    date: "2026-07-15",
    time: "11:20",
    duration: "15분 40초",
    title: "별을 향한 우주여행",
    thumbnail: null,
    artwork: "space",
    story: "반짝이는 별을 향해 작은 우주선을 타고 출발했다. 창문 밖으로 보라색 행성과 노란 별이 지나갔다.",
    conversation: [
      { speaker: "아이", text: "우주선으로 가장 큰 별에 갈 거예요." },
      { speaker: "보호자", text: "우주선 이름은 무엇으로 할까?" },
    ],
  },
  {
    id: 7,
    childId: 2,
    date: "2026-06-28",
    time: "10:10",
    duration: "12분 25초",
    title: "비 오는 날의 정원",
    thumbnail: null,
    artwork: "garden",
    story: "비가 내려 꽃과 나무가 시원하게 물을 마셨다. 작은 달팽이도 젖은 잎 위로 천천히 산책했다.",
    conversation: [
      { speaker: "아이", text: "비가 오면 꽃이 쑥쑥 자라요." },
      { speaker: "보호자", text: "달팽이도 비를 좋아하나 봐." },
    ],
  },
  {
    id: 8,
    childId: 3,
    date: "2026-07-22",
    time: "17:40",
    duration: "18분 02초",
    title: "우리 가족의 여름",
    thumbnail: null,
    artwork: "family",
    story: "파란 하늘 아래에서 가족과 여름 소풍을 했다. 시원한 수박도 먹고 꽃으로 작은 왕관도 만들었다.",
    conversation: [
      { speaker: "아이", text: "다 같이 소풍 가서 수박 먹고 싶어요." },
      { speaker: "보호자", text: "돗자리와 맛있는 간식도 챙기자." },
    ],
  },
  {
    id: 9,
    childId: 4,
    date: "2026-08-03",
    time: "09:30",
    duration: "14분 44초",
    title: "초록 행성의 작은 집",
    thumbnail: null,
    artwork: "space",
    story: "초록 행성에 작은 집을 지었다. 밤이 되면 창문으로 수많은 별이 보여서 하나씩 이름을 붙여주었다.",
    memo: "지호가 만든 별 이름을 기록해두었다. 다음 통화에서 이어서 별자리를 만들어 보기.",
    conversation: [
      { speaker: "아이", text: "초록 행성에도 우리 집을 만들래요." },
      { speaker: "보호자", text: "창문으로 어떤 별이 보일까?" },
    ],
  },
];
