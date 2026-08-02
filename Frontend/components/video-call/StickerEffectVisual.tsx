import type { CSSProperties } from "react";

const FACE_EFFECT_IDS = new Set([
  "pig-nose",
  "fish-lips",
  "donkey-ears",
  "shinchan-brows",
  "bunny-ears",
  "cat-whiskers",
  "frog-cheeks",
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
    case "frog-cheeks":
      return 1.22;
    case "sparkle-crown":
      return 1.32;
    default:
      return 1;
  }
}

export async function playStickerEffectSound(optionId: string) {
  if (optionId !== "pig-nose") return;

  const AudioContextClass =
    window.AudioContext ??
    (window as typeof window & { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioContextClass) return;

  let context: AudioContext | null = null;
  try {
    context = new AudioContextClass();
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
    window.setTimeout(() => void context?.close(), 650);
  } catch {
    await context?.close().catch(() => undefined);
  }
}

type StickerEffectVisualProps = {
  emoji: string;
  mouthOpen?: number;
  optionId: string;
};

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
    case "frog-cheeks":
      return (
        <span aria-hidden="true" className="call-effect-frog" style={mouthStyle}>
          <i className="is-left-eye" />
          <i className="is-right-eye" />
          <i className="is-mouth" />
          <i className="is-tongue" />
        </span>
      );
    case "sparkle-crown":
      return (
        <span aria-hidden="true" className="call-effect-crown">
          <span>👑</span><i>✦</i><b>✦</b>
        </span>
      );
    case "butterfly-flight":
      return <span aria-hidden="true" className="call-effect-butterfly">🦋</span>;
    case "star-orbit":
      return (
        <span aria-hidden="true" className="call-effect-star-orbit">
          <span>⭐</span><i>✦</i><b>✦</b>
        </span>
      );
    case "heart-pop":
      return (
        <span aria-hidden="true" className="call-effect-heart-pop">
          <span>💖</span><i>♥</i><b>♥</b>
        </span>
      );
    case "rainbow-wiggle":
      return <span aria-hidden="true" className="call-effect-rainbow">🌈</span>;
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
