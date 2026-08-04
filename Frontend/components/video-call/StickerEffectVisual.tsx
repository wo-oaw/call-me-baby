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

type AnimalSound = {
  attack: number;
  filterFrequency: number;
  frequencies: number[];
  gain?: number;
  interval: number;
  length: number;
  modulationDepth: number;
  modulationRate: number;
  noiseAmount: number;
  ramp: number;
  type: OscillatorType;
};

const ANIMAL_SOUNDS: Record<string, AnimalSound> = {
  "animal-pig": { attack: 0.012, filterFrequency: 700, frequencies: [165, 130], interval: 0.2, length: 0.2, modulationDepth: 32, modulationRate: 24, noiseAmount: 0.12, ramp: 0.55, type: "sawtooth" },
  "animal-rabbit": { attack: 0.005, filterFrequency: 1600, frequencies: [420, 620], interval: 0.1, length: 0.08, modulationDepth: 8, modulationRate: 10, noiseAmount: 0.02, ramp: 1.4, type: "sine" },
  "animal-cat": { attack: 0.02, filterFrequency: 1400, frequencies: [640, 520, 410], interval: 0.13, length: 0.22, modulationDepth: 35, modulationRate: 5.5, noiseAmount: 0.025, ramp: 0.82, type: "triangle" },
  "animal-lion": { attack: 0.03, filterFrequency: 520, frequencies: [92, 70, 55], gain: 0.15, interval: 0.16, length: 0.4, modulationDepth: 18, modulationRate: 28, noiseAmount: 0.22, ramp: 0.58, type: "sawtooth" },
  "animal-duck": { attack: 0.008, filterFrequency: 1100, frequencies: [310, 230], interval: 0.18, length: 0.16, modulationDepth: 25, modulationRate: 22, noiseAmount: 0.16, ramp: 0.65, type: "square" },
  "animal-chicken": { attack: 0.004, filterFrequency: 1700, frequencies: [520, 390, 610], interval: 0.1, length: 0.1, modulationDepth: 45, modulationRate: 30, noiseAmount: 0.08, ramp: 0.78, type: "square" },
  "animal-chick": { attack: 0.003, filterFrequency: 2500, frequencies: [980, 1250, 1050], interval: 0.095, length: 0.08, modulationDepth: 25, modulationRate: 18, noiseAmount: 0.015, ramp: 1.08, type: "sine" },
  "animal-dog": { attack: 0.006, filterFrequency: 900, frequencies: [220, 145], interval: 0.16, length: 0.14, modulationDepth: 18, modulationRate: 36, noiseAmount: 0.2, ramp: 0.6, type: "square" },
  "animal-frog": { attack: 0.015, filterFrequency: 600, frequencies: [155, 118], interval: 0.24, length: 0.3, modulationDepth: 22, modulationRate: 26, noiseAmount: 0.12, ramp: 0.72, type: "sine" },
  "animal-cow": { attack: 0.025, filterFrequency: 650, frequencies: [165, 120, 92], interval: 0.17, length: 0.36, modulationDepth: 20, modulationRate: 7, noiseAmount: 0.11, ramp: 0.68, type: "sawtooth" },
  "animal-elephant": { attack: 0.018, filterFrequency: 1600, frequencies: [420, 610, 820], gain: 0.14, interval: 0.11, length: 0.25, modulationDepth: 60, modulationRate: 8, noiseAmount: 0.09, ramp: 1.25, type: "sawtooth" },
  "animal-sheep": { attack: 0.018, filterFrequency: 1200, frequencies: [390, 310, 350], interval: 0.16, length: 0.25, modulationDepth: 55, modulationRate: 10, noiseAmount: 0.08, ramp: 0.82, type: "triangle" },
  "animal-horse": { attack: 0.012, filterFrequency: 2000, frequencies: [720, 520, 830, 610], interval: 0.11, length: 0.16, modulationDepth: 70, modulationRate: 9, noiseAmount: 0.06, ramp: 1.12, type: "sawtooth" },
  "animal-monkey": { attack: 0.005, filterFrequency: 2200, frequencies: [620, 860, 720, 940], interval: 0.09, length: 0.11, modulationDepth: 45, modulationRate: 16, noiseAmount: 0.04, ramp: 1.18, type: "triangle" },
};

let stickerAudioContext: AudioContext | null = null;
let activeAnimalAudio: HTMLAudioElement | null = null;
let activeSoundNodes: AudioScheduledSourceNode[] = [];
let lastSoundStartedAt = 0;

export function stopStickerEffectSound() {
  if (activeAnimalAudio) {
    activeAnimalAudio.pause();
    activeAnimalAudio.currentTime = 0;
    activeAnimalAudio = null;
  }
  activeSoundNodes.forEach((source) => {
    try {
      source.stop();
    } catch {
      // 이미 끝난 짧은 효과음은 정리만 하면 됩니다.
    }
  });
  activeSoundNodes = [];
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
      void playSynthesizedAnimalSound(sound);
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

  await playSynthesizedAnimalSound(sound);
}

async function playSynthesizedAnimalSound(sound: AnimalSound) {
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
    const masterGain = context.createGain();
    const compressor = context.createDynamicsCompressor();
    masterGain.gain.setValueAtTime(0.62, start);
    compressor.threshold.setValueAtTime(-18, start);
    compressor.knee.setValueAtTime(12, start);
    compressor.ratio.setValueAtTime(6, start);
    masterGain.connect(compressor).connect(context.destination);
    const rememberSource = (source: AudioScheduledSourceNode) => {
      activeSoundNodes.push(source);
      source.addEventListener("ended", () => {
        activeSoundNodes = activeSoundNodes.filter((node) => node !== source);
      }, { once: true });
    };

    sound.frequencies.forEach((frequency, index) => {
      const at = start + index * sound.interval;
      const carrier = context.createOscillator();
      const modulator = context.createOscillator();
      const modulationGain = context.createGain();
      const gain = context.createGain();
      const filter = context.createBiquadFilter();
      carrier.type = sound.type;
      carrier.frequency.setValueAtTime(frequency, at);
      carrier.frequency.exponentialRampToValueAtTime(
        Math.max(45, frequency * sound.ramp),
        at + sound.length,
      );
      modulator.type = "sine";
      modulator.frequency.setValueAtTime(sound.modulationRate, at);
      modulationGain.gain.setValueAtTime(sound.modulationDepth, at);
      modulator.connect(modulationGain).connect(carrier.frequency);
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(sound.filterFrequency, at);
      filter.Q.setValueAtTime(3.5, at);
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(
        sound.gain ?? 0.11,
        at + sound.attack,
      );
      gain.gain.exponentialRampToValueAtTime(0.0001, at + sound.length);
      carrier.connect(filter).connect(gain).connect(masterGain);

      const noiseLength = Math.max(1, Math.ceil(context.sampleRate * sound.length));
      const noiseBuffer = context.createBuffer(1, noiseLength, context.sampleRate);
      const noiseData = noiseBuffer.getChannelData(0);
      for (let sample = 0; sample < noiseData.length; sample += 1) {
        noiseData[sample] = (Math.random() * 2 - 1) * (1 - sample / noiseData.length * 0.35);
      }
      const noise = context.createBufferSource();
      const noiseFilter = context.createBiquadFilter();
      const noiseGain = context.createGain();
      noise.buffer = noiseBuffer;
      noiseFilter.type = "bandpass";
      noiseFilter.frequency.setValueAtTime(sound.filterFrequency * 0.8, at);
      noiseFilter.Q.setValueAtTime(1.4, at);
      noiseGain.gain.setValueAtTime(0.0001, at);
      noiseGain.gain.exponentialRampToValueAtTime(
        Math.max(0.001, sound.noiseAmount),
        at + sound.attack,
      );
      noiseGain.gain.exponentialRampToValueAtTime(0.0001, at + sound.length);
      noise.connect(noiseFilter).connect(noiseGain).connect(masterGain);

      rememberSource(carrier);
      rememberSource(modulator);
      rememberSource(noise);
      carrier.start(at);
      modulator.start(at);
      noise.start(at);
      carrier.stop(at + sound.length + 0.02);
      modulator.stop(at + sound.length + 0.02);
      noise.stop(at + sound.length + 0.02);
    });
  } catch {
    stickerAudioContext = null;
  }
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
