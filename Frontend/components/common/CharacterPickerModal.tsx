import { useEffect, useState } from "react";
import { FIGMA_ASSETS } from "../../constants/figmaAssets";
import characterCloseIcon from "../../src/assets/call/profile-close.svg";

type CharacterPickerModalProps = {
  open: boolean;
  initialSelected: string | null;
  onClose: () => void;
  onComplete: (character: string) => void;
  nested?: boolean;
};

export function CharacterPickerModal({
  open,
  initialSelected,
  onClose: onRequestClose,
  onComplete,
  nested = false,
}: CharacterPickerModalProps) {
  const [selected, setSelected] = useState<string | null>(initialSelected);

  useEffect(() => {
    if (open) {
      setSelected(initialSelected);
    }
  }, [open, initialSelected]);

  const handleClose = () => {
    setSelected(null);
    onRequestClose();
  };

  if (!open) return null;

  return (
    <div
      className={
        nested
          ? "character-picker-nested-layer"
          : "character-picker-backdrop"
      }
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          handleClose();
        }
      }}
    >
      <section
        className="character-picker-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="character-picker-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="character-picker-content">
          <div className="character-picker-header">
            <h2 id="character-picker-title">캐릭터 선택</h2>

            <button
              className="child-register-close"
              type="button"
              onClick={handleClose}
              aria-label="캐릭터 선택 창 닫기"
            >
              <img src={characterCloseIcon} alt="" />
            </button>
          </div>

          <div className="character-picker-grid">
            {FIGMA_ASSETS.childCharacters.map((character, index) => (
              <button
                key={character}
                className={selected === character ? "is-selected" : ""}
                type="button"
                onClick={() => setSelected(character)}
                aria-label={`캐릭터 ${index + 1}${
                  selected === character ? " 선택됨" : ""
                }`}
                aria-pressed={selected === character}
              >
                <span
                  className={`character-picker-image ${
                    index === 6
                      ? "character-picker-image-has-baked-border"
                      : ""
                  }`}
                >
                  <img src={character} alt="" />
                </span>

                {selected === character && (
                  <span
                    className="character-picker-check"
                    aria-hidden="true"
                  >
                    ✓
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>

        <button
          className="character-picker-complete"
          type="button"
          disabled={!selected}
          onClick={() => selected && onComplete(selected)}
        >
          선택 완료
        </button>
      </section>
    </div>
  );
}
