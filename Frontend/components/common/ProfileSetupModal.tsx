import { useEffect, useState } from "react";
import { Button } from "./Button";
import { CharacterPickerModal } from "./CharacterPickerModal";
import "../../styles/profile-setup.css";
import profileCloseIcon from "../../src/assets/call/profile-close.svg";
import profileEditIcon from "../../src/assets/call/profile-edit.svg";
import profilePlaceholderIcon from "../../src/assets/call/profile-placeholder.svg";

type ProfileSetupModalProps = {
  open: boolean;
  onClose: () => void;
  onComplete?: (nickname: string) => void;
};

export function ProfileSetupModal({ open, onClose, onComplete }: ProfileSetupModalProps) {
  const [nickname, setNickname] = useState("");
  const [selectedCharacter, setSelectedCharacter] = useState<string | null>(null);
  const [characterPickerOpen, setCharacterPickerOpen] = useState(false);

  useEffect(() => {
    if (!open) {
      setNickname("");
      setSelectedCharacter(null);
      setCharacterPickerOpen(false);
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (characterPickerOpen) {
        setCharacterPickerOpen(false);
      } else {
        onClose();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [characterPickerOpen, onClose, open]);

  if (!open) return null;

  const handleComplete = () => {
    const trimmedNickname = nickname.trim();
    if (!trimmedNickname) return;
    onComplete?.(trimmedNickname);
  };

  return (
    <div
      className="profile-setup-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="profile-setup-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="profile-setup-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="profile-setup-header">
          <h1 id="profile-setup-title">통화 전 프로필 설정</h1>
          <button type="button" className="profile-setup-close" onClick={onClose} aria-label="프로필 설정 닫기">
            <img src={profileCloseIcon} alt="" />
          </button>
        </div>

        <div className="profile-setup-content">
          <div className="profile-setup-avatar" aria-label="프로필 이미지 설정">
            {selectedCharacter ? (
              <img className="profile-setup-character-image" src={selectedCharacter} alt="선택한 캐릭터" />
            ) : (
              <img className="profile-setup-placeholder-icon" src={profilePlaceholderIcon} alt="" />
            )}
            <button
              type="button"
              className="profile-setup-edit"
              aria-label="프로필 이미지 편집"
              onClick={() => setCharacterPickerOpen(true)}
            >
              <img src={profileEditIcon} alt="" />
            </button>
          </div>
          <label className="profile-nickname-field">
            <span className="sr-only">닉네임</span>
            <input
              type="text"
              value={nickname}
              onChange={(event) => setNickname(event.target.value)}
              placeholder="닉네임"
              maxLength={20}
            />
          </label>
        </div>

        <div className="profile-setup-actions">
          <Button variant="secondary" onClick={onClose}>취소</Button>
          <Button variant={nickname.trim() ? "primary" : "secondary"} disabled={!nickname.trim()} onClick={handleComplete}>
            설정 완료
          </Button>
        </div>
      </section>
      <CharacterPickerModal
        open={characterPickerOpen}
        initialSelected={selectedCharacter}
        nested
        onClose={() => setCharacterPickerOpen(false)}
        onComplete={(character) => {
          setSelectedCharacter(character);
          setCharacterPickerOpen(false);
        }}
      />
    </div>
  );
}
