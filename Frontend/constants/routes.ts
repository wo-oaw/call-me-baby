export const ROUTES = {
  landing: "/",
  login: "/login",
  childRoom: (roomToken: string | number) => `/room/${roomToken}`,
  home: "/home",
  children: "/children",
  childNew: "/children/new",
  childEdit: (childId: string | number) => `/children/${childId}/edit`,
  callChildren: "/call/children",
  callWaiting: "/call/waiting",
  call: "/call",
  drawing: "/call/drawing",
  diary: "/diary",
  diaryDetail: (diaryId: string | number) => `/diary/${diaryId}`,
  mypage: "/mypage",
} as const;

export const ROUTE_PATTERNS = {
  childRoom: "/room/:roomToken",
  childEdit: "/children/:childId/edit",
  diaryDetail: "/diary/:diaryId",
};

export const MEMBER_NAV_ITEMS = [
  { label: "영상통화", to: ROUTES.callChildren, icon: "▣" },
  { label: "그림일기", to: ROUTES.diary, icon: "▧" },
  { label: "아이관리", to: ROUTES.children, icon: "●" },
  { label: "마이", to: ROUTES.mypage, icon: "◒" },
];

export const GUEST_NAV_ITEMS = [
  ...MEMBER_NAV_ITEMS.slice(0, 3),
  { label: "로그인", to: ROUTES.login, icon: "→" },
];
