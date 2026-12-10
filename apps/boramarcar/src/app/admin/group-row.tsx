"use client";

import { useState, useTransition } from "react";
import { moderateDeleteGroupAction, moderateRemoveGroupPhotoAction } from "@/app/actions/admin";
import { Avatar } from "@/components/avatar";
import { FormError } from "@/components/form-status";
import { GroupIcon } from "@/components/group-icon";

type Person = { id: string; username: string; displayName: string; avatarColor: string };

/** Um grupo no painel de moderação: dono, membros e as ações do admin (docs/adr/034). */
export function GroupRow({
  group,
}: {
  group: {
    id: string;
    name: string;
    description: string;
    photo: string | null;
    createdAt: string;
    deletedAt: string | null;
    owner: Person;
    memberCount: number;
    upcomingEvents: number;
    members: Person[];
  };
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();
  const [confirm, setConfirm] = useState<"delete" | "photo" | null>(null);
  const run = (action: (id: string) => Promise<{ error?: string } | undefined>) =>
    startTransition(async () => {
      const result = await action(group.id);
      setError(result?.error);
      if (!result?.error) setConfirm(null);
    });

  const facts = [
    group.memberCount === 1 ? "1 membro" : `${group.memberCount} membros`,
    group.deletedAt ? `apagado em ${group.deletedAt}` : group.upcomingEvents === 1 ? "1 rolê por vir" : `${group.upcomingEvents} rolês por vir`,
    `criado em ${group.createdAt}`,
  ];

  return (
    <li className="space-y-2 py-3">
      <div className="flex items-center gap-3">
        <GroupIcon id={group.id} name={group.name} photo={group.photo} size="md" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{group.name}</p>
          <p className="truncate text-xs text-muted">
            dono: {group.owner.displayName} (@{group.owner.username})
          </p>
          <p className="truncate text-xs text-muted">{facts.join(" · ")}</p>
        </div>
      </div>
      {group.description && <p className="text-sm text-muted">{group.description}</p>}

      <details className="text-sm">
        <summary className="cursor-pointer text-xs font-semibold text-muted hover:text-text">Ver membros</summary>
        <ul className="mt-2 grid gap-2 sm:grid-cols-2">
          {group.members.map((m) => (
            <li key={m.id} className="flex min-w-0 items-center gap-2">
              <Avatar name={m.displayName} color={m.avatarColor} size="sm" />
              <span className="truncate">
                {m.displayName} <span className="text-xs text-muted">@{m.username}</span>
                {m.id === group.owner.id && <span className="ml-1 text-xs">👑</span>}
              </span>
            </li>
          ))}
        </ul>
      </details>

      {!group.deletedAt && !confirm && (
        <div className="flex flex-wrap gap-2">
          {group.photo && (
            <button disabled={pending} onClick={() => setConfirm("photo")} className="btn-secondary btn-sm">Tirar a foto</button>
          )}
          <button disabled={pending} onClick={() => setConfirm("delete")} className="btn-danger btn-sm">Apagar grupo</button>
        </div>
      )}
      {confirm && (
        <div className="space-y-2 rounded-xl border border-danger/40 px-3 py-2 text-sm">
          <p>
            {confirm === "delete"
              ? `Apagar o grupo "${group.name}"? Ele some para os ${group.memberCount} membros, com rolês e histórico, e todos são avisados no sino de que foi a moderação. Não dá para desfazer pelo site.`
              : `Tirar a foto do grupo "${group.name}"? Ele volta a mostrar as iniciais, e o dono pode pôr outra foto depois.`}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              disabled={pending}
              onClick={() => run(confirm === "delete" ? moderateDeleteGroupAction : moderateRemoveGroupPhotoAction)}
              className="btn-danger btn-sm"
            >
              {pending ? "Aguarde…" : confirm === "delete" ? "Apagar o grupo" : "Tirar a foto"}
            </button>
            <button disabled={pending} onClick={() => setConfirm(null)} className="btn-ghost btn-sm">Cancelar</button>
          </div>
        </div>
      )}
      <FormError message={error} />
    </li>
  );
}
