const ANIMAL_FILTER_IDS = new Set([
  "animal-pig",
  "animal-rabbit",
  "animal-cat",
  "animal-lion",
]);

export function isAnimalFilter(optionId: string) {
  return ANIMAL_FILTER_IDS.has(optionId);
}

export function isFaceStickerEffect(optionId: string) {
  return isAnimalFilter(optionId);
}

export function getFaceStickerScale(optionId: string) {
  switch (optionId) {
    case "animal-rabbit":
      return 1.08;
    case "animal-lion":
      return 1.16;
    default:
      return 1;
  }
}

let stickerAudioContext: AudioContext | null = null;

export async function playStickerEffectSound(optionId: string) {
  if (optionId !== "animal-pig") return;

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

type StickerPalettePreviewProps = {
  emoji: string;
  optionId: string;
};

function getAnimalKind(optionId: string) {
  return optionId.replace("animal-", "");
}

export function StickerPalettePreview({
  emoji,
  optionId,
}: StickerPalettePreviewProps) {
  if (!isAnimalFilter(optionId)) {
    return <span aria-hidden="true" className="call-palette-emoji">{emoji}</span>;
  }

  const animalKind = getAnimalKind(optionId);
  return (
    <span aria-hidden="true" className={`call-palette-animal is-${animalKind}`}>
      <span className="is-mane" />
      <i className="is-left-ear"><b /></i>
      <i className="is-right-ear"><b /></i>
      <span className="is-face">
        <i className="is-nose" />
        <b className="is-cheek is-left" />
        <b className="is-cheek is-right" />
      </span>
    </span>
  );
}

type StickerEffectVisualProps = {
  emoji: string;
  mouthOpen?: number;
  optionId: string;
};

export function StickerEffectVisual({
  emoji,
  optionId,
}: StickerEffectVisualProps) {
  if (!isAnimalFilter(optionId)) {
    return (
      <span aria-label={emoji} className="call-placed-sticker-emoji" role="img">
        {emoji}
      </span>
    );
  }

  const animalKind = getAnimalKind(optionId);
  return (
    <span aria-hidden="true" className={`call-effect-animal is-${animalKind}`}>
      <span className="animal-mane" />
      <span className="animal-ears">
        <i className="is-left"><b /></i>
        <i className="is-right"><b /></i>
      </span>
      <span className="animal-cheeks">
        <i className="is-left" />
        <i className="is-right" />
      </span>
      <span className="animal-muzzle" />
      <span className="animal-nose"><i /><b /></span>
      <span className="animal-whiskers is-left"><i /><b /><em /></span>
      <span className="animal-whiskers is-right"><i /><b /><em /></span>
    </span>
  );
}
