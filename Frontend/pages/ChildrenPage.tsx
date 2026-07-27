import { useState } from "react";
import { Button } from "../components/common/Button";
import { ChildCard } from "../components/common/ChildCard";
import { ChildRegisterModal } from "../components/common/ChildRegisterModal";
import { ConfirmModal } from "../components/common/ConfirmModal";
import { EmptyState } from "../components/common/EmptyState";
import { PageHeading } from "../components/common/PageHeading";
import type { MockChild } from "../data/mockChildren";
import { MAX_CHILDREN } from "../constants/ui";
import { ROUTES } from "../constants/routes";

export function ChildrenPage() {
  const [children, setChildren] = useState<MockChild[]>([]);
  const [pending, setPending] = useState<MockChild | null>(null);
  const [isRegisterModalOpen, setIsRegisterModalOpen] = useState(false);
  const canAddChild = children.length < MAX_CHILDREN;

  const openRegisterModal = () => {
    if (canAddChild) setIsRegisterModalOpen(true);
  };

  return (
    <div className="page-stack children-page">
      <PageHeading
        eyebrow="FAMILY MEMBERS"
        title="아이 관리"
        description="통화할 아이의 정보를 등록하고 관리해요."
        action={children.length > 0 && canAddChild ? <Button onClick={openRegisterModal}>+ 아이 등록</Button> : undefined}
      />
      <div className="info-banner">
        <span>ℹ</span>
        <span>최대 {MAX_CHILDREN}명까지 등록할 수 있어요.</span>
        <strong>{children.length} / {MAX_CHILDREN}</strong>
      </div>
      {children.length > 0 ? (
        <div className="child-grid">
          {children.map((child) => (
            <ChildCard
              key={child.id}
              child={child}
              onStartCall={() => window.location.assign(ROUTES.callPrepare)}
              onDelete={setPending}
            />
          ))}
        </div>
      ) : (
        <EmptyState
          title="등록된 아이가 없어요"
          description="아이를 등록하면 함께 통화를 시작할 수 있어요."
          action={<Button onClick={openRegisterModal}>+ 아이 등록하기</Button>}
        />
      )}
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
        title={`${pending?.name} 정보를 삭제할까요?`}
        description="삭제한 아이 정보는 복구할 수 없어요."
        onCancel={() => setPending(null)}
        onConfirm={() => {
          if (pending) setChildren((items) => items.filter((item) => item.id !== pending.id));
          setPending(null);
        }}
      />
    </div>
  );
}
