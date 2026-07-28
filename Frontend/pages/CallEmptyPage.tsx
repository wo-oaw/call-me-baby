import { useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "../components/common/Button";
import { FIGMA_ASSETS } from "../constants/figmaAssets";
import { ROUTES } from "../constants/routes";
import { getStoredChildren } from "../data/childrenStorage";
import type { MockChild } from "../data/mockChildren";
import noChildEmptyImage from "../src/assets/call/no-child-empty.png";
import "../styles/call-empty.css";

export function CallEmptyPage() {
  const [children] = useState<MockChild[]>(() => getStoredChildren());

  if (children.length > 0) {
    return (
      <div className="call-children-page">
        <header className="call-children-heading">
          <h1>오늘은 누구와 이야기할까요?</h1>
        </header>

        <div className="call-children-list">
          {children.map((child, index) => {
            const image =
              child.profileImage ||
              FIGMA_ASSETS.characters[index % FIGMA_ASSETS.characters.length];

            return (
              <Link
                className="call-child-card"
                key={child.id}
                to={ROUTES.call}
                state={{ childId: child.id }}
                aria-label={`${child.name}와 영상통화 시작`}
              >
                <img src={image} alt="" />
                <h2>{child.name}</h2>
              </Link>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="call-empty-page">
      <section className="call-empty-card" aria-labelledby="call-empty-title">
        <img
          className="call-empty-image"
          src={noChildEmptyImage}
          alt="아이와 영상통화를 준비하는 캐릭터"
        />
        <h1 id="call-empty-title">아직 등록된 아이가 없어요</h1>
        <p>아이를 등록하면 성장 기록과 추억을 한곳에서 관리할 수 있어요.</p>
        <Button className="call-empty-register-button" to={ROUTES.childNew}>
          + 아이 등록하기
        </Button>
      </section>
    </div>
  );
}
