import { useEffect, useMemo, useState } from "react";
import type { InterestOption } from "../../api/children";
import closeIcon from "../../assets/video-call/post-call/close.svg";
import searchIcon from "../../assets/video-call/post-call/search.svg";

type InterestPickerModalProps = {
  open: boolean;
  interests: InterestOption[];
  initialSelected: number[];
  onClose: () => void;
  onComplete: (interestIds: number[]) => void;
};

const MAX_INTERESTS = 5;

export function InterestPickerModal({
  open,
  interests,
  initialSelected,
  onClose,
  onComplete,
}: InterestPickerModalProps) {
  const categories = useMemo(
    () => Array.from(new Set(interests.map((interest) => interest.category))),
    [interests],
  );
  const [activeCategory, setActiveCategory] = useState("");
  const [selected, setSelected] = useState(initialSelected);
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!open) return;
    setSelected(initialSelected);
    setQuery("");
    setActiveCategory((current) =>
      categories.includes(current) ? current : (categories[0] ?? ""),
    );
  }, [categories, initialSelected, open]);

  const categoryOptions = useMemo(
    () =>
      interests.filter((interest) => interest.category === activeCategory),
    [activeCategory, interests],
  );
  const filteredOptions = useMemo(
    () => {
      const normalizedQuery = query.trim().toLowerCase();
      if (!normalizedQuery) return categoryOptions;
      return interests.filter((interest) =>
        interest.name.toLowerCase().includes(normalizedQuery),
      );
    },
    [categoryOptions, interests, query],
  );

  if (!open) return null;

  const toggleInterest = (interestId: number) => {
    setSelected((current) => {
      if (current.includes(interestId)) {
        return current.filter((item) => item !== interestId);
      }
      if (current.length >= MAX_INTERESTS) return current;
      return [...current, interestId];
    });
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
        className="interest-picker"
        role="dialog"
        aria-modal="true"
        aria-labelledby="interest-picker-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header>
          <div>
            <h2 id="interest-picker-title">아이의 관심사를 선택해 주세요</h2>
            <p>선택한 항목은 아이 발화의 관심사 유사도를 판단하는 데 활용돼요.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="관심사 선택 창 닫기">
            <img alt="" src={closeIcon} />
          </button>
        </header>

        <div className="interest-picker-search">
          <img alt="" src={searchIcon} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="예: 공룡, 우주, 축구"
            aria-label="관심사 검색"
          />
          <button type="button">검색</button>
        </div>

        <p className="interest-picker-limit">{categories.length}개 대분류에서 골라주세요 · 최대 {MAX_INTERESTS}개</p>

        <div className="interest-picker-body">
          <nav className="interest-picker-categories" aria-label="관심사 대분류">
            {categories.map((category) => (
              <button
                key={category}
                className={category === activeCategory ? "is-active" : ""}
                type="button"
                aria-current={category === activeCategory ? "true" : undefined}
                onClick={() => {
                  setActiveCategory(category);
                  setQuery("");
                }}
              >
                {category === activeCategory && <span aria-hidden="true">✓</span>}
                {category}
              </button>
            ))}
          </nav>

          <div className="interest-picker-options">
            <div className="interest-picker-options-heading">
              <div>
                <h3>{query ? "검색 결과" : activeCategory}</h3>
                <p>평소 좋아하거나 자주 이야기하는 것을 골라주세요.</p>
              </div>
              <span>{selected.filter((id) => categoryOptions.some((item) => item.id === id)).length}개 선택</span>
            </div>
            <div className="interest-picker-option-list">
              {filteredOptions.map((interest) => (
                <button
                  key={interest.id}
                  className={selected.includes(interest.id) ? "is-selected" : ""}
                  type="button"
                  aria-pressed={selected.includes(interest.id)}
                  disabled={!selected.includes(interest.id) && selected.length >= MAX_INTERESTS}
                  onClick={() => toggleInterest(interest.id)}
                >
                  {selected.includes(interest.id) && <span aria-hidden="true">✓</span>}
                  {interest.name}
                </button>
              ))}
              {!filteredOptions.length && (
                <p>
                  {interests.length ? "검색 결과가 없어요." : "등록 가능한 관심사가 없어요."}
                </p>
              )}
            </div>
          </div>
        </div>

        <div className="interest-picker-selection">
          <strong>선택한 관심사 {selected.length}/{MAX_INTERESTS}</strong>
          <div>
            {selected.map((interestId) => {
              const interest = interests.find((item) => item.id === interestId);
              return interest ? (
                <button
                  aria-label={`${interest.name} 삭제`}
                  key={interestId}
                  type="button"
                  onClick={() => toggleInterest(interestId)}
                >
                  {interest.name} <span aria-hidden="true">×</span>
                </button>
              ) : null;
            })}
          </div>
        </div>

        <footer>
          <button className="is-reset" disabled={selected.length === 0} type="button" onClick={() => setSelected([])}>
            초기화
          </button>
          <button className="is-confirm" type="button" onClick={() => onComplete(selected)}>
            선택 완료
          </button>
        </footer>
      </section>
    </div>
  );
}
