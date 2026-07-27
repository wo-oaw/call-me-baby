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
  { label: "영상통화", to: ROUTES.callPrepare },
  { label: "그림일기", to: ROUTES.diary },
  { label: "아이 관리", to: ROUTES.children },
  { label: "로그인", to: ROUTES.login },
];
