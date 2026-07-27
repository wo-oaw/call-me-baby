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
  { key: "videoCall", label: "영상통화", icon: "▣", to: ROUTES.callPrepare },
  { key: "diary", label: "그림일기", icon: "✦", to: ROUTES.diary },
  { key: "children", label: "아이 관리", icon: "♧", to: ROUTES.children },
  { key: "my", label: "마이", icon: "●", to: ROUTES.mypage },
] as const;
