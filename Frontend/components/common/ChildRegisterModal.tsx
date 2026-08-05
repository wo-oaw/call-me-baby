import { useEffect, useState, type FormEvent } from "react";
import type {
  ChildMutationInput,
  InterestOption,
} from "../../api/children";
import { FIGMA_ASSETS } from "../../constants/figmaAssets";
import { MAX_CHILD_NAME_LENGTH } from "../../constants/textLimits";
import { CharacterPickerModal } from "./CharacterPickerModal";
import { InterestPickerModal } from "./InterestPickerModal";

type ChildRegisterModalProps = {
  open: boolean;
  interests: InterestOption[];
  submitting?: boolean;
  errorMessage?: string | null;
  onClose: () => void;
  onSubmit: (child: ChildMutationInput) => void;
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

const YEARS = Array.from(
  { length: 27 },
  (_, index) => String(new Date().getFullYear() - index),
);
const MONTHS = Array.from({ length: 12 }, (_, index) => String(index + 1).padStart(2, "0"));
const DAYS = Array.from({ length: 31 }, (_, index) => String(index + 1).padStart(2, "0"));

export function ChildRegisterModal({
  open,
  interests,
  submitting = false,
  errorMessage,
  onClose,
  onSubmit,
}: ChildRegisterModalProps) {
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

  const birthDate = `${form.year}-${form.month}-${form.day}`;
  const parsedBirthDate = new Date(`${birthDate}T00:00:00`);
  const isValidBirthDate =
    Boolean(form.year && form.month && form.day) &&
    !Number.isNaN(parsedBirthDate.getTime()) &&
    parsedBirthDate.getFullYear() === Number(form.year) &&
    parsedBirthDate.getMonth() + 1 === Number(form.month) &&
    parsedBirthDate.getDate() === Number(form.day) &&
    parsedBirthDate <= new Date();
  const isComplete = Boolean(
    form.name.trim() && isValidBirthDate && form.gender,
  );
  const selectedInterests = form.interests
    .split(",")
    .filter(Boolean)
    .map(Number)
    .filter(Number.isFinite);
  const selectedInterestNames = selectedInterests
    .map((id) => interests.find((interest) => interest.id === id)?.name)
    .filter((name): name is string => Boolean(name));

  const handleInterestComplete = (interestIds: number[]) => {
    setForm((current) => ({
      ...current,
      interests: interestIds.join(","),
    }));
    setIsInterestPickerOpen(false);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
  event.preventDefault();

    if (!isComplete) {
      return;
    }

    onSubmit({
      name: form.name.trim(),
      birthDate,
      profileImageKey: selectedCharacter,
      gender: form.gender as ChildMutationInput["gender"],
      interestIds: selectedInterests,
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
        <div className="child-register-modal-card">
          <div className="child-register-modal-intro">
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
          </div>

          <form className="child-register-form" onSubmit={handleSubmit}>
          <label className="child-register-field">
            <span>아이 이름</span>
            <div className="text-input-with-count">
              <input
                aria-describedby="child-register-name-count"
                value={form.name}
                onChange={(event) =>
                  updateField(
                    "name",
                    event.target.value.slice(0, MAX_CHILD_NAME_LENGTH),
                  )
                }
                placeholder="닉네임"
                maxLength={MAX_CHILD_NAME_LENGTH}
                autoFocus
                required
              />
              <span className="text-input-count" id="child-register-name-count">
                {form.name.length}/{MAX_CHILD_NAME_LENGTH}
              </span>
            </div>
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
            <div className={`child-register-interest-control${selectedInterestNames.length ? " has-interests" : ""}`}>
              {selectedInterestNames.length ? (
                <div className="child-register-interest-chips" role="list" aria-label="선택한 관심사">
                  {selectedInterestNames.map((name) => (
                    <span className="child-register-interest-chip" role="listitem" key={name}>
                      {name}
                    </span>
                  ))}
                </div>
              ) : (
                <input
                  value=""
                  placeholder="#공룡 #우주 #축구"
                  readOnly
                  aria-label="선택한 관심사"
                />
              )}
              <button
                type="button"
                aria-label="관심사 선택 열기"
                onClick={() => setIsInterestPickerOpen(true)}
              >
                찾기
              </button>
            </div>
          </div>

          {errorMessage && <p className="child-form-error" role="alert">{errorMessage}</p>}
          <button className="button button-primary child-register-submit" type="submit" disabled={!isComplete || submitting}>
            {submitting ? "등록 중..." : "등록 완료"}
          </button>
          </form>
        </div>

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
          interests={interests}
          initialSelected={selectedInterests}
          onClose={() => setIsInterestPickerOpen(false)}
          onComplete={handleInterestComplete}
        />
      </section>
    </div>
  );
}
