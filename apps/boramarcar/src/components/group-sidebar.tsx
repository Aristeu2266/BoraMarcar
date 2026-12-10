"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useOptimistic, useState, useTransition } from "react";
import { setCalendarVisibilityAction } from "@/app/actions/groups";
import { GroupForm } from "@/components/group-form";
import { GroupIcon } from "@/components/group-icon";
import { Modal } from "@/components/modal";
import { groupColor } from "@/lib/avatar";

export interface SidebarGroup {
  id: string;
  name: string;
  memberCount: number;
  visibleInCalendar: boolean;
  photo: string | null;
}

export interface GroupCreation {
  hasGoogle: boolean;
  owned: number;
  max: number;
  canCreate: boolean;
}

/**
 * Meus grupos, como as agendas do Google Calendar (docs/adr/026). Na tela grande fica numa coluna
 * à esquerda; no celular, recolhido acima do calendário. A caixa de cada grupo liga e desliga o
 * grupo no calendário (docs/adr/028); o nome abre a tela do grupo.
 */
export function GroupSidebar({ groups, creation }: { groups: SidebarGroup[]; creation: GroupCreation }) {
  const [creating, setCreating] = useState(false);
  const pathname = usePathname();
  const [, startTransition] = useTransition();
  // Marca na hora e confirma no servidor; se der erro, o refresh volta ao valor salvo.
  const [visible, setVisible] = useOptimistic(
    Object.fromEntries(groups.map((g) => [g.id, g.visibleInCalendar])),
    (state, change: { id: string; on: boolean }) => ({ ...state, [change.id]: change.on }),
  );

  function toggle(id: string, on: boolean) {
    startTransition(async () => {
      setVisible({ id, on });
      await setCalendarVisibilityAction(id, on);
    });
  }

  const list = (
    <div className="space-y-3">
      {groups.length === 0 ? (
        <p className="text-sm text-muted">Você ainda não está em nenhum grupo.</p>
      ) : (
        <ul className="space-y-1">
          {groups.map((g) => {
            const active = pathname === `/grupos/${g.id}`;
            return (
              <li key={g.id} className="flex items-center gap-1">
                <input
                  type="checkbox"
                  checked={visible[g.id] ?? true}
                  onChange={(e) => toggle(g.id, e.target.checked)}
                  aria-label={`Mostrar ${g.name} no calendário`}
                  title="Mostrar no calendário"
                  className="h-4 w-4 shrink-0 cursor-pointer"
                  style={{ accentColor: groupColor(g.id) }}
                />
                <Link
                  href={`/grupos/${g.id}`}
                  className={`flex min-w-0 flex-1 items-center gap-3 rounded-xl px-2 py-1.5 transition hover:bg-surface-2 ${active ? "bg-surface-2" : ""} ${visible[g.id] === false ? "opacity-60" : ""}`}
                >
                  <GroupIcon id={g.id} name={g.name} photo={g.photo} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">{g.name}</span>
                    <span className="block text-xs text-muted">
                      {g.memberCount} {g.memberCount === 1 ? "membro" : "membros"}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      <button type="button" className="btn-secondary btn-sm w-full" disabled={!creation.canCreate} onClick={() => setCreating(true)}>
        + Novo grupo
      </button>
      {!creation.hasGoogle && (
        <p className="text-xs text-muted">
          Para criar grupos, <Link href="/perfil" className="font-semibold text-accent">ligue sua conta Google</Link>.
        </p>
      )}
      {creation.hasGoogle && !creation.canCreate && (
        <p className="text-xs text-muted">Você já é dono de {creation.max} grupos, o máximo por enquanto.</p>
      )}
    </div>
  );

  return (
    <>
      <aside aria-label="Meus grupos" className="hidden lg:block">
        <div className="card space-y-3">
          <h2 className="font-bold">Meus grupos</h2>
          {list}
        </div>
      </aside>
      <details className="card lg:hidden" open={groups.length === 0}>
        <summary className="cursor-pointer font-bold">
          Meus grupos <span className="font-normal text-muted">({groups.length})</span>
        </summary>
        <div className="mt-3">{list}</div>
      </details>
      <Modal open={creating} onClose={() => setCreating(false)} title="Novo grupo">
        <GroupForm />
      </Modal>
    </>
  );
}
