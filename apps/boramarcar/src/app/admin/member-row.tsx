"use client";

import { useState, useTransition } from "react";
import { deleteMemberAction, memberStatusAction, resetPasswordAction } from "@/app/actions/admin";
import { Avatar } from "@/components/avatar";
import { FormError } from "@/components/form-status";

type Status = "pending" | "approved" | "rejected" | "disabled" | "deleted";

export function MemberRow({
  member,
}: {
  member: { id: string; username: string; displayName: string; avatarColor: string; status: Status; createdAt: string };
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();
  const [temp, setTemp] = useState<string>();
  const [confirmDelete, setConfirmDelete] = useState(false);

  const status = (action: "approve" | "reject" | "disable" | "enable") =>
    startTransition(async () => setError((await memberStatusAction(member.id, action))?.error));
  const remove = () => startTransition(async () => setError((await deleteMemberAction(member.id))?.error));
  const reset = () =>
    startTransition(async () => {
      const result = await resetPasswordAction(member.id);
      setError(result?.error);
      setTemp(result?.ok ? result.message : undefined);
    });

  return (
    <li className="space-y-2 py-3">
      <div className="flex items-center gap-3">
        <Avatar name={member.displayName} color={member.avatarColor} size="md" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{member.displayName}</p>
          <p className="truncate text-xs text-muted">@{member.username} · desde {member.createdAt}</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {member.status === "pending" && (
          <>
            <button disabled={pending} onClick={() => status("approve")} className="btn-primary btn-sm">Aprovar</button>
            <button disabled={pending} onClick={() => status("reject")} className="btn-danger btn-sm">Rejeitar</button>
          </>
        )}
        {member.status === "rejected" && (
          <button disabled={pending} onClick={() => status("approve")} className="btn-secondary btn-sm">Aprovar mesmo assim</button>
        )}
        {member.status === "approved" && (
          <>
            <button disabled={pending} onClick={reset} className="btn-secondary btn-sm">Gerar senha temporária</button>
            <button disabled={pending} onClick={() => status("disable")} className="btn-danger btn-sm">Desativar</button>
          </>
        )}
        {member.status === "disabled" && (
          <button disabled={pending} onClick={() => status("enable")} className="btn-secondary btn-sm">Reativar</button>
        )}
        {(member.status === "disabled" || member.status === "rejected") && !confirmDelete && (
          <button disabled={pending} onClick={() => setConfirmDelete(true)} className="btn-danger btn-sm">Apagar</button>
        )}
      </div>
      {confirmDelete && (
        <div className="space-y-2 rounded-xl border border-danger/40 px-3 py-2 text-sm">
          <p>
            Apagar a conta de @{member.username}? Não tem volta: o nome e o usuário somem, e mensagens e votos
            antigos passam a aparecer como &ldquo;Ex-membro&rdquo;.
          </p>
          <div className="flex flex-wrap gap-2">
            <button disabled={pending} onClick={remove} className="btn-danger btn-sm">
              {pending ? "Apagando…" : "Apagar de vez"}
            </button>
            <button disabled={pending} onClick={() => setConfirmDelete(false)} className="btn-ghost btn-sm">Cancelar</button>
          </div>
        </div>
      )}
      {temp && (
        <p className="rounded-xl bg-ok-soft px-3 py-2 text-sm text-ok">
          Senha temporária de @{member.username}: <code className="select-all font-mono text-base font-bold">{temp}</code>
          <br />
          <span className="text-xs">Mande para a pessoa e peça para trocar no perfil. Ela não aparece de novo.</span>
        </p>
      )}
      <FormError message={error} />
    </li>
  );
}
