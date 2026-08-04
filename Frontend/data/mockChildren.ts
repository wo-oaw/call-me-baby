export type MockChild = {
  id: number;
  name: string;
  nickname: string;
  birthDate: string;
  relationship: string;
  profileImage: string | null;
  avatar: string;
  accent: "yellow" | "purple" | "green";
  gender?: "female" | "male" | "none";
  tags?: string[];
};

export const mockChildren: MockChild[] = [
  {
    id: 1,
    name: "서윤",
    nickname: "토끼 공주",
    birthDate: "2021-05-12",
    relationship: "호기심이 많고 그림 그리기를 좋아해요.",
    profileImage: null,
    avatar: "🐰",
    accent: "yellow",
  },
  {
    id: 2,
    name: "도윤",
    nickname: "꼬마 탐험가",
    birthDate: "2019-11-03",
    relationship: "새로운 이야기를 만드는 것을 좋아해요.",
    profileImage: null,
    avatar: "🐶",
    accent: "purple",
  },
  {
    id: 3,
    name: "하윤",
    nickname: "씩씩한 여우",
    birthDate: "2020-08-27",
    relationship: "동물과 공룡 이야기를 좋아해요.",
    profileImage: null,
    avatar: "🦊",
    accent: "green",
  },
  {
    id: 4,
    name: "지호",
    nickname: "바다 탐험가",
    birthDate: "2018-03-09",
    relationship: "새로운 장소를 상상하는 것을 좋아해요.",
    profileImage: null,
    avatar: "🦦",
    accent: "yellow",
  },
];
