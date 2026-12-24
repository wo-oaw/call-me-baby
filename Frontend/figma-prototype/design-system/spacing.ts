/** 화면에서 반복되는 Figma 간격값(px)입니다. */
export const spacing = {
  navigationGap: 80,
  navigationLabelGap: 6,
  contentTop: 139,
  contentColumnGap: 68,
  cardGap: 13,
  cardPaddingX: 40,
  cardHeaderTop: 55,
  cardImageTop: 179,
  cardImageInset: 13,
} as const;

export type SpacingToken = keyof typeof spacing;
