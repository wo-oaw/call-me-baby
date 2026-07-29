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
  videoCall: "https://www.figma.com/api/mcp/asset/47795f78-f1ce-4a01-b25a-0b1ed9b828ae",
  drawingDiary: "https://www.figma.com/api/mcp/asset/2326c8a9-58d3-43bd-b011-f87e1a8e9380",
  children: "https://www.figma.com/api/mcp/asset/7cd472ca-2043-4739-9724-5a863d7e1dde",
  myPage: "https://www.figma.com/api/mcp/asset/7595596b-ce65-4b62-9d8e-5877555ac890",
  hover: {
    videoCall: "https://www.figma.com/api/mcp/asset/4a512ece-8342-4c06-a33d-5c2ab603c3b1",
    drawingDiary: "https://www.figma.com/api/mcp/asset/1cccb59c-b907-4f29-85d4-dea4f3c57e40",
    children: "https://www.figma.com/api/mcp/asset/569de534-12d3-4214-ae66-ee73bd9edddc",
    myPage: "https://www.figma.com/api/mcp/asset/cfea7c47-d28d-4b33-adb6-317da3e20af1",
  },
  childCharacters: CHILD_CHARACTERS,
} as const;
