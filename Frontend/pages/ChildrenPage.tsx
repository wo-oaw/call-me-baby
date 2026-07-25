import { useState } from "react";
import { Button } from "../components/common/Button";
import { ChildCard } from "../components/common/ChildCard";
import { ConfirmModal } from "../components/common/ConfirmModal";
import { PageHeading } from "../components/common/PageHeading";
import { mockChildren, type MockChild } from "../data/mockChildren";
import { MAX_CHILDREN } from "../constants/ui";
import { ROUTES } from "../constants/routes";

export function ChildrenPage() {
  const [children, setChildren] = useState(mockChildren);
  const [pending, setPending] = useState<MockChild | null>(null);
  return <div className="page-stack"><PageHeading eyebrow="FAMILY MEMBERS" title="아이 관리" description="통화할 아이의 정보를 등록하고 관리해요." action={<Button to={ROUTES.childNew}>+ 아이 추가</Button>} /><div className="info-banner"><span>☀</span><span>최대 {MAX_CHILDREN}명까지 등록할 수 있어요.</span><strong>{children.length} / {MAX_CHILDREN}</strong></div><div className="child-grid">{children.map((child) => <ChildCard key={child.id} child={child} onStartCall={() => window.location.assign(ROUTES.callPrepare)} onDelete={setPending} />)}</div><ConfirmModal open={Boolean(pending)} title={`${pending?.name} 정보를 삭제할까요?`} description="삭제한 아이 정보는 되돌릴 수 없어요." onCancel={() => setPending(null)} onConfirm={() => { if (pending) setChildren((items) => items.filter((item) => item.id !== pending.id)); setPending(null); }} /></div>;
}
