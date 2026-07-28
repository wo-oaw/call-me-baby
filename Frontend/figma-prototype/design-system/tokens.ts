import { colors } from "./colors";
import { spacing } from "./spacing";
import { typography } from "./typography";

export { colors, spacing, typography };

export const layout = {
  desktopCanvasWidth: 1920,
  headerHeight: 188,
  contentWidth: 1628,
  introWidth: 556,
  featureCardWidth: 495,
  featureCardHeight: 555,
  featureCardRadius: 20,
  navigationIconSize: 80,
  actionButtonSize: 56,
} as const;

export const designTokens = { colors, spacing, typography, layout } as const;
