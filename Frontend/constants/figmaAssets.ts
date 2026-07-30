import character01 from "../src/assets/characters/character-01.png";
import character02 from "../src/assets/characters/character-02.png";
import character03 from "../src/assets/characters/character-03.png";
import character04 from "../src/assets/characters/character-04.png";
import character05 from "../src/assets/characters/character-05.png";
import character06 from "../src/assets/characters/character-06.png";
import character07 from "../src/assets/characters/character-07.png";
import character08 from "../src/assets/characters/character-08.png";
import profileCloseIcon from "../src/assets/call/profile-close.svg";
import profileEditIcon from "../src/assets/call/profile-edit.svg";
import profilePlaceholderIcon from "../src/assets/call/profile-placeholder.svg";
import headerChildrenIcon from "../src/assets/header/nav-children.svg";
import headerDiaryIcon from "../src/assets/header/nav-diary.svg";
import headerMyPageIcon from "../src/assets/header/nav-mypage.svg";
import headerVideoCallIcon from "../src/assets/header/nav-video-call.svg";
import headerLoginIcon from "../assets/landing/nav-login.svg";

export const CHILD_CHARACTERS = [
  character01,
  character02,
  character03,
  character04,
  character05,
  character06,
  character07,
  character08,
] as const;

export const FIGMA_ASSETS = {
  logo: "https://www.figma.com/api/mcp/asset/f6d913f0-2bf2-49e1-812a-a869b6388a82",
  childrenEmptyIllustration: "/images/children-empty-illustration.png",
  childAddIcon: "/images/child-add-icon.svg",
  close: profileCloseIcon,
  registerAvatar: profilePlaceholderIcon,
  registerAvatarEdit: profileEditIcon,
  videoCall: headerVideoCallIcon,
  drawingDiary: headerDiaryIcon,
  children: headerChildrenIcon,
  myPage: headerMyPageIcon,
  login: headerLoginIcon,
  hover: {
    videoCall: headerVideoCallIcon,
    drawingDiary: headerDiaryIcon,
    children: headerChildrenIcon,
    myPage: headerMyPageIcon,
  },
  childCharacters: CHILD_CHARACTERS,
} as const;
