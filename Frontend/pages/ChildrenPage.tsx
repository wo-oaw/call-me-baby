import { useEffect, useState } from "react";
import { Button } from "../components/common/Button";
import { ChildCard } from "../components/common/ChildCard";
import { ChildRegisterModal } from "../components/common/ChildRegisterModal";
import { ConfirmModal } from "../components/common/ConfirmModal";
import { PageHeading } from "../components/common/PageHeading";
import { FIGMA_ASSETS } from "../constants/figmaAssets";
import { MAX_CHILDREN } from "../constants/ui";
import { ROUTES } from "../constants/routes";
import type { MockChild } from "../data/mockChildren";
import { getStoredChildren, saveStoredChildren } from "../data/childrenStorage";

export function ChildrenPage() {
  const [children, setChildren] = useState<MockChild[]>(() => getStoredChildren());
  const [pending, setPending] = useState<MockChild | null>(null);

  useEffect(() => {
    saveStoredChildren(children);
  }, [children]);
  const [isRegisterModalOpen, setIsRegisterModalOpen] = useState(false);
  const canAddChild = children.length < MAX_CHILDREN;

  const openRegisterModal = () => {
    if (canAddChild) setIsRegisterModalOpen(true);
  };

  const childContent = children.length > 0 ? (
    <div className="children-page-registered">
      <div className="child-grid">
        {children.map((child) => (
          <ChildCard
            key={child.id}
            child={child}
            onStartCall={() => window.location.assign(ROUTES.callChildren)}
            onDelete={setPending}
          />
        ))}
      </div>
      {canAddChild && (
        <button className="child-add-card" type="button" onClick={openRegisterModal}>
          <img src={FIGMA_ASSETS.childAddIcon} alt="" />
          <span>아이 등록하기</span>
        </button>
      )}
      <p className="children-limit-note">아이등록은 최대 {MAX_CHILDREN}명까지 가능합니다.</p>
    </div>
  ) : (
    <div className="children-page-empty">
      <section className="children-empty-card" aria-labelledby="children-empty-title">
        <img
          className="children-empty-illustration"
          src={FIGMA_ASSETS.childrenEmptyIllustration}
          alt="영상통화 화면에서 함께 그림을 그리고 있는 여우와 토끼"
        />
        <h1 id="children-empty-title">아직 등록된 아이가 없어요</h1>
        <p>아이를 등록하면 성장 기록과 추억을 한곳에서 관리할 수 있어요.</p>
        <Button className="children-empty-action" onClick={openRegisterModal}>
          + 아이 등록하기
        </Button>
      </section>
    </div>
  );

  return (
    <>
      {childContent}
      <ChildRegisterModal
        open={isRegisterModalOpen}
        onClose={() => setIsRegisterModalOpen(false)}
        onSubmit={(child) => {
          setChildren((items) => [...items, child]);
          setIsRegisterModalOpen(false);
        }}
      />
      <ConfirmModal
        open={Boolean(pending)}
        title={`${pending?.name ?? "아이"} 정보를 삭제할까요?`}
        description="삭제한 아이 정보는 복구할 수 없어요."
        onCancel={() => setPending(null)}
        onConfirm={() => {
          if (pending) setChildren((items) => items.filter((item) => item.id !== pending.id));
          setPending(null);
        }}
      />
    </>
  );
}
