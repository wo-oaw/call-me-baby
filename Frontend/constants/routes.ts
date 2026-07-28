export const ROUTES = {
  landing: "/",
  login: "/login",
  home: "/home",
  children: "/children",
  childNew: "/children/new",
  childEdit: (childId: string | number) => `/children/${childId}/edit`,
  callPrepare: "/call/prepare",
  call: "/call",
  drawing: "/call/drawing",
  diary: "/diary",
  diaryDetail: (diaryId: string | number) => `/diary/${diaryId}`,
  mypage: "/mypage",
} as const;

export const ROUTE_PATTERNS = {
  childEdit: "/children/:childId/edit",
  diaryDetail: "/diary/:diaryId",
};

export const NAV_ITEMS = [
  { label: "홈", to: ROUTES.home, icon: "⌂" },
  { label: "아이 관리", to: ROUTES.children, icon: "♡" },
  { label: "그림일기", to: ROUTES.diary, icon: "▧" },
  { label: "마이페이지", to: ROUTES.mypage, icon: "○" },
];
