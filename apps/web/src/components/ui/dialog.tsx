"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children?: React.ReactNode;
  /** Confirm action label + handler; omit for informational dialogs. */
  confirmLabel?: string;
  onConfirm?: () => void;
  confirmVariant?: "primary" | "danger";
}

/**
 * Accessible modal on the native <dialog> element (Wave 0 primitive):
 * Esc/backdrop close, labelled title, focus managed by the platform.
 * Replaces window.confirm in destructive flows.
 */
export function Dialog({ open, onClose, title, description, children, confirmLabel, onConfirm, confirmVariant = "primary" }: DialogProps) {
  const ref = React.useRef<HTMLDialogElement>(null);

  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) {
      try {
        el.showModal();
      } catch {
        el.setAttribute("open", "");
      }
    } else if (!open && el.open) {
      try {
        el.close();
      } catch {
        el.removeAttribute("open");
      }
    }
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby="dialog-title"
      className="w-[min(30rem,calc(100vw-2rem))] rounded-2xl border border-border bg-card p-0 text-foreground shadow-pop backdrop:bg-navy/40"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <div className="p-6">
        <div className="flex items-start justify-between gap-4">
          <h2 id="dialog-title" className="text-lg font-semibold text-navy">{title}</h2>
          <Button type="button" variant="ghost" size="sm" onClick={onClose} aria-label="Close dialog" className="shrink-0">
            <Icon name="x" className="h-4 w-4" />
          </Button>
        </div>
        {description ? <p className="mt-2 text-sm leading-6 text-muted-foreground">{description}</p> : null}
        {children ? <div className="mt-4">{children}</div> : null}
        <div className="mt-6 flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
          {confirmLabel && onConfirm ? (
            <Button type="button" variant={confirmVariant} onClick={onConfirm}>{confirmLabel}</Button>
          ) : null}
        </div>
      </div>
    </dialog>
  );
}
