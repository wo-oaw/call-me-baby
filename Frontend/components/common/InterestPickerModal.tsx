import { useMemo, useState } from "react";

type InterestPickerModalProps = {
  open: boolean;
  initialSelected: string[];
  onClose: () => void;
  onComplete: (interests: string[]) => void;
};

const MAX_INTERESTS = 5;

const CATEGORIES = [
  { name: "이야기 · 상상 · 캐릭터", options: ["동화", "공주", "마법", "캐릭터", "모험"] },
  { name: "생명 · 자연 · 과학", options: ["반려동물", "야생 · 바다동물", "공룡", "곤충 · 작은 생물", "식물 · 기르기", "우주 · 천문", "과학 · 실험"] },
  { name: "만들기 · 예술 · 창작", options: ["그림", "만들기", "음악", "춤", "사진"] },
  { name: "운동 · 스포츠", options: ["축구", "야구", "수영", "달리기", "자전거"] },
  { name: "탈것 · 기계 · 로봇", options: ["자동차", "비행기", "기차", "로봇", "우주선"] },
  { name: "음식 · 요리 · 생활", options: ["과자", "요리", "빵", "카페", "농장"] },
  { name: "사람 · 사회 · 직업", options: ["가족", "친구", "선생님", "의사", "소방관"] },
  { name: "게임 · 놀이 · 퍼즐", options: ["보드게임", "블록", "퍼즐", "역할놀이", "숨바꼭질"] },
  { name: "감정 · 관계 · 성장", options: ["친구 관계", "감정 표현", "도전", "칭찬", "성장"] },
  { name: "배움 · 언어 · 지식", options: ["책 읽기", "한글", "영어", "숫자", "역사"] },
];

export function InterestPickerModal({ open, initialSelected, onClose, onComplete }: InterestPickerModalProps) {
  const [activeCategory, setActiveCategory] = useState(CATEGORIES[1].name);
  const [selected, setSelected] = useState(initialSelected);
  const [query, setQuery] = useState("");

  const category = CATEGORIES.find((item) => item.name === activeCategory) ?? CATEGORIES[0];
  const filteredOptions = useMemo(
    () => category.options.filter((option) => option.toLowerCase().includes(query.trim().toLowerCase())),
    [category, query],
  );

  if (!open) return null;

  const toggleInterest = (interest: string) => {
    setSelected((current) => {
      if (current.includes(interest)) return current.filter((item) => item !== interest);
      if (current.length >= MAX_INTERESTS) return current;
      return [...current, interest];
    });
  };

  const removeInterest = (interest: string) => {
    setSelected((current) => current.filter((item) => item !== interest));
  };

  return (
    <div
      className="interest-picker-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="interest-picker-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="interest-picker-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="interest-picker-header">
          <div>
            <h2 id="interest-picker-title">아이의 관심사를 선택해 주세요</h2>
            <p>선택한 항목은 아이 발화의 관심사 유사도를 판단하는 데 활용돼요.</p>
          </div>
          <button className="child-register-close" type="button" onClick={onClose} aria-label="관심사 선택 창 닫기">
            ×
          </button>
        </div>

        <div className="interest-picker-search">
          <span className="interest-search-icon" aria-hidden="true">⌕</span>
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="예: 공룡, 우주, 축구"
            aria-label="관심사 검색"
          />
          <button type="button">검색</button>
        </div>

        <p className="interest-picker-guide">10개 대분류에서 골라주세요 · 최대 5개</p>

        <div className="interest-picker-content">
          <div className="interest-picker-categories" role="tablist" aria-label="관심사 대분류">
            {CATEGORIES.map((item) => (
              <button
                key={item.name}
                className={item.name === activeCategory ? "is-active" : ""}
                type="button"
                role="tab"
                aria-selected={item.name === activeCategory}
                onClick={() => setActiveCategory(item.name)}
              >
                {item.name}
              </button>
            ))}
          </div>

          <div className="interest-picker-detail">
            <div className="interest-picker-detail-header">
              <div>
                <h3>{activeCategory}</h3>
                <p>평소 좋아하거나 자주 이야기하는 것을 골라주세요.</p>
              </div>
              <span>{selected.filter((item) => category.options.includes(item)).length}개 선택</span>
            </div>
            <div className="interest-options">
              {filteredOptions.map((interest) => (
                <button
                  key={interest}
                  className={selected.includes(interest) ? "is-selected" : ""}
                  type="button"
                  aria-pressed={selected.includes(interest)}
                  onClick={() => toggleInterest(interest)}
                >
                  {selected.includes(interest) && <span aria-hidden="true">✓ </span>}
                  {interest}
                </button>
              ))}
              {!filteredOptions.length && <p className="interest-empty">검색 결과가 없어요.</p>}
            </div>
          </div>
        </div>

        <div className="interest-picker-selected">
          <h3>선택한 관심사 {selected.length}/{MAX_INTERESTS}</h3>
          <div className="interest-selected-list">
            {selected.map((interest) => (
              <button key={interest} type="button" onClick={() => removeInterest(interest)}>
                {interest} <span aria-hidden="true">×</span>
              </button>
            ))}
          </div>
        </div>

        <div className="interest-picker-actions">
          <button className="interest-picker-reset" type="button" onClick={() => setSelected([])}>
            초기화
          </button>
          <button className="interest-picker-complete" type="button" disabled={!selected.length} onClick={() => onComplete(selected)}>
            선택 완료
          </button>
        </div>
      </section>
    </div>
  );
}
