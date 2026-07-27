import type { MockChild } from "../../data/mockChildren";
import { ROUTES } from "../../constants/routes";
import { Button } from "./Button";

type ChildCardProps = {
  child: MockChild;
  onDelete: (child: MockChild) => void;
  onStartCall: (child: MockChild) => void;
};

export function ChildCard({ child, onDelete, onStartCall }: ChildCardProps) {
  return (
    <article className={`child-card accent-${child.accent}`}>
      <div className="child-card-top">
        <div className="avatar avatar-large" aria-label={`${child.name} 프로필 이미지`} role="img">
          {child.profileImage ? <img src={child.profileImage} alt="" /> : child.name.slice(0, 1)}
        </div>
        <span className="child-status">통화 준비됨</span>
      </div>
      <h2>{child.name}</h2>
      <p className="child-nickname">{child.nickname}</p>
      <dl className="child-meta">
        <div><dt>생년월일</dt><dd>{child.birthDate}</dd></div>
        <div><dt>메모</dt><dd>{child.relationship}</dd></div>
      </dl>
      <div className="card-actions">
        <Button size="small" onClick={() => onStartCall(child)}>통화 시작</Button>
        <Button size="small" variant="soft" to={ROUTES.childEdit(child.id)}>수정</Button>
        <Button size="small" variant="ghost" onClick={() => onDelete(child)} aria-label={`${child.name} 삭제 확인`}>삭제</Button>
      </div>
    </article>
  );
}
