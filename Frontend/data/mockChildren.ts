export type MockChild = {
  id: number;
  name: string;
  nickname: string;
  birthDate: string;
  relationship: string;
  profileImage: string | null;
  accent: "yellow" | "purple" | "green";
};

export const mockChildren: MockChild[] = [
  {
    id: 1,
    name: "서윤",
    nickname: "토끼 공주",
    birthDate: "2021-05-12",
    relationship: "호기심이 많고 그림 그리기를 좋아해요.",
    profileImage: null,
    accent: "yellow",
  },
  {
    id: 2,
    name: "도윤",
    nickname: "꼬마 탐험가",
    birthDate: "2019-11-03",
    relationship: "새로운 이야기를 만드는 것을 좋아해요.",
    profileImage: null,
    accent: "purple",
  },
];
