"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** Modal com <dialog> nativo (foco preso, Esc fecha, fundo escurecido), no estilo do modal do dia. */
export function Modal({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) ref.current.close();
      }}
      aria-label={title}
      className="m-auto w-[min(92vw,28rem)] rounded-3xl border border-border bg-surface p-0 text-text shadow-2xl backdrop:bg-black/60 backdrop:backdrop-blur-sm"
    >
      <div className="flex max-h-[85dvh] flex-col">
        <header className="flex items-start justify-between gap-2 border-b border-border px-5 pb-3 pt-5">
          <h2 className="text-xl font-black tracking-tight">{title}</h2>
          <button type="button" onClick={() => ref.current?.close()} className="btn-ghost btn-sm -mr-2 -mt-1 text-base" aria-label="Fechar">
            ✕
          </button>
        </header>
        <div className="overflow-y-auto px-5 py-4">{open && children}</div>
      </div>
    </dialog>
  );
}
