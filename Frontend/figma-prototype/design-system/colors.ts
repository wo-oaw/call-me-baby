/** Figma node 980:4461에서 반복 확인된 색상입니다. */
export const colors = {
  background: "#fbfbfb",
  surface: "#ffffff",
  textPrimary: "#2b2b2b",
  textSecondary: "#888888",
  border: "#e2e2e2",
  accent: "#ffc505",
  accentGlow: "rgba(255, 197, 5, 0.3)",
  overlay: "rgba(0, 0, 0, 0.1)",
} as const;

export type ColorToken = keyof typeof colors;
