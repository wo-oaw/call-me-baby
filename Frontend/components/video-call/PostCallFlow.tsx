import { useMemo, useState } from "react";
import postCallCharacter from "../../assets/video-call/post-call/character.webp";
import closeIcon from "../../assets/video-call/post-call/close.svg";
import memoSavedImage from "../../assets/video-call/post-call/memo-saved.webp";
import searchIcon from "../../assets/video-call/post-call/search.svg";
import {
  DiaryApiError,
  getAllDiaries,
  requestDiaryGeneration,
  saveDiaryMemo,
} from "../../api/diaries";

type PostCallFlowProps = {
  callRoomId?: number;
  childName: string;
  diaryId?: number | null;
  onComplete: () => void;
};

type InterestCategory = {
  name: string;
  items: string[];
};

const MAX_MEMO_LENGTH = 320;
const MAX_INTERESTS = 5;

// TODO: SST 통화 분석 API가 연결되면 응답으로 교체합니다.
const SUGGESTED_INTERESTS = ["그림·색칠", "공룡", "우주·천문"];

const INTEREST_CATEGORIES: InterestCategory[] = [
  {
    name: "이야기·상상·캐릭터",
    items: ["동화", "공주", "영웅", "마법", "상상 놀이", "캐릭터"],
  },
  {
    name: "생명·자연·과학",
    items: ["반려동물", "야생·바다동물", "공룡", "곤충·작은 생물", "식물·기르기", "우주·천문", "과학·실험"],
  },
  {
    name: "만들기·예술·창작",
    items: ["그림·색칠", "종이접기", "블록", "노래", "악기", "춤", "사진"],
  },
  {
    name: "운동·스포츠",
    items: ["축구", "수영", "자전거", "달리기", "야구", "태권도"],
  },
  {
    name: "탈것·기계·로봇",
    items: ["자동차", "기차", "비행기", "중장비", "로봇", "우주선"],
  },
  {
    name: "음식·요리·생활",
    items: ["요리", "베이킹", "과일", "간식", "시장 놀이", "정리"],
  },
  {
    name: "사람·사회·직업",
    items: ["가족", "친구", "소방관", "의사", "선생님", "경찰관"],
  },
  {
    name: "게임·놀이·퍼즐",
    items: ["보드게임", "퍼즐", "숨바꼭질", "역할 놀이", "퀴즈"],
  },
  {
    name: "감정·관계·성장",
    items: ["기쁨", "속상함", "용기", "친구 관계", "새로운 도전"],
  },
  {
    name: "배움·언어·지식",
    items: ["한글", "숫자", "영어", "책 읽기", "역사", "세계 문화"],
  },
];

export function PostCallFlow({
  callRoomId,
  childName,
  diaryId = null,
  onComplete,
}: PostCallFlowProps) {
  const [memo, setMemo] = useState("");
  const [interestModalOpen, setInterestModalOpen] = useState(false);
  const [selectedInterests, setSelectedInterests] = useState<string[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const displayedInterests = [...new Set([...SUGGESTED_INTERESTS, ...selectedInterests])];

  const toggleSuggestedInterest = (interest: string) => {
    setSelectedInterests((current) => {
      if (current.includes(interest)) {
        return current.filter((item) => item !== interest);
      }
      if (current.length >= MAX_INTERESTS) return current;
      return [...current, interest];
    });
  };

  const savePostCallMemo = async () => {
    const memoContent = memo.trim();
    if (!memoContent || isSaving) return;
    if (!callRoomId) {
      setSaveError("통화 정보를 확인하지 못했어요. 홈에서 다시 시도해 주세요.");
      return;
    }

    setIsSaving(true);
    setSaveError(null);

    try {
      if (diaryId) {
        await saveDiaryMemo(diaryId, memoContent);
      } else {
        try {
          await requestDiaryGeneration(callRoomId, memoContent);
        } catch (error) {
          if (
            !(error instanceof DiaryApiError) ||
            error.status !== 409 ||
            error.code !== "DUPLICATE_RESOURCE"
          ) {
            throw error;
          }

          const diaries = await getAllDiaries();
          const memoDiaryId =
            diaries.find((item) => item.callRoomId === callRoomId)?.id ?? null;
          if (!memoDiaryId) throw error;

          await saveDiaryMemo(memoDiaryId, memoContent);
        }
      }

      setSaved(true);
    } catch (error) {
      setSaveError(
        error instanceof Error
          ? error.message
          : "메모를 저장하지 못했어요. 잠시 후 다시 시도해 주세요.",
      );
    } finally {
      setIsSaving(false);
    }
  };

  if (saved) {
    return (
      <section aria-labelledby="memo-saved-title" className="post-call-saved-screen">
        <div className="post-call-saved-content">
          <h1 id="memo-saved-title">메모가 저장되었어요!</h1>
          <img alt="여우와 토끼가 함께 만든 그림일기" src={memoSavedImage} />
          <button onClick={onComplete} type="button">홈으로</button>
        </div>
      </section>
    );
  }

  return (
    <div className="post-call-overlay">
      <section aria-labelledby="post-call-title" aria-modal="true" className="post-call-dialog" role="dialog">
        <div aria-hidden="true" className="post-call-tape" />
        <div className="post-call-paper">
          <h1 id="post-call-title">{childName}와의 통화는 어땠나요?</h1>
          <label className="post-call-memo-field">
            <span className="sr-only">통화 메모</span>
            <textarea
              aria-describedby="post-call-memo-count"
              aria-label="통화 메모"
              maxLength={MAX_MEMO_LENGTH}
              onChange={(event) => {
                setMemo(event.target.value.slice(0, MAX_MEMO_LENGTH));
                if (saveError) setSaveError(null);
              }}
              value={memo}
            />
            <span aria-live="polite" className="post-call-memo-count" id="post-call-memo-count">
              {memo.length}/{MAX_MEMO_LENGTH}
            </span>
          </label>

          <div className="post-call-interest-panel">
            <div className="post-call-interest-heading">
              <div>
                <span>오늘 발견한 관심사</span>
                <small>통화 분석으로 제안된 관심사 중 프로필에 추가할 항목을 골라주세요.</small>
              </div>
            </div>

            <div className="post-call-interest-row">
              <div className="post-call-interest-chips">
                {displayedInterests.map((interest) => (
                  <button
                    aria-pressed={selectedInterests.includes(interest)}
                    className={selectedInterests.includes(interest) ? "is-selected" : ""}
                    key={interest}
                    onClick={() => toggleSuggestedInterest(interest)}
                    type="button"
                  >
                    {interest}
                  </button>
                ))}
                <button className="is-add" onClick={() => setInterestModalOpen(true)} type="button">
                  + 직접 추가
                </button>
              </div>
              <span className="post-call-interest-count">
                {selectedInterests.length}/{MAX_INTERESTS}
              </span>
            </div>
            <p>
              키워드를 누르면 추가되고, 한 번 더 누르면 해제돼요.
            </p>
          </div>

          <div className="post-call-pet" aria-hidden="true">
            <img alt="" src={postCallCharacter} />
          </div>
        </div>

        <div className="post-call-actions">
          <button className="is-skip" onClick={onComplete} type="button">건너뛰기</button>
          <button
            className="is-save"
            disabled={!memo.trim() || isSaving}
            onClick={() => void savePostCallMemo()}
            type="button"
          >
            {isSaving ? "저장 중" : "저장"}
          </button>
          {saveError && (
            <p className="post-call-save-error" role="alert">
              {saveError}
            </p>
          )}
        </div>
      </section>

      {interestModalOpen && (
        <InterestPicker
          selected={selectedInterests}
          onCancel={() => setInterestModalOpen(false)}
          onConfirm={(interests) => {
            setSelectedInterests(interests);
            setInterestModalOpen(false);
          }}
        />
      )}
    </div>
  );
}

type InterestPickerProps = {
  selected: string[];
  onCancel: () => void;
  onConfirm: (interests: string[]) => void;
};

function InterestPicker({ selected, onCancel, onConfirm }: InterestPickerProps) {
  const [activeCategory, setActiveCategory] = useState(INTEREST_CATEGORIES[1].name);
  const [draft, setDraft] = useState(selected);
  const [query, setQuery] = useState("");

  const category = INTEREST_CATEGORIES.find((item) => item.name === activeCategory) ?? INTEREST_CATEGORIES[0];
  const matchingItems = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    if (!normalizedQuery) return category.items;
    return INTEREST_CATEGORIES.flatMap((item) => item.items).filter((item) =>
      item.toLowerCase().includes(normalizedQuery),
    );
  }, [category.items, query]);

  const toggleInterest = (interest: string) => {
    setDraft((current) => {
      if (current.includes(interest)) {
        return current.filter((item) => item !== interest);
      }
      if (current.length >= MAX_INTERESTS) return current;
      return [...current, interest];
    });
  };

  return (
    <div className="interest-picker-backdrop">
      <section aria-labelledby="interest-picker-title" aria-modal="true" className="interest-picker" role="dialog">
        <header>
          <div>
            <h2 id="interest-picker-title">아이의 관심사를 선택해 주세요</h2>
            <p>선택한 항목은 아이 발화의 관심사 유사도를 판단하는 데 활용돼요.</p>
          </div>
          <button aria-label="관심사 선택 닫기" onClick={onCancel} type="button">
            <img alt="" src={closeIcon} />
          </button>
        </header>

        <div className="interest-picker-search">
          <img alt="" src={searchIcon} />
          <input
            aria-label="관심사 검색"
            onChange={(event) => setQuery(event.target.value)}
            placeholder="예: 공룡, 우주, 축구"
            value={query}
          />
          <button type="button">검색</button>
        </div>

        <p className="interest-picker-limit">10개 대분류에서 골라주세요 · 최대 {MAX_INTERESTS}개</p>

        <div className="interest-picker-body">
          <nav aria-label="관심사 대분류" className="interest-picker-categories">
            {INTEREST_CATEGORIES.map((item) => (
              <button
                aria-current={activeCategory === item.name ? "true" : undefined}
                className={activeCategory === item.name ? "is-active" : ""}
                key={item.name}
                onClick={() => {
                  setActiveCategory(item.name);
                  setQuery("");
                }}
                type="button"
              >
                {activeCategory === item.name && <span aria-hidden="true">✓</span>}
                {item.name}
              </button>
            ))}
          </nav>

          <div className="interest-picker-options">
            <div className="interest-picker-options-heading">
              <div>
                <h3>{query ? "검색 결과" : category.name}</h3>
                <p>평소 좋아하거나 자주 이야기하는 것을 골라주세요.</p>
              </div>
              <span>{draft.filter((item) => matchingItems.includes(item)).length}개 선택</span>
            </div>
            <div className="interest-picker-option-list">
              {matchingItems.map((interest) => (
                <button
                  aria-pressed={draft.includes(interest)}
                  className={draft.includes(interest) ? "is-selected" : ""}
                  disabled={!draft.includes(interest) && draft.length >= MAX_INTERESTS}
                  key={interest}
                  onClick={() => toggleInterest(interest)}
                  type="button"
                >
                  {draft.includes(interest) && <span aria-hidden="true">✓</span>}
                  {interest}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="interest-picker-selection">
          <strong>선택한 관심사 {draft.length}/{MAX_INTERESTS}</strong>
          <div>
            {draft.map((interest) => (
              <button aria-label={`${interest} 삭제`} key={interest} onClick={() => toggleInterest(interest)} type="button">
                {interest} <span aria-hidden="true">×</span>
              </button>
            ))}
          </div>
        </div>

        <footer>
          <button className="is-reset" disabled={draft.length === 0} onClick={() => setDraft([])} type="button">초기화</button>
          <button className="is-confirm" onClick={() => onConfirm(draft)} type="button">선택 완료</button>
        </footer>
      </section>
    </div>
  );
}
