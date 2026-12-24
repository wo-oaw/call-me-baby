import { CHILD_CHARACTERS } from "../constants/figmaAssets";

export function resolveChildProfileImage(profileImageKey?: string | null) {
  if (!profileImageKey) return null;

  const characterMatch = /^character-(\d{2})$/.exec(profileImageKey);
  if (characterMatch) {
    return CHILD_CHARACTERS[Number(characterMatch[1]) - 1] ?? null;
  }

  const profileImageBaseUrl = import.meta.env.VITE_PROFILE_IMAGE_BASE_URL;
  if (
    profileImageBaseUrl &&
    !profileImageKey.startsWith("/") &&
    !/^https?:\/\//.test(profileImageKey)
  ) {
    return `${profileImageBaseUrl.replace(/\/$/, "")}/${profileImageKey}`;
  }

  return profileImageKey;
}
