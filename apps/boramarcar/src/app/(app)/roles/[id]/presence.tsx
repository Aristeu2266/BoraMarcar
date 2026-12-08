"use client";

import { useRef, useState, useTransition } from "react";
import { joinAction, leaveAction } from "@/app/actions/events";
import { FormError } from "@/components/form-status";

/** Botões de presença. Criador sozinho recebe a confirmação "num rolê sem gente, não tem rolê". */
export function PresenceButtons({
  eventId,
  attending,
  isCreator,
  attendeeCount,
}: {
  eventId: string;
  attending: boolean;
  isCreator: boolean;
  attendeeCount: number;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const soleCreator = isCreator && attendeeCount === 1;

  function join() {
    startTransition(async () => setError((await joinAction(eventId))?.error));
  }
  function leave(confirmDelete = false) {
    startTransition(async () => {
      const result = await leaveAction(eventId, confirmDelete);
      setError(result?.error);
    });
  }

  return (
    <div className="space-y-2">
      {attending ? (
        <button
          onClick={() => (soleCreator ? dialogRef.current?.showModal() : leave())}
          disabled={pending}
          className="btn-secondary w-full"
        >
          {pending ? "Saindo…" : "Desmarcar presença"}
        </button>
      ) : (
        <button onClick={join} disabled={pending} className="btn-primary w-full">
          {pending ? "Marcando…" : "🙋 Eu vou!"}
        </button>
      )}
      {attending && isCreator && attendeeCount > 1 && (
        <p className="text-center text-xs text-muted">Se você sair, a coroa passa para quem confirmou primeiro.</p>
      )}
      <FormError message={error} />

      <dialog
        ref={dialogRef}
        className="m-auto w-[min(92vw,24rem)] rounded-2xl border border-border bg-surface p-5 text-text shadow-xl backdrop:bg-black/50"
      >
        <p className="text-3xl">🫥</p>
        <h2 className="mt-2 text-lg font-bold">Num rolê sem gente, não tem rolê.</h2>
        <p className="mt-1 text-sm text-muted">Você é a única pessoa confirmada. Se sair, o rolê será apagado.</p>
        <div className="mt-4 flex gap-2">
          <button onClick={() => dialogRef.current?.close()} className="btn-secondary flex-1">Ficar</button>
          <button
            onClick={() => {
              dialogRef.current?.close();
              leave(true);
            }}
            className="btn-danger flex-1"
          >
            Apagar rolê
          </button>
        </div>
      </dialog>
    </div>
  );
}
