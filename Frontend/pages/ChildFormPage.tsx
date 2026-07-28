import { FormEvent, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { CharacterPickerModal } from "../components/common/CharacterPickerModal";
import { ConfirmModal } from "../components/common/ConfirmModal";
import { InterestPickerModal } from "../components/common/InterestPickerModal";
import { FIGMA_ASSETS } from "../constants/figmaAssets";
import { ROUTES } from "../constants/routes";
import { getStoredChildren, saveStoredChildren } from "../data/childrenStorage";
import { mockChildren, type MockChild } from "../data/mockChildren";

type EditForm = {
  name: string;
  birthDate: string;
  gender: string;
  interests: string;
};

function getInterests(child?: MockChild) {
  if (child?.tags?.length) {
    return child.tags.map((tag) => (tag.startsWith("#") ? tag : `#${tag}`)).join(" ");
  }

  return child?.relationship ?? "";
}

function parseInterests(value: string) {
  return value
    .split(" #")
    .map((interest) => interest.replace(/^#/, "").trim())
    .filter(Boolean);
}

function getInitialForm(child?: MockChild): EditForm {
  return {
    name: child?.name ?? "",
    birthDate: child?.birthDate ?? "",
    gender: child?.gender ?? "",
    interests: getInterests(child),
  };
}

function getTags(value: string) {
  return parseInterests(value);
}

export function ChildFormPage() {
  const navigate = useNavigate();
  const { childId } = useParams();
  const isEdit = Boolean(childId);
  const [storedChildren, setStoredChildren] = useState<MockChild[]>(() => getStoredChildren());
  const child = childId
    ? storedChildren.find((item) => String(item.id) === childId) ?? mockChildren.find((item) => String(item.id) === childId)
    : undefined;
  const [form, setForm] = useState<EditForm>(() => getInitialForm(child));
  const [selectedCharacter, setSelectedCharacter] = useState<string | null>(() => child?.profileImage ?? null);
  const [isCharacterPickerOpen, setIsCharacterPickerOpen] = useState(false);
  const [isInterestPickerOpen, setIsInterestPickerOpen] = useState(false);
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false);

  const updateField = (field: keyof EditForm, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const isFormComplete = Boolean(form.name.trim() && form.birthDate && form.gender);
  const selectedInterests = parseInterests(form.interests);

  const handleInterestComplete = (interests: string[]) => {
    updateField("interests", interests.map((interest) => `#${interest}`).join(" "));
    setIsInterestPickerOpen(false);
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!isFormComplete) return;

    const id = childId ? Number(childId) : Date.now();
    const nextChild: MockChild = {
      id,
      name: form.name.trim(),
      nickname: form.name.trim(),
      birthDate: form.birthDate,
      relationship: form.interests.trim(),
      profileImage: selectedCharacter,
      avatar: child?.avatar ?? "",
      accent: child?.accent ?? "yellow",
      gender: form.gender as MockChild["gender"],
      tags: getTags(form.interests),
    };
    const nextChildren = storedChildren.some((item) => item.id === id)
      ? storedChildren.map((item) => (item.id === id ? nextChild : item))
      : [...storedChildren, nextChild];

    setStoredChildren(nextChildren);
    saveStoredChildren(nextChildren);
    navigate(ROUTES.children);
  };

  const removeChild = () => {
    if (!childId) return;

    const nextChildren = storedChildren.filter((item) => String(item.id) !== childId);
    setStoredChildren(nextChildren);
    saveStoredChildren(nextChildren);
    setIsDeleteConfirmOpen(false);
    navigate(ROUTES.children);
  };

  return (
    <div
      className="child-edit-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) navigate(ROUTES.children);
      }}
    >
      <section
        className="child-edit-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="child-edit-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="child-edit-header">
          <h1 id="child-edit-title">{isEdit ? "아이 수정하기" : "아이 등록하기"}</h1>
          {isEdit && (
            <button className="child-edit-delete" type="button" onClick={() => setIsDeleteConfirmOpen(true)}>
              삭제
            </button>
          )}
        </header>

        <button className="child-edit-profile-button" type="button" onClick={() => setIsCharacterPickerOpen(true)}>
          <span className="child-edit-profile-image">
            <img
              src={selectedCharacter || FIGMA_ASSETS.registerAvatar}
              className={selectedCharacter ? "child-edit-character-image" : "child-edit-placeholder-image"}
              alt={selectedCharacter ? "선택한 캐릭터" : "기본 프로필 이미지"}
            />
          </span>
          <span className="child-edit-profile-edit" aria-hidden="true">
            <img src={FIGMA_ASSETS.registerAvatarEdit} alt="" />
          </span>
        </button>

        <form className="child-edit-form" onSubmit={submit}>
          <label className="child-edit-field">
            <span>아이 이름</span>
            <input value={form.name} onChange={(event) => updateField("name", event.target.value)} placeholder="아이 이름" required />
          </label>

          <div className="child-edit-field-row">
            <label className="child-edit-field">
              <span>생년월일</span>
              <input type="date" value={form.birthDate} onChange={(event) => updateField("birthDate", event.target.value)} required />
            </label>
            <label className="child-edit-field">
              <span>성별</span>
              <select value={form.gender} onChange={(event) => updateField("gender", event.target.value)} required>
                <option value="">선택</option>
                <option value="female">여자</option>
                <option value="male">남자</option>
                <option value="none">미정</option>
              </select>
            </label>
          </div>

          <label className="child-edit-field">
            <span>관심사</span>
            <div className="child-register-interest-control">
              <input value={form.interests} placeholder="#첫째 #믿음직스러운 #든든한" readOnly aria-label="선택한 관심사" />
              <button type="button" onClick={() => setIsInterestPickerOpen(true)}>찾기</button>
            </div>
          </label>

          <button className="child-edit-submit" type="submit" disabled={!isFormComplete}>
            {isEdit ? "수정 완료" : "등록 완료"}
          </button>
        </form>
      </section>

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

      <ConfirmModal
        open={isDeleteConfirmOpen}
        title="아이 정보를 삭제할까요?"
        description="삭제한 아이 정보는 다시 복구할 수 없어요."
        confirmLabel="삭제"
        onCancel={() => setIsDeleteConfirmOpen(false)}
        onConfirm={removeChild}
      />
    </div>
  );
}
