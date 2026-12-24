export type AuthProvider = "KAKAO" | "NAVER" | "GOOGLE";

export type CurrentUser = {
  id: number;
  name: string;
  accountStatus: boolean;
  nickname?: string | null;
  email?: string | null;
  provider?: AuthProvider | null;
};

export type AuthStatus =
  | "loading"
  | "authenticated"
  | "unauthenticated"
  | "error";
