import { useRef } from "react";
import { createPortal } from "react-dom";
import type { ReactNode } from "react";
import { Button } from "./Button";

type ConfirmModalProps = {
  open: boolean;
  title: string;
  description: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string | null;
  /** 확인 동작이 진행 중일 때 true: 버튼을 비활성화해 연타(엔터 홀드 포함)로 인한 중복 요청을 막는다 */
  pending?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

export function ConfirmModal({
  open,
  title,
  description,
  confirmLabel = "확인",
  cancelLabel = "취소",
  pending = false,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  const backdropPointerDownRef = useRef(false);

  if (!open) return null;

  const singleAction = cancelLabel === null;

  const modal = (
    <div
      className="modal-backdrop"
      role="presentation"
      onPointerDown={(event) => {
        backdropPointerDownRef.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        // backdrop에서 시작해 backdrop에서 끝난 클릭만 닫기로 인정:
        // 터치 기기에서 손가락이 다이얼로그를 살짝 벗어나거나, 다이얼로그 안에서
        // 드래그가 밖에서 끝날 때 모달이 닫혀버리는 것 방지
        const endedOnBackdrop = event.target === event.currentTarget;
        if (backdropPointerDownRef.current && endedOnBackdrop && !pending) {
          onCancel();
        }
        backdropPointerDownRef.current = false;
      }}
    >
      <section
        className={`modal confirm-modal${singleAction ? " is-single-action" : ""}`}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-modal-title"
        aria-describedby="confirm-modal-description"
      >
        <div className="confirm-modal-copy">
          <h2 id="confirm-modal-title">{title}</h2>
          <p id="confirm-modal-description">{description}</p>
        </div>
        <div className="modal-actions">
          {cancelLabel !== null && (
            <Button className="confirm-modal-cancel" variant="secondary" disabled={pending} onClick={onCancel}>{cancelLabel}</Button>
          )}
          <Button className="confirm-modal-confirm" variant="danger" disabled={pending} onClick={onConfirm}>{confirmLabel}</Button>
        </div>
      </section>
    </div>
  );

  return typeof document === "undefined"
    ? modal
    : createPortal(modal, document.body);
}
