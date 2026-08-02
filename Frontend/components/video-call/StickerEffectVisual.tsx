import type { CSSProperties } from "react";

const FACE_EFFECT_IDS = new Set([
  "pig-nose",
  "fish-lips",
  "donkey-ears",
  "shinchan-brows",
  "bunny-ears",
  "cat-whiskers",
  "duck-bill",
  "sparkle-crown",
]);

export function isFaceStickerEffect(optionId: string) {
  return FACE_EFFECT_IDS.has(optionId);
}

export function getFaceStickerScale(optionId: string) {
  switch (optionId) {
    case "pig-nose":
      return 0.72;
    case "fish-lips":
      return 0.9;
    case "donkey-ears":
      return 1.55;
    case "shinchan-brows":
      return 1.08;
    case "bunny-ears":
      return 1.65;
    case "cat-whiskers":
      return 1.16;
    case "duck-bill":
      return 0.92;
    case "sparkle-crown":
      return 1.32;
    default:
      return 1;
  }
}

let stickerAudioContext: AudioContext | null = null;

export async function playStickerEffectSound(optionId: string) {
  if (optionId !== "pig-nose") return;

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

    const now = context.currentTime;
    const gain = context.createGain();
    const filter = context.createBiquadFilter();
    const oscillator = context.createOscillator();
    const wobble = context.createOscillator();
    const wobbleGain = context.createGain();

    oscillator.type = "sawtooth";
    oscillator.frequency.setValueAtTime(165, now);
    oscillator.frequency.exponentialRampToValueAtTime(92, now + 0.13);
    oscillator.frequency.exponentialRampToValueAtTime(145, now + 0.26);
    oscillator.frequency.exponentialRampToValueAtTime(82, now + 0.42);

    wobble.type = "sine";
    wobble.frequency.setValueAtTime(18, now);
    wobbleGain.gain.setValueAtTime(24, now);
    wobble.connect(wobbleGain).connect(oscillator.frequency);

    filter.type = "lowpass";
    filter.frequency.setValueAtTime(780, now);
    filter.Q.setValueAtTime(5, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.18, now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.035, now + 0.19);
    gain.gain.exponentialRampToValueAtTime(0.16, now + 0.25);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.48);

    oscillator.connect(filter).connect(gain).connect(context.destination);
    oscillator.start(now);
    wobble.start(now);
    oscillator.stop(now + 0.5);
    wobble.stop(now + 0.5);
  } catch {
    stickerAudioContext = null;
  }
}

type StickerEffectVisualProps = {
  emoji: string;
  mouthOpen?: number;
  optionId: string;
};

type StickerPalettePreviewProps = {
  emoji: string;
  optionId: string;
};

export function StickerPalettePreview({
  emoji,
  optionId,
}: StickerPalettePreviewProps) {
  switch (optionId) {
    case "butterfly-flight":
      return <span aria-hidden="true" className="call-palette-butterfly"><i /><b /></span>;
    case "fish-lips":
      return <span aria-hidden="true" className="call-palette-lips"><i /><b /></span>;
    case "donkey-ears":
      return <span aria-hidden="true" className="call-palette-ears is-donkey"><i /><b /></span>;
    case "shinchan-brows":
      return <span aria-hidden="true" className="call-palette-brows"><i /><b /></span>;
    case "duck-bill":
      return <span aria-hidden="true" className="call-palette-duck"><i /><b /></span>;
    case "floating-clouds":
      return <span aria-hidden="true" className="call-palette-clouds"><i /><b /></span>;
    case "sunshine-glow":
      return <span aria-hidden="true" className="call-palette-sun"><i /></span>;
    default:
      return <span aria-hidden="true" className="call-palette-emoji">{emoji}</span>;
  }
}

export function StickerEffectVisual({
  emoji,
  mouthOpen = 0,
  optionId,
}: StickerEffectVisualProps) {
  const mouthStyle = {
    "--mouth-open": mouthOpen,
  } as CSSProperties;

  switch (optionId) {
    case "fish-lips":
      return (
        <span aria-hidden="true" className="call-effect-fish-lips" style={mouthStyle}>
          <i className="is-upper" />
          <i className="is-mouth" />
          <i className="is-lower" />
        </span>
      );
    case "donkey-ears":
      return (
        <span aria-hidden="true" className="call-effect-ear-pair is-donkey">
          <i className="is-left"><b /></i>
          <i className="is-right"><b /></i>
        </span>
      );
    case "bunny-ears":
      return (
        <span aria-hidden="true" className="call-effect-ear-pair is-bunny">
          <i className="is-left"><b /></i>
          <i className="is-right"><b /></i>
        </span>
      );
    case "shinchan-brows":
      return (
        <span aria-hidden="true" className="call-effect-brows">
          <i className="is-left" />
          <i className="is-right" />
        </span>
      );
    case "cat-whiskers":
      return (
        <span aria-hidden="true" className="call-effect-whiskers">
          <i className="is-nose" />
          <i className="is-left" />
          <i className="is-right" />
        </span>
      );
    case "duck-bill":
      return (
        <span aria-hidden="true" className="call-effect-duck-bill" style={mouthStyle}>
          <i className="is-upper" />
          <i className="is-mouth" />
          <i className="is-lower" />
        </span>
      );
    case "sparkle-crown":
      return (
        <span aria-hidden="true" className="call-effect-crown">
          <span>👑</span><i>✦</i><b>✦</b>
        </span>
      );
    case "butterfly-flight":
      return (
        <span aria-hidden="true" className="call-effect-butterfly-swarm">
          {Array.from({ length: 6 }, (_, index) => (
            <i key={index}><b /><em /><small /></i>
          ))}
        </span>
      );
    case "floating-clouds":
      return (
        <span aria-hidden="true" className="call-effect-clouds">
          {Array.from({ length: 4 }, (_, index) => <i key={index}><b /></i>)}
        </span>
      );
    case "sunshine-glow":
      return (
        <span aria-hidden="true" className="call-effect-sunshine">
          <i /><b />
        </span>
      );
    case "rainbow-wiggle":
      return (
        <span aria-hidden="true" className="call-effect-rainbow-reveal">
          <i className="is-rainbow" />
          <i className="is-sun" />
          <b className="is-ray" />
        </span>
      );
    case "confetti-pop":
      return (
        <span aria-hidden="true" className="call-effect-confetti">
          <span>🎉</span>{Array.from({ length: 6 }, (_, index) => <i key={index} />)}
        </span>
      );
    case "bubble-float":
      return (
        <span aria-hidden="true" className="call-effect-bubbles">
          {Array.from({ length: 6 }, (_, index) => <i key={index} />)}
        </span>
      );
    default:
      return (
        <span aria-label={emoji} className="call-placed-sticker-emoji" role="img">
          {emoji}
        </span>
      );
  }
}
