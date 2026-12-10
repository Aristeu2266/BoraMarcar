"use client";

import { useState, useTransition } from "react";
import { deleteMemberAction, memberStatusAction, resetPasswordAction } from "@/app/actions/admin";
import { Avatar } from "@/components/avatar";
import { FormError } from "@/components/form-status";

type Status = "approved" | "disabled" | "deleted";

export function MemberRow({
  member,
}: {
  member: {
    id: string;
    username: string;
    displayName: string;
    avatarColor: string;
    status: Status;
    createdAt: string;
    google: boolean;
    ownedGroups: number;
    memberOf: number;
  };
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();
  const [temp, setTemp] = useState<string>();
  const [confirmDelete, setConfirmDelete] = useState(false);

  const status = (action: "disable" | "enable") =>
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
          <p className="flex min-w-0 items-center gap-2">
            <span className="truncate font-semibold">{member.displayName}</span>
            {member.google && <span className="chip shrink-0 bg-surface-2 text-muted">Google</span>}
          </p>
          <p className="truncate text-xs text-muted">@{member.username} · desde {member.createdAt}</p>
          <p className="truncate text-xs text-muted">
            {member.memberOf === 1 ? "em 1 grupo" : `em ${member.memberOf} grupos`}
            {member.ownedGroups > 0 && ` · dono de ${member.ownedGroups}`}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {member.status === "approved" && (
          <>
            <button disabled={pending} onClick={reset} className="btn-secondary btn-sm">Gerar senha temporária</button>
            <button disabled={pending} onClick={() => status("disable")} className="btn-danger btn-sm">Desativar</button>
          </>
        )}
        {member.status === "disabled" && (
          <button disabled={pending} onClick={() => status("enable")} className="btn-secondary btn-sm">Reativar</button>
        )}
        {member.status === "disabled" && !confirmDelete && (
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
