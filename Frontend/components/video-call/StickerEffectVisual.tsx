import type { CSSProperties } from "react";
import {
  ANIMAL_FILTER_CONFIGS,
  getAnimalFilterConfig,
} from "./animalFilterConfig";
import {
  getBackgroundStickerConfig,
  isBackgroundStickerEffect,
} from "./backgroundStickerConfig";

const ANIMAL_FILTER_IDS = new Set<string>(ANIMAL_FILTER_CONFIGS.map(({ id }) => id));

export function isAnimalFilter(optionId: string) {
  return ANIMAL_FILTER_IDS.has(optionId);
}

export function isFaceStickerEffect(optionId: string) {
  return isAnimalFilter(optionId);
}
export function getFaceStickerScale(optionId: string) {
  return getAnimalFilterConfig(optionId)?.baseScale ?? 1;
}

function getAnimalKind(optionId: string) {
  return optionId.replace("animal-", "");
}

function getBackgroundKind(optionId: string) {
  return optionId.replace(/^(background|animal)-/, "");
}

const BACKGROUND_PARTICLES = Array.from({ length: 8 }, (_, index) => index);

type StickerPalettePreviewProps = { emoji: string; optionId: string };

export function StickerPalettePreview({ emoji, optionId }: StickerPalettePreviewProps) {
  const backgroundSticker = getBackgroundStickerConfig(optionId);
  if (backgroundSticker?.assetSrc) {
    return (
      <img
        alt=""
        aria-hidden="true"
        className="call-palette-sticker-image"
        draggable={false}
        height={1254}
        src={backgroundSticker.assetSrc}
        width={1254}
      />
    );
  }
  if (isBackgroundStickerEffect(optionId)) {
    return (
      <span
        aria-hidden="true"
        className={`call-palette-background is-${getBackgroundKind(optionId)}`}
      >
        <b>{emoji}</b>
        <i />
        <i />
        <i />
      </span>
    );
  }
  if (!isAnimalFilter(optionId)) {
    return <span aria-hidden="true" className="call-palette-emoji">{emoji}</span>;
  }
  const animalKind = getAnimalKind(optionId);
  return (
    <span aria-hidden="true" className={`call-palette-animal is-${animalKind}`}>
      <span className="is-mane" />
      <span className="is-comb" />
      <i className="is-left-ear"><b /></i>
      <i className="is-right-ear"><b /></i>
      <span className="is-face"><i className="is-nose" /><b className="is-cheek is-left" /><b className="is-cheek is-right" /></span>
    </span>
  );
}

type StickerEffectVisualProps = {
  emoji: string;
  mouthOpen?: number;
  mouthPucker?: number;
  mouthYawScale?: number;
  optionId: string;
  pitch?: number;
  yaw?: number;
};

export function StickerEffectVisual({
  emoji,
  mouthOpen = 0,
  mouthPucker = 0,
  mouthYawScale = 1,
  optionId,
  pitch = 0,
  yaw = 0,
}: StickerEffectVisualProps) {
  const backgroundSticker = getBackgroundStickerConfig(optionId);
  if (backgroundSticker?.assetSrc) {
    return (
      <img
        alt=""
        aria-hidden="true"
        className="call-effect-sticker-image"
        draggable={false}
        height={1254}
        src={backgroundSticker.assetSrc}
        width={1254}
      />
    );
  }
  if (optionId === "background-bubbles") {
    return (
      <span aria-hidden="true" className="call-effect-bubbles">
        {BACKGROUND_PARTICLES.slice(0, 6).map((particle) => <i key={particle} />)}
      </span>
    );
  }
  if (optionId === "background-butterflies") {
    return (
      <span aria-hidden="true" className="call-effect-butterfly-swarm">
        {BACKGROUND_PARTICLES.slice(0, 6).map((particle) => (
          <i key={particle}><b /><em /><small /></i>
        ))}
      </span>
    );
  }
  if (optionId === "background-clouds") {
    return (
      <span aria-hidden="true" className="call-effect-clouds">
        {BACKGROUND_PARTICLES.slice(0, 4).map((particle) => <i key={particle}><b /></i>)}
      </span>
    );
  }
  if (optionId === "background-sunshine") {
    return <span aria-hidden="true" className="call-effect-sunshine"><i /><b /></span>;
  }
  if (optionId === "background-rainbow") {
    return (
      <span aria-hidden="true" className="call-effect-rainbow-reveal">
        <i className="is-rainbow" />
        <i className="is-sun" />
        <i className="is-ray" />
      </span>
    );
  }
  if (optionId === "background-confetti") {
    return (
      <span aria-hidden="true" className="call-effect-confetti">
        <span>🎉</span>
        {BACKGROUND_PARTICLES.slice(0, 6).map((particle) => <i key={particle} />)}
      </span>
    );
  }
  if (isBackgroundStickerEffect(optionId)) {
    return (
      <span
        aria-hidden="true"
        className={`call-effect-particles is-${getBackgroundKind(optionId)}`}
      >
        {BACKGROUND_PARTICLES.map((particle) => (
          <i key={particle}><b>{emoji}</b></i>
        ))}
      </span>
    );
  }
  if (optionId === "animal-duck") {
    // 전용 PNG 에셋이 들어오기 전까지 정면 부리와 별도 CSS 측면 부리를
    // 연속 교차시켜 한 장을 과도하게 scaleX 하는 현상을 피합니다.
    const sideBlend = Math.min(1, Math.max(0, (Math.abs(yaw) - 8) / 24));
    const leftBlend = yaw < 0 ? sideBlend : 0;
    const rightBlend = yaw > 0 ? sideBlend : 0;
    return (
      <span
        aria-hidden="true"
        className="call-effect-duck-beak"
        style={{
          "--mouth-open": mouthOpen,
          "--mouth-pucker": mouthPucker,
          "--mouth-yaw-scale": mouthYawScale,
          "--duck-front-opacity": 1 - sideBlend,
          "--duck-left-opacity": leftBlend,
          "--duck-right-opacity": rightBlend,
        } as CSSProperties}
      >
        <i className="is-upper"><b /></i>
        <i className="is-mouth" />
        <i className="is-lower"><b /></i>
        <i className="is-profile is-left"><b /></i>
        <i className="is-profile is-right"><b /></i>
      </span>
    );
  }
  if (!isAnimalFilter(optionId)) {
    return <span aria-label={emoji} className="call-placed-sticker-emoji" role="img">{emoji}</span>;
  }

  const animalKind = getAnimalKind(optionId);
  const faceYawScale = Math.min(1, Math.max(0.8, Math.cos((yaw * Math.PI) / 180)));
  const faceYawShift = Math.min(3, Math.max(-3, (yaw / 35) * 2.2));
  const facePitchShift = Math.min(2.2, Math.max(-2.2, pitch * 0.07));
  return (
    <span
      aria-hidden="true"
      className={`call-effect-animal is-${animalKind}`}
      style={{
        "--face-pitch-shift": `${facePitchShift}%`,
        "--face-yaw-scale": faceYawScale,
        "--face-yaw-shift": `${faceYawShift}%`,
      } as CSSProperties}
    >
      <span className="animal-mane" />
      <span className="animal-comb" />
      <span className="animal-marks"><i /><b /><em /></span>
      <span className="animal-eye-patches"><i /><b /></span>
      <span className="animal-eye-bumps"><i /><b /></span>
      <span className="animal-ears"><i className="is-left"><b /></i><i className="is-right"><b /></i></span>
      <span className="animal-cheeks"><i className="is-left" /><i className="is-right" /></span>
      <span className="animal-muzzle" />
      <span className="animal-beak"><i /><b /></span>
      <span className="animal-nose"><i /><b /></span>
      <span className="animal-whiskers is-left"><i /><b /><em /></span>
      <span className="animal-whiskers is-right"><i /><b /><em /></span>
    </span>
  );
}
