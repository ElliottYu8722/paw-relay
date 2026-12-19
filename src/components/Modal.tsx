"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

const LOCK_COUNT = "modalLockCount";
const LOCK_PREV = "modalPrevOverflow";

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  eyebrow?: React.ReactNode;
  headerIcon?: React.ReactNode;
  maxWidthClass?: string;
  borderClass?: string;
  footer?: React.ReactNode;
  asForm?: boolean;
  onSubmit?: (e: React.FormEvent) => void;
  resetScrollKey?: string | number;
  children: React.ReactNode;
}

export function Modal({
  open,
  onClose,
  title,
  eyebrow,
  headerIcon,
  maxWidthClass = "max-w-md",
  borderClass = "border-slate-200",
  footer,
  asForm = false,
  onSubmit,
  resetScrollKey,
  children,
}: ModalProps) {
  const [mounted, setMounted] = useState(false);
  const bodyRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (open && bodyRef.current) {
      bodyRef.current.scrollTop = 0;
    }
  }, [open, resetScrollKey]);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const root = document.documentElement;
    const count = Number(root.dataset[LOCK_COUNT] || "0");
    if (count === 0) {
      root.dataset[LOCK_PREV] = document.body.style.overflow;
      document.body.style.overflow = "hidden";
    }
    root.dataset[LOCK_COUNT] = String(count + 1);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
    };
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      const next = Math.max(0, Number(root.dataset[LOCK_COUNT] || "1") - 1);
      if (next === 0) {
        document.body.style.overflow = root.dataset[LOCK_PREV] ?? "";
        delete root.dataset[LOCK_COUNT];
        delete root.dataset[LOCK_PREV];
      } else {
        root.dataset[LOCK_COUNT] = String(next);
      }
    };
  }, [open]);

  if (!open || !mounted) return null;

  const innerContent = (
    <>
      {(title || eyebrow) && (
        <div className="shrink-0 flex items-start justify-between gap-3 px-5 pt-4 pb-3 border-b border-slate-100 bg-white">
          <div className="flex items-start gap-2.5 min-w-0">
            {headerIcon && <div className="shrink-0 mt-0.5">{headerIcon}</div>}
            <div className="min-w-0">
              {eyebrow && (
                <p className="text-[10px] font-semibold uppercase tracking-wider text-brand-700">
                  {eyebrow}
                </p>
              )}
              {title && (
                <h3 className="text-base font-semibold text-slate-950 leading-snug">{title}</h3>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉視窗"
            className="shrink-0 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <div
        ref={bodyRef}
        className="modal-scroll-body min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4"
      >
        {children}
      </div>

      {footer && (
        <div className="shrink-0 px-5 py-3.5 border-t border-slate-100 bg-white pb-[max(0.875rem,env(safe-area-inset-bottom))]">
          {footer}
        </div>
      )}
    </>
  );

  const shellClass = `modal-shell ${maxWidthClass} w-full min-h-0 flex flex-col rounded-2xl bg-white shadow-2xl border ${borderClass} overflow-hidden`;

  return createPortal(
    <div
      className="fixed inset-0 z-[100] overflow-y-auto overscroll-contain bg-slate-950/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-2.5 sm:p-4 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {asForm ? (
        <form onSubmit={onSubmit} className={shellClass}>
          {innerContent}
        </form>
      ) : (
        <div role="dialog" aria-modal="true" className={shellClass}>
          {innerContent}
        </div>
      )}
    </div>,
    document.body
  );
}

export function PhotoLightbox({
  url,
  onClose,
}: {
  url: string | null;
  onClose: () => void;
}) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!url) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [url, onClose]);

  if (!url || !mounted) return null;

  return createPortal(
    <div
      onClick={onClose}
      className="fixed inset-0 z-[110] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4 cursor-zoom-out"
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="關閉圖片"
        className="fixed top-4 right-4 rounded-full bg-white/15 p-2 text-white hover:bg-white/25 transition"
      >
        <X className="h-5 w-5" />
      </button>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={url}
        alt="放大檢視"
        onClick={(e) => e.stopPropagation()}
        className="max-h-[85dvh] max-w-full rounded-2xl shadow-2xl border border-white/10 cursor-default"
      />
    </div>,
    document.body
  );
}
