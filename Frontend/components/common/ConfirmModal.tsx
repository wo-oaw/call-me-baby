import { createPortal } from "react-dom";
import type { ReactNode } from "react";
import { Button } from "./Button";

type ConfirmModalProps = {
  open: boolean;
  title: string;
  description: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string | null;
  onConfirm: () => void;
  onCancel: () => void;
};

export function ConfirmModal({
  open,
  title,
  description,
  confirmLabel = "확인",
  cancelLabel = "취소",
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  if (!open) return null;

  const singleAction = cancelLabel === null;

  const modal = (
    <div className="modal-backdrop" role="presentation" onMouseDown={onCancel}>
      <section
        className={`modal confirm-modal${singleAction ? " is-single-action" : ""}`}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-modal-title"
        aria-describedby="confirm-modal-description"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="confirm-modal-copy">
          <h2 id="confirm-modal-title">{title}</h2>
          <p id="confirm-modal-description">{description}</p>
        </div>
        <div className="modal-actions">
          {cancelLabel !== null && (
            <Button className="confirm-modal-cancel" variant="secondary" onClick={onCancel}>{cancelLabel}</Button>
          )}
          <Button className="confirm-modal-confirm" variant="danger" onClick={onConfirm}>{confirmLabel}</Button>
        </div>
      </section>
    </div>
  );

  return typeof document === "undefined"
    ? modal
    : createPortal(modal, document.body);
}
