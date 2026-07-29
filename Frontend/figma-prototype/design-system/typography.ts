export const typography = {
  fontFamily: {
    display: '"Pretendard", "Noto Sans KR", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    body: '"Pretendard", "Noto Sans KR", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  },
  weight: {
    regular: 400,
    medium: 500,
    bold: 700,
  },
  size: {
    navigation: 20,
    body: 22.348,
    cardTitle: 40,
    display: 54.629,
  },
} as const;

export type TypographyToken = keyof typeof typography.size;
