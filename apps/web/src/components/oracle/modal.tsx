"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * A real <dialog>, so the browser keeps focus inside, closes it on Escape and
 * gives focus back afterwards. `side` slides in from the right as a panel.
 */
export function Modal({ open, onClose, label, side = false, children }: { open: boolean; onClose: () => void; label: string; side?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    else if (!open && el.open) el.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-label={label}
      className={side ? "modal modal-side" : "modal modal-center"}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="flex h-full flex-col">{children}</div>
    </dialog>
  );
}

/** Asks before something that can't simply be undone. */
export function Confirm({
  open,
  title,
  children,
  action,
  keep = "Keep it",
  busy = false,
  error,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  children: ReactNode;
  action: string;
  keep?: string;
  busy?: boolean;
  error?: string | null;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Modal open={open} onClose={onClose} label={title}>
      <h2 className="text-2xl font-light leading-tight tracking-[-0.02em]">{title}</h2>
      <div className="mt-3 text-base leading-relaxed text-secondary">{children}</div>
      <p role="alert" className={error ? "mt-4 text-base" : ""}>
        {error}
      </p>
      <div className="mt-8 flex flex-wrap gap-3">
        <button type="button" onClick={onConfirm} disabled={busy} className="btn btn-primary">
          {action}
        </button>
        <button type="button" onClick={onClose} className="btn btn-secondary">
          {keep}
        </button>
      </div>
    </Modal>
  );
}
