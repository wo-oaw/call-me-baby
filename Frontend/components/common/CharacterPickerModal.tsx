import { useState } from "react";
import { FIGMA_ASSETS } from "../../constants/figmaAssets";

type CharacterPickerModalProps = {
  open: boolean;
  initialSelected: string | null;
  onClose: () => void;
  onComplete: (character: string) => void;
};

export function CharacterPickerModal({ open, initialSelected, onClose: onRequestClose, onComplete }: CharacterPickerModalProps) {
  const [selected, setSelected] = useState<string | null>(initialSelected);

  const handleClose = () => {
    setSelected(null);
    onRequestClose();
  };
  const onClose = handleClose;

  if (!open) return null;

  return (
    <div
      className="character-picker-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="character-picker-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="character-picker-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="character-picker-header">
          <h2 id="character-picker-title">캐릭터 선택</h2>
          <button className="child-register-close" type="button" onClick={onClose} aria-label="캐릭터 선택 창 닫기">
            <img src={FIGMA_ASSETS.close} alt="" />
          </button>
        </div>
        <div className="character-picker-grid">
          {FIGMA_ASSETS.characters.map((character, index) => (
            <button
              key={character}
              className={selected === character ? "is-selected" : ""}
              type="button"
              onClick={() => setSelected(character)}
              aria-label={`캐릭터 ${index + 1}${selected === character ? " 선택됨" : ""}`}
              aria-pressed={selected === character}
            >
              <span className={`character-picker-image ${index === 6 ? "character-picker-image-has-baked-border" : ""}`}>
                <img src={character} alt="" />
              </span>
              {selected === character && <span className="character-picker-check" aria-hidden="true">✓</span>}
            </button>
          ))}
        </div>
        <button className="character-picker-complete" type="button" disabled={!selected} onClick={() => selected && onComplete(selected)}>
          선택 완료
        </button>
      </section>
    </div>
  );
}
