import { FormEvent, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  createChild,
  deleteChild,
  getChild,
  getInterestOptions,
  updateChild,
  type Child,
  type ChildGender,
  type InterestOption,
} from "../api/children";
import { CharacterPickerModal } from "../components/common/CharacterPickerModal";
import { ConfirmModal } from "../components/common/ConfirmModal";
import { ErrorState } from "../components/common/ErrorState";
import { InterestPickerModal } from "../components/common/InterestPickerModal";
import { Loading } from "../components/common/Loading";
import { FIGMA_ASSETS } from "../constants/figmaAssets";
import { ROUTES } from "../constants/routes";
import { MAX_CHILD_NAME_LENGTH } from "../constants/textLimits";

type EditForm = {
  name: string;
  birthDate: string;
  gender: ChildGender | "";
  interestIds: number[];
};

function getInitialForm(child?: Child): EditForm {
  return {
    name: (child?.name ?? "").slice(0, MAX_CHILD_NAME_LENGTH),
    birthDate: child?.birthDate ?? "",
    gender: child?.gender ?? "",
    interestIds: child?.interestIds ?? [],
  };
}

export function ChildFormPage() {
  const navigate = useNavigate();
  const { childId } = useParams();
  const isEdit = Boolean(childId);
  const [child, setChild] = useState<Child | undefined>();
  const [interestOptions, setInterestOptions] = useState<InterestOption[]>([]);
  const [form, setForm] = useState<EditForm>(() => getInitialForm());
  const [selectedCharacter, setSelectedCharacter] = useState<string | null>(null);
  const [isCharacterPickerOpen, setIsCharacterPickerOpen] = useState(false);
  const [isInterestPickerOpen, setIsInterestPickerOpen] = useState(false);
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    const load = async () => {
      setIsLoading(true);
      setErrorMessage(null);

      try {
        const numericChildId = childId ? Number(childId) : null;
        if (childId && (!Number.isInteger(numericChildId) || numericChildId! <= 0)) {
          throw new Error("올바르지 않은 아이 번호입니다.");
        }

        const [options, loadedChild] = await Promise.all([
          getInterestOptions(),
          numericChildId ? getChild(numericChildId) : Promise.resolve(undefined),
        ]);

        if (!active) return;
        setInterestOptions(options);
        setChild(loadedChild);
        setForm(getInitialForm(loadedChild));
        setSelectedCharacter(loadedChild?.profileImage ?? null);
      } catch (error) {
        if (active) {
          setErrorMessage(
            error instanceof Error
              ? error.message
              : "아이 정보를 불러오지 못했습니다.",
          );
        }
      } finally {
        if (active) setIsLoading(false);
      }
    };

    void load();
    return () => {
      active = false;
    };
  }, [childId]);

  const updateField = <K extends keyof EditForm>(
    field: K,
    value: EditForm[K],
  ) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const isFormComplete = Boolean(form.name.trim() && form.birthDate && form.gender);
  const savedInterestNames = new Map(
    child?.interestIds.map((id, index) => [id, child.tags[index]]) ?? [],
  );
  const selectedInterestNames = form.interestIds
    .map(
      (id) =>
        interestOptions.find((interest) => interest.id === id)?.name ??
        savedInterestNames.get(id),
    )
    .filter((name): name is string => Boolean(name));

  const handleInterestComplete = (interestIds: number[]) => {
    updateField("interestIds", interestIds);
    setIsInterestPickerOpen(false);
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!isFormComplete || isSubmitting) return;
    setIsSubmitting(true);
    setErrorMessage(null);

    const input = {
      name: form.name.trim(),
      birthDate: form.birthDate,
      profileImageKey: selectedCharacter,
      gender: form.gender as ChildGender,
      interestIds: form.interestIds,
    };

    try {
      if (childId) {
        await updateChild(Number(childId), input);
      } else {
        await createChild(input);
      }
      navigate(ROUTES.children);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "아이 정보를 저장하지 못했습니다.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const removeChild = async () => {
    if (!childId || isSubmitting) return;
    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      await deleteChild(Number(childId));
      navigate(ROUTES.children);
    } catch (error) {
      setIsDeleteConfirmOpen(false);
      setErrorMessage(
        error instanceof Error ? error.message : "아이 정보를 삭제하지 못했습니다.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading) {
    return <Loading label="아이 정보를 불러오는 중이에요." />;
  }

  if (errorMessage && isEdit && !child) {
    return (
      <ErrorState
        title="아이 정보를 불러오지 못했어요."
        description={errorMessage}
        onRetry={() => navigate(ROUTES.children)}
      />
    );
  }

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
        <div className="child-edit-content">
          <div className="child-edit-intro">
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
          </div>

          <form className="child-edit-form" onSubmit={submit}>
          <label className="child-edit-field">
            <span>아이 이름</span>
            <div className="text-input-with-count">
              <input
                aria-describedby="child-edit-name-count"
                value={form.name}
                onChange={(event) =>
                  updateField(
                    "name",
                    event.target.value.slice(0, MAX_CHILD_NAME_LENGTH),
                  )
                }
                placeholder="아이 이름"
                maxLength={MAX_CHILD_NAME_LENGTH}
                required
              />
              <span className="text-input-count" id="child-edit-name-count">
                {form.name.length}/{MAX_CHILD_NAME_LENGTH}
              </span>
            </div>
          </label>

          <div className="child-edit-field-row">
            <label className="child-edit-field">
              <span>생년월일</span>
              <input
                type="date"
                value={form.birthDate}
                max={new Date().toISOString().slice(0, 10)}
                onChange={(event) => updateField("birthDate", event.target.value)}
                required
              />
            </label>
            <label className="child-edit-field">
              <span>성별</span>
              <select
                value={form.gender}
                onChange={(event) =>
                  updateField("gender", event.target.value as EditForm["gender"])
                }
                required
              >
                <option value="">선택</option>
                <option value="female">여자</option>
                <option value="male">남자</option>
                <option
                  value="none"
                  disabled={isEdit && child?.gender !== "none"}
                >
                  미정
                </option>
              </select>
            </label>
          </div>

          <label className="child-edit-field">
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
          </label>

          {errorMessage && <p className="child-form-error" role="alert">{errorMessage}</p>}
          <button className="child-edit-submit" type="submit" disabled={!isFormComplete || isSubmitting}>
            {isSubmitting ? "저장 중..." : isEdit ? "수정 완료" : "등록 완료"}
          </button>
          </form>
        </div>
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
        interests={interestOptions}
        initialSelected={form.interestIds}
        onClose={() => setIsInterestPickerOpen(false)}
        onComplete={handleInterestComplete}
      />

      <ConfirmModal
        open={isDeleteConfirmOpen}
        title="아이 정보를 삭제할까요?"
        description="삭제한 아이 정보는 다시 복구할 수 없어요."
        confirmLabel="삭제"
        onCancel={() => setIsDeleteConfirmOpen(false)}
        onConfirm={() => void removeChild()}
      />
    </div>
  );
}
