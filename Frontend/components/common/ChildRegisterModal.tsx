import { useEffect, useState, type FormEvent } from "react";
import { FIGMA_ASSETS } from "../../constants/figmaAssets";
import type { MockChild } from "../../data/mockChildren";
import { CharacterPickerModal } from "./CharacterPickerModal";
import { InterestPickerModal } from "./InterestPickerModal";

type ChildRegisterModalProps = {
  open: boolean;
  onClose: () => void;
  onSubmit: (child: MockChild) => void;
};

type RegisterForm = {
  name: string;
  year: string;
  month: string;
  day: string;
  gender: string;
  interests: string;
};

const INITIAL_FORM: RegisterForm = {
  name: "",
  year: "",
  month: "",
  day: "",
  gender: "",
  interests: "",
};

const YEARS = Array.from({ length: 27 }, (_, index) => String(2026 - index));
const MONTHS = Array.from({ length: 12 }, (_, index) => String(index + 1).padStart(2, "0"));
const DAYS = Array.from({ length: 31 }, (_, index) => String(index + 1).padStart(2, "0"));

export function ChildRegisterModal({ open, onClose, onSubmit }: ChildRegisterModalProps) {
  const [form, setForm] = useState(INITIAL_FORM);
  const [selectedCharacter, setSelectedCharacter] = useState<string | null>(null);
  const [isCharacterPickerOpen, setIsCharacterPickerOpen] = useState(false);
  const [isInterestPickerOpen, setIsInterestPickerOpen] = useState(false);

  useEffect(() => {
    if (!open) {
      setForm(INITIAL_FORM);
      setSelectedCharacter(null);
      setIsCharacterPickerOpen(false);
      setIsInterestPickerOpen(false);
      return;
    }

    const previousOverflow = document.body.style.overflow;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };

    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const updateField = (field: keyof RegisterForm, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const isComplete = Boolean(form.name.trim() && form.year && form.month && form.day && form.gender);
  const selectedInterests = form.interests
    .split(" #")
    .map((interest) => interest.replace(/^#/, "").trim())
    .filter(Boolean);

  const handleInterestComplete = (interests: string[]) => {
    setForm((current) => ({
      ...current,
      interests: interests.map((interest) => `#${interest}`).join(" "),
    }));
    setIsInterestPickerOpen(false);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
  event.preventDefault();

    if (!isComplete) {
      return;
    }

    onSubmit({
      id: Date.now(),
      name: form.name.trim(),
      nickname: form.name.trim(),
      birthDate: `${form.year}-${form.month}-${form.day}`,
      relationship:
        form.interests.trim() || "새로 등록한 아이예요.",
      profileImage: selectedCharacter,
      avatar: "🐣",
      accent: "yellow",
      gender: form.gender as "female" | "male" | "none",
      tags: selectedInterests,
    });
  };

  return (
    <div
      className="child-register-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="child-register-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="child-register-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="child-register-header">
          <h2 id="child-register-title">아이 등록하기</h2>
          <button className="child-register-close" type="button" onClick={onClose} aria-label="아이 등록 창 닫기">
            <img src={FIGMA_ASSETS.close} alt="" />
          </button>
        </div>

        <div className="child-register-profile" aria-label="프로필 캐릭터 등록">
          <button className="child-register-profile-button" type="button" onClick={() => setIsCharacterPickerOpen(true)}>
            <span className="child-register-avatar">
              <img
                src={selectedCharacter || FIGMA_ASSETS.registerAvatar}
                className={selectedCharacter ? "child-register-character-image" : "child-register-placeholder-image"}
                alt=""
              />
            </span>
            <span className="child-register-avatar-edit">
              <img src={FIGMA_ASSETS.registerAvatarEdit} alt="" />
            </span>
          </button>
        </div>

        <form className="child-register-form" onSubmit={handleSubmit}>
          <label className="child-register-field">
            <span>아이 이름</span>
            <input
              value={form.name}
              onChange={(event) => updateField("name", event.target.value)}
              placeholder="닉네임"
              autoFocus
              required
            />
          </label>

          <div className="child-register-field">
            <span>생년월일</span>
            <div className="child-register-birth-row">
              <select value={form.year} onChange={(event) => updateField("year", event.target.value)} aria-label="출생 연도" required>
                <option value="">연</option>
                {YEARS.map((year) => <option key={year} value={year}>{year}년</option>)}
              </select>
              <select value={form.month} onChange={(event) => updateField("month", event.target.value)} aria-label="출생 월" required>
                <option value="">월</option>
                {MONTHS.map((month) => <option key={month} value={month}>{Number(month)}월</option>)}
              </select>
              <select value={form.day} onChange={(event) => updateField("day", event.target.value)} aria-label="출생 일" required>
                <option value="">일</option>
                {DAYS.map((day) => <option key={day} value={day}>{Number(day)}일</option>)}
              </select>
            </div>
          </div>

          <label className="child-register-field">
            <span>성별</span>
            <select value={form.gender} onChange={(event) => updateField("gender", event.target.value)} required>
              <option value="">선택</option>
              <option value="female">여아</option>
              <option value="male">남아</option>
              <option value="none">선택 안 함</option>
            </select>
          </label>

          <div className="child-register-field">
            <span>관심사</span>
            <div className="child-register-interest-control">
              <input value={form.interests} placeholder="#첫째 #믿음직스러운 #든든한" readOnly aria-label="선택한 관심사" />
              <button type="button" onClick={() => setIsInterestPickerOpen(true)}>찾기</button>
            </div>
          </div>

          <button className="button button-primary child-register-submit" type="submit" disabled={!isComplete}>
            등록 완료
          </button>
        </form>

        <CharacterPickerModal
          open={isCharacterPickerOpen}
          initialSelected={selectedCharacter}
          onClose={() => setIsCharacterPickerOpen(false)}
          onComplete={(character) => {
            setSelectedCharacter(character);
            setIsCharacterPickerOpen(false);
          }}
        />
        <InterestPickerModal
          open={isInterestPickerOpen}
          initialSelected={selectedInterests}
          onClose={() => setIsInterestPickerOpen(false)}
          onComplete={handleInterestComplete}
        />
      </section>
    </div>
  );
}
