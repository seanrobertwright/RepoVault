"use client";

import React, { useEffect } from "react";
import { createPortal } from "react-dom";
import { Loader2 } from "lucide-react";

export interface ConfirmDialogProps {
  open: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel: string;
  confirmLoading?: boolean;
  confirmLoadingLabel?: string;
  variant?: "cyan" | "red";
}

const VARIANT_STYLES = {
  cyan: "bg-primary//10 text-primary border-primary/30 hover:bg-primary//20 hover:shadow-[var(--glow-muted)]",
  red: "bg-red-500/10 text-red-400 border-red-500/30 hover:bg-red-500/20 hover:shadow-[0_0_12px_rgba(239,68,68,0.3)]",
};

export function ConfirmDialog({
  open,
  onConfirm,
  onCancel,
  title,
  description,
  confirmLabel,
  cancelLabel,
  confirmLoading = false,
  confirmLoadingLabel,
  variant = "cyan",
}: ConfirmDialogProps) {
  // Close on Escape key
  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onCancel();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open, onCancel]);

  // Prevent scroll when open
  useEffect(() => {
    if (!open) return;

    document.body.classList.add("overflow-hidden");
    return () => {
      document.body.classList.remove("overflow-hidden");
    };
  }, [open]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <>
      {/* Overlay */}
      <div
        className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm"
        onClick={onCancel}
      />
      {/* Dialog */}
      <div className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-50 bg-card border border-primary/30 rounded-xl p-6 max-w-[420px] w-[calc(100%-2rem)]">
        <h2 className="text-xl font-bold text-foreground">{title}</h2>
        <p className="text-sm text-muted-foreground mt-3">{description}</p>
        <div className="flex justify-end gap-2 mt-6">
          <button
            onClick={onCancel}
            className="px-4 py-2 text-sm text-muted-foreground hover:text-foreground rounded-lg transition-colors"
          >
            {cancelLabel}
          </button>
          <button
            onClick={onConfirm}
            disabled={confirmLoading}
            className={`px-4 py-2 text-sm rounded-lg border transition-all ${
              VARIANT_STYLES[variant]
            } ${
              confirmLoading ? "pointer-events-none opacity-70" : ""
            }`}
          >
            {confirmLoading ? (
              <span className="flex items-center gap-2">
                <Loader2 size={16} className="animate-spin" />
                {confirmLoadingLabel || confirmLabel}
              </span>
            ) : (
              confirmLabel
            )}
          </button>
        </div>
      </div>
    </>,
    document.body
  );
}
