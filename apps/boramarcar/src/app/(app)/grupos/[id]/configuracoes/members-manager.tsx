"use client";

import { useState, useTransition } from "react";
import { banMemberAction, leaveGroupAction, removeMemberAction, unbanMemberAction } from "@/app/actions/groups";
import { Avatar } from "@/components/avatar";
import { FormError } from "@/components/form-status";
import type { ActionState } from "@/lib/action";

interface Person {
  id: string;
  username: string;
  displayName: string;
  avatarColor: string;
}

type Pending = { userId: string; kind: "remove" | "ban" } | null;

/** Membros (dono: remover e bloquear) e bloqueados (desbloquear). */
export function MembersManager({
  groupId,
  ownerId,
  members,
  bans,
}: {
  groupId: string;
  ownerId: string;
  members: Person[];
  bans: Person[];
}) {
  const [confirming, setConfirming] = useState<Pending>(null);
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  function run(action: () => Promise<ActionState>) {
    startTransition(async () => {
      const result = await action();
      setError(result?.error);
      setConfirming(null);
    });
  }

  return (
    <div className="space-y-5">
      <FormError message={error} />
      <ul className="space-y-3">
        {members.map((m) => {
          const asking = confirming?.userId === m.id ? confirming.kind : null;
          return (
            <li key={m.id} className="space-y-2">
              <div className="flex items-center gap-3">
                <Avatar name={m.displayName} color={m.avatarColor} size="md" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{m.displayName}</p>
                  <p className="truncate text-xs text-muted">@{m.username}</p>
                </div>
                {m.id === ownerId ? (
                  <span className="chip shrink-0 bg-accent-soft text-accent-strong">Dono</span>
                ) : (
                  !asking && (
                    <div className="flex shrink-0 gap-1">
                      <button type="button" className="btn-ghost btn-sm" onClick={() => setConfirming({ userId: m.id, kind: "remove" })}>
                        Remover
                      </button>
                      <button type="button" className="btn-ghost btn-sm text-danger" onClick={() => setConfirming({ userId: m.id, kind: "ban" })}>
                        Bloquear
                      </button>
                    </div>
                  )
                )}
              </div>
              {asking && (
                <div className="space-y-2 rounded-xl bg-surface-2/60 p-3 text-sm">
                  <p>
                    {asking === "remove"
                      ? `Remover ${m.displayName}? A presença nos rolês futuros do grupo sai junto. Dá para voltar com um convite.`
                      : `Bloquear ${m.displayName}? Remove do grupo e impede voltar por qualquer convite até você desbloquear.`}
                  </p>
                  <div className="flex justify-end gap-2">
                    <button type="button" className="btn-ghost btn-sm" onClick={() => setConfirming(null)} disabled={pending}>Cancelar</button>
                    <button
                      type="button"
                      className="btn-danger btn-sm"
                      disabled={pending}
                      onClick={() => run(() => (asking === "remove" ? removeMemberAction : banMemberAction)(groupId, m.id))}
                    >
                      {asking === "remove" ? "Remover" : "Bloquear"}
                    </button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      <div className="space-y-2">
        <h3 className="font-semibold">Bloqueados</h3>
        {bans.length === 0 ? (
          <p className="text-sm text-muted">Ninguém bloqueado.</p>
        ) : (
          <ul className="space-y-2">
            {bans.map((b) => (
              <li key={b.id} className="flex items-center gap-3">
                <Avatar name={b.displayName} color={b.avatarColor} size="sm" />
                <span className="min-w-0 flex-1 truncate text-sm font-semibold">{b.displayName}</span>
                <button type="button" className="btn-ghost btn-sm" disabled={pending} onClick={() => run(() => unbanMemberAction(groupId, b.id))}>
                  Desbloquear
                </button>
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs text-muted">Desbloquear não devolve a pessoa ao grupo: ela precisa de um convite novo.</p>
      </div>
    </div>
  );
}

/** "Sair do grupo" para quem não é dono, com confirmação. */
export function LeaveGroupButton({ groupId, groupName }: { groupId: string; groupName: string }) {
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  if (!asking) {
    return (
      <button type="button" className="btn-secondary w-full text-danger" onClick={() => setAsking(true)}>
        Sair do grupo
      </button>
    );
  }
  return (
    <div className="space-y-2 rounded-xl bg-surface-2/60 p-3 text-sm">
      <p>Sair de {groupName}? Sua presença nos rolês futuros do grupo sai junto, e para voltar você vai precisar de um convite.</p>
      <FormError message={error} />
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-ghost btn-sm" onClick={() => setAsking(false)} disabled={pending}>Cancelar</button>
        <button
          type="button"
          className="btn-danger btn-sm"
          disabled={pending}
          onClick={() => startTransition(async () => setError((await leaveGroupAction(groupId))?.error))}
        >
          Sair do grupo
        </button>
      </div>
    </div>
  );
}
