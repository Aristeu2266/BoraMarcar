"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { markNoticesSeenAction } from "@/app/actions/notices";
import type { Notice } from "@/domain/notifications";
import { useLive } from "@/hooks/use-live";
import { getModalHold, getServerModalHold, subscribeModalHold } from "@/lib/modal-hold";

// Avisos novos chegam pelo tempo real (docs/adr/020); a consulta periódica fica só de garantia.
const POLL_MS = 60_000;

/** Pop-up de avisos (RF17): abre ao entrar se houver pendências e quando chega aviso novo. */
export function NoticesPopup({ initial }: { initial: Notice[] }) {
  const [notices, setNotices] = useState(initial);
  const [open, setOpen] = useState(initial.length > 0);
  const [pending, startTransition] = useTransition();
  const dialogRef = useRef<HTMLDialogElement>(null);
  // Ids já dispensados: uma consulta que volte antes do servidor gravar o "ciente" não reabre o pop-up.
  const dismissed = useRef(new Set<number>());
  // Com o modal do convite aberto, os avisos esperam a vez.
  const held = useSyncExternalStore(subscribeModalHold, getModalHold, getServerModalHold);

  const check = useCallback(async () => {
    try {
      const res = await fetch("/boramarcar/api/avisos", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { notices: Notice[] };
      const fresh = data.notices.filter((n) => !dismissed.current.has(n.id));
      setNotices((current) => {
        const known = new Set(current.map((n) => n.id));
        if (fresh.some((n) => !known.has(n.id))) setOpen(true);
        return fresh;
      });
    } catch {
      // sem rede: tenta de novo na próxima rodada
    }
  }, []);

  useLive((e) => {
    if (e.t === "notice" || e.t === "resync") check();
  });

  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) check();
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [check]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const show = open && !held && notices.length > 0;
    if (show && !dialog.open) dialog.showModal();
    if (!show && dialog.open) dialog.close();
  }, [open, held, notices.length]);

  function dismiss() {
    const ids = notices.map((n) => n.id);
    ids.forEach((id) => dismissed.current.add(id));
    setOpen(false);
    setNotices([]);
    startTransition(() => markNoticesSeenAction(ids));
  }

  return (
    <dialog
      ref={dialogRef}
      onCancel={(e) => {
        e.preventDefault();
        dismiss();
      }}
      className="m-auto w-[min(92vw,26rem)] rounded-2xl border border-border bg-surface p-0 text-text shadow-xl backdrop:bg-black/50"
    >
      <div className="p-5">
        <h2 className="flex items-center gap-2 text-lg font-bold">
          <span aria-hidden>🔔</span> Novidades
        </h2>
        <ul className="mt-3 max-h-[50vh] space-y-2 overflow-y-auto">
          {notices.map((n) => (
            <li key={n.id} className="rounded-xl bg-surface-2 p-3 text-sm">
              {n.eventId ? (
                <Link href={`/roles/${n.eventId}`} onClick={dismiss} className="hover:underline">
                  {n.text}
                </Link>
              ) : (
                n.text
              )}
            </li>
          ))}
        </ul>
        <button onClick={dismiss} disabled={pending} className="btn-primary mt-4 w-full">
          Ok, entendi
        </button>
      </div>
    </dialog>
  );
}
