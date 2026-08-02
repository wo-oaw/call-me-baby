import type { CSSProperties } from "react";
import {
  ANIMAL_FILTER_CONFIGS,
  getAnimalFilterConfig,
  LEGACY_ANIMAL_FILTER_IDS,
} from "./animalFilterConfig";

const ANIMAL_FILTER_IDS = new Set(ANIMAL_FILTER_CONFIGS.map(({ id }) => id));

export function isAnimalFilter(optionId: string) {
  return ANIMAL_FILTER_IDS.has(optionId) || LEGACY_ANIMAL_FILTER_IDS.has(optionId);
}

export function isFaceStickerEffect(optionId: string) {
  return isAnimalFilter(optionId);
}

export function getFaceStickerScale(optionId: string) {
  return getAnimalFilterConfig(optionId)?.baseScale ?? 1;
}

type AnimalSound = {
  frequencies: number[];
  interval: number;
  length: number;
  phrase: string;
  pitch: number;
  ramp: number;
  type: OscillatorType;
};

const ANIMAL_SOUNDS: Record<string, AnimalSound> = {
  "animal-pig": { frequencies: [165, 130], interval: 0.23, length: 0.2, phrase: "꿀꿀!", pitch: 0.85, ramp: 0.58, type: "sawtooth" },
  "animal-rabbit": { frequencies: [520, 690], interval: 0.14, length: 0.12, phrase: "깡총 깡총!", pitch: 1.45, ramp: 1.18, type: "sine" },
  "animal-cat": { frequencies: [410, 530, 470], interval: 0.17, length: 0.2, phrase: "미야아아아오!", pitch: 1.35, ramp: 1.25, type: "triangle" },
  "animal-lion": { frequencies: [105, 82], interval: 0.26, length: 0.42, phrase: "어흥!", pitch: 0.65, ramp: 0.62, type: "sawtooth" },
  "animal-duck": { frequencies: [230, 190], interval: 0.2, length: 0.16, phrase: "꽥꽥!", pitch: 1.15, ramp: 0.68, type: "square" },
  "animal-chicken": { frequencies: [360, 300, 410], interval: 0.14, length: 0.12, phrase: "꼬끼오!", pitch: 1.15, ramp: 0.82, type: "square" },
  "animal-chick": { frequencies: [760, 880, 760], interval: 0.12, length: 0.1, phrase: "삐약 삐약!", pitch: 1.7, ramp: 1.08, type: "sine" },
  "animal-donkey": { frequencies: [190, 330, 160], interval: 0.2, length: 0.24, phrase: "히이잉!", pitch: 0.85, ramp: 1.3, type: "sawtooth" },
  "animal-dog": { frequencies: [180, 145], interval: 0.22, length: 0.16, phrase: "멍멍!", pitch: 0.95, ramp: 0.72, type: "square" },
  "animal-frog": { frequencies: [145, 120], interval: 0.28, length: 0.25, phrase: "개굴 개굴!", pitch: 0.8, ramp: 0.74, type: "sine" },
  "animal-bear": { frequencies: [115, 92], interval: 0.25, length: 0.34, phrase: "으르렁!", pitch: 0.65, ramp: 0.7, type: "sawtooth" },
  "animal-fox": { frequencies: [520, 680], interval: 0.15, length: 0.14, phrase: "캥캥!", pitch: 1.35, ramp: 1.2, type: "triangle" },
  "animal-panda": { frequencies: [300, 390], interval: 0.2, length: 0.18, phrase: "냠냠!", pitch: 1.15, ramp: 0.9, type: "sine" },
  "animal-tiger": { frequencies: [125, 86], interval: 0.24, length: 0.38, phrase: "어흥!", pitch: 0.72, ramp: 0.64, type: "sawtooth" },
  "animal-cow": { frequencies: [145, 105], interval: 0.26, length: 0.36, phrase: "음메!", pitch: 0.72, ramp: 0.68, type: "sawtooth" },
};

let stickerAudioContext: AudioContext | null = null;
let activeAnimalAudio: HTMLAudioElement | null = null;
let activeOscillators: OscillatorNode[] = [];
let lastSoundStartedAt = 0;

export function stopStickerEffectSound() {
  if (activeAnimalAudio) {
    activeAnimalAudio.pause();
    activeAnimalAudio.currentTime = 0;
    activeAnimalAudio = null;
  }
  activeOscillators.forEach((oscillator) => {
    try {
      oscillator.stop();
    } catch {
      // 이미 끝난 짧은 효과음은 정리만 하면 됩니다.
    }
  });
  activeOscillators = [];
}

export async function playStickerEffectSound(optionId: string) {
  const sound = ANIMAL_SOUNDS[optionId];
  if (!sound) return;
  const now = performance.now();
  if (now - lastSoundStartedAt < 120) return;
  lastSoundStartedAt = now;
  stopStickerEffectSound();

  const config = getAnimalFilterConfig(optionId);
  if (config?.soundAsset && config.soundAssetReady) {
    const audio = new Audio(config.soundAsset);
    activeAnimalAudio = audio;
    audio.preload = "auto";
    let fallbackStarted = false;
    const playFallbackOnce = () => {
      if (fallbackStarted || activeAnimalAudio !== audio) return;
      fallbackStarted = true;
      activeAnimalAudio = null;
      void playSynthesizedAnimalSound(optionId, sound);
    };
    audio.addEventListener("ended", () => {
      if (activeAnimalAudio === audio) activeAnimalAudio = null;
    }, { once: true });
    audio.addEventListener("error", playFallbackOnce, { once: true });
    try {
      await audio.play();
      return;
    } catch {
      playFallbackOnce();
      return;
    }
  }

  await playSynthesizedAnimalSound(optionId, sound);
}

async function playSynthesizedAnimalSound(optionId: string, sound: AnimalSound) {
  const AudioContextClass =
    window.AudioContext ??
    (window as typeof window & { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioContextClass) return;

  try {
    const context =
      stickerAudioContext && stickerAudioContext.state !== "closed"
        ? stickerAudioContext
        : new AudioContextClass();
    stickerAudioContext = context;
    if (context.state === "suspended") await context.resume();
    const start = context.currentTime;

    if ("speechSynthesis" in window && !window.speechSynthesis.speaking) {
      const utterance = new SpeechSynthesisUtterance(sound.phrase);
      utterance.lang = "ko-KR";
      utterance.pitch = sound.pitch;
      utterance.rate = 1.18;
      utterance.volume = 0.42;
      window.speechSynthesis.speak(utterance);
    }

    sound.frequencies.forEach((frequency, index) => {
      const at = start + index * sound.interval;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const filter = context.createBiquadFilter();
      oscillator.type = sound.type;
      oscillator.frequency.setValueAtTime(frequency, at);
      oscillator.frequency.exponentialRampToValueAtTime(
        Math.max(45, frequency * sound.ramp),
        at + sound.length,
      );
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(optionId.includes("chick") ? 1800 : 950, at);
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.13, at + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + sound.length);
      oscillator.connect(filter).connect(gain).connect(context.destination);
      activeOscillators.push(oscillator);
      oscillator.addEventListener("ended", () => {
        activeOscillators = activeOscillators.filter((node) => node !== oscillator);
      }, { once: true });
      oscillator.start(at);
      oscillator.stop(at + sound.length + 0.02);
    });
  } catch {
    stickerAudioContext = null;
  }
}

function getAnimalKind(optionId: string) {
  return optionId.replace("animal-", "");
}

type StickerPalettePreviewProps = { emoji: string; optionId: string };

export function StickerPalettePreview({ emoji, optionId }: StickerPalettePreviewProps) {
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

export function AnimalPawVisual({ optionId }: { optionId: string }) {
  const animalKind = getAnimalKind(optionId);
  return (
    <span aria-hidden="true" className={`call-animal-paw is-${animalKind}`}>
      <i className="is-palm" />
      <i className="is-toe is-one" />
      <i className="is-toe is-two" />
      <i className="is-toe is-three" />
      <i className="is-toe is-four" />
    </span>
  );
}
