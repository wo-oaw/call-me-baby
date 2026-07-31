import { useCallback, useEffect, useState } from "react";
import {
  createChild,
  getChildren,
  getInterestOptions,
  type Child,
  type ChildMutationInput,
  type InterestOption,
} from "../api/children";
import { Button } from "../components/common/Button";
import { ChildCard } from "../components/common/ChildCard";
import { ChildRegisterModal } from "../components/common/ChildRegisterModal";
import { ErrorState } from "../components/common/ErrorState";
import { Loading } from "../components/common/Loading";
import { FIGMA_ASSETS } from "../constants/figmaAssets";
import { MAX_CHILDREN } from "../constants/ui";

export function ChildrenPage() {
  const [children, setChildren] = useState<Child[]>([]);
  const [interestOptions, setInterestOptions] = useState<InterestOption[]>([]);
  const [isRegisterModalOpen, setIsRegisterModalOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [registerError, setRegisterError] = useState<string | null>(null);
  const canAddChild = children.length < MAX_CHILDREN;

  const loadChildren = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);

    try {
      const [nextChildren, nextInterests] = await Promise.all([
        getChildren(),
        getInterestOptions(),
      ]);
      setChildren(nextChildren);
      setInterestOptions(nextInterests);
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "아이 정보를 불러오지 못했습니다.",
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadChildren();
  }, [loadChildren]);

  const openRegisterModal = () => {
    if (canAddChild) {
      setRegisterError(null);
      setIsRegisterModalOpen(true);
    }
  };

  const handleRegister = async (input: ChildMutationInput) => {
    setIsSubmitting(true);
    setRegisterError(null);

    try {
      const child = await createChild(input);
      setChildren((items) => [...items, child]);
      setIsRegisterModalOpen(false);
    } catch (error) {
      setRegisterError(
        error instanceof Error ? error.message : "아이를 등록하지 못했습니다.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading) {
    return <Loading label="아이 정보를 불러오는 중이에요." />;
  }

  if (errorMessage && children.length === 0) {
    return (
      <ErrorState
        title="아이 정보를 불러오지 못했어요."
        description={errorMessage}
        onRetry={() => void loadChildren()}
      />
    );
  }

  const childContent = children.length > 0 ? (
    <div
      className="children-page-registered"
      data-child-count={children.length}
    >
      {errorMessage && (
        <div className="child-inline-error" role="alert">
          {errorMessage}
        </div>
      )}
      <div className="child-grid">
        {children.map((child) => (
          <ChildCard key={child.id} child={child} />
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
        interests={interestOptions}
        submitting={isSubmitting}
        errorMessage={registerError}
        onClose={() => {
          if (!isSubmitting) setIsRegisterModalOpen(false);
        }}
        onSubmit={(input) => void handleRegister(input)}
      />
    </>
  );
}
