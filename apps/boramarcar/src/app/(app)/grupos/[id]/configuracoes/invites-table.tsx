"use client";

import { useEffect, useState, useTransition } from "react";
import { revokeInviteLinkAction } from "@/app/actions/invites";
import { Avatar } from "@/components/avatar";
import { FormError } from "@/components/form-status";
import { formatCountdown } from "@/lib/time";

export interface InviteRow {
  id: string;
  code: string;
  createdBy: { displayName: string; avatarColor: string };
  uses: number;
  maxUses: number | null;
  expiresAt: string | null;
}

/** Relógio que anda a cada segundo, para a coluna "Expira em". */
function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  return now;
}

/**
 * Convites que ainda valem: Criado por, Código, Usos, Expira em (contagem regressiva) e Revogar.
 * Tabela na tela grande; cartões no celular.
 */
export function InvitesTable({ groupId, invites, canInvite }: { groupId: string; invites: InviteRow[]; canInvite: boolean }) {
  const now = useNow();
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const live = invites.filter((i) => !i.expiresAt || new Date(i.expiresAt).getTime() > now);

  function revoke(id: string) {
    startTransition(async () => setError((await revokeInviteLinkAction(groupId, id))?.error));
  }
  if (live.length === 0) {
    return <p className="text-sm text-muted">Nenhum convite ativo.{canInvite && " Crie um em “Criar convite”."}</p>;
  }

  const uses = (i: InviteRow) => `${i.uses}/${i.maxUses ?? "∞"}`;
  const expires = (i: InviteRow) => (i.expiresAt ? formatCountdown(new Date(i.expiresAt).getTime() - now) : "Nunca");
  const revokeButton = (i: InviteRow) => (
    <button type="button" className="btn-ghost btn-sm text-danger" onClick={() => revoke(i.id)} disabled={pending} aria-label={`Revogar o convite ${i.code}`}>
      Revogar
    </button>
  );

  return (
    <div className="space-y-3">
      <FormError message={error} />
      <table className="hidden w-full text-left text-sm sm:table">
        <thead className="text-xs text-muted">
          <tr>
            <th className="pb-2 font-semibold">Criado por</th>
            <th className="pb-2 font-semibold">Código</th>
            <th className="pb-2 font-semibold">Usos</th>
            <th className="pb-2 font-semibold">Expira em</th>
            <th className="pb-2" />
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {live.map((i) => (
            <tr key={i.id}>
              <td className="py-2">
                <span className="flex items-center gap-2">
                  <Avatar name={i.createdBy.displayName} color={i.createdBy.avatarColor} size="sm" />
                  <span className="truncate">{i.createdBy.displayName}</span>
                </span>
              </td>
              <td className="py-2 font-mono">{i.code}</td>
              <td className="py-2 tabular-nums">{uses(i)}</td>
              <td className="py-2 tabular-nums">{expires(i)}</td>
              <td className="py-2 text-right">{revokeButton(i)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="space-y-2 sm:hidden">
        {live.map((i) => (
          <li key={i.id} className="flex items-center gap-3 rounded-xl bg-surface-2/60 p-3">
            <Avatar name={i.createdBy.displayName} color={i.createdBy.avatarColor} size="sm" />
            <div className="min-w-0 flex-1 text-sm">
              <p className="font-mono font-semibold">{i.code}</p>
              <p className="text-xs text-muted">
                {i.createdBy.displayName} · {uses(i)} usos · expira em {expires(i)}
              </p>
            </div>
            {revokeButton(i)}
          </li>
        ))}
      </ul>
    </div>
  );
}
