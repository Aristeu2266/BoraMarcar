"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { dismissInviteAction, joinByInviteAction } from "@/app/actions/invites";
import { FormError } from "@/components/form-status";
import { GroupIcon } from "@/components/group-icon";
import { Modal } from "@/components/modal";
import { setModalHold } from "@/lib/modal-hold";

export type InvitePreviewView =
  | { code: string; state: "ok" | "member"; group: { id: string; name: string; description: string; memberCount: number } }
  | { code: string; state: "error"; message: string };

/** Modal "Entrar no grupo?" que o link de convite abre sobre o início (docs/adr/029). */
export function InviteJoinModal({ invite }: { invite: InvitePreviewView }) {
  const router = useRouter();
  const [open, setOpen] = useState(true);
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const [joining, setJoining] = useState(false);

  // Segura o pop-up de avisos enquanto este modal está aberto.
  useEffect(() => {
    setModalHold(open);
    return () => setModalHold(false);
  }, [open]);

  function close() {
    setOpen(false);
    // Entrando, o redirect da action já leva ao grupo; não esquece o convite no meio do caminho.
    if (joining) return;
    startTransition(async () => {
      await dismissInviteAction();
      router.replace("/", { scroll: false });
    });
  }

  function join() {
    setJoining(true);
    startTransition(async () => {
      const result = await joinByInviteAction(invite.code);
      if (result?.error) {
        setJoining(false);
        setError(result.error);
      }
    });
  }

  const title = invite.state === "ok" ? "Entrar no grupo?" : invite.state === "member" ? "Você já está no grupo" : "Convite inválido";
  return (
    <Modal open={open} onClose={close} title={title}>
      {invite.state === "error" ? (
        <div className="space-y-4 text-center">
          <p className="text-3xl">😕</p>
          <p className="text-sm text-muted">{invite.message}</p>
          <button type="button" className="btn-secondary w-full" onClick={close}>Fechar</button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-col items-center gap-2 text-center">
            <GroupIcon id={invite.group.id} name={invite.group.name} size="lg" />
            <p className="text-xl font-black tracking-tight">{invite.group.name}</p>
            {invite.group.description && <p className="whitespace-pre-line text-sm text-muted">{invite.group.description}</p>}
            <p className="text-xs text-muted">
              {invite.group.memberCount} {invite.group.memberCount === 1 ? "membro" : "membros"}
            </p>
          </div>
          <FormError message={error} />
          {invite.state === "ok" ? (
            <div className="grid grid-cols-2 gap-2">
              <button type="button" className="btn-ghost" onClick={close} disabled={pending}>Agora não</button>
              <button type="button" className="btn-primary" onClick={join} disabled={pending}>
                {joining ? "Entrando…" : "Entrar no grupo"}
              </button>
            </div>
          ) : (
            <Link href={`/grupos/${invite.group.id}`} className="btn-primary w-full" onClick={() => void dismissInviteAction()}>
              Abrir o grupo
            </Link>
          )}
        </div>
      )}
    </Modal>
  );
}
