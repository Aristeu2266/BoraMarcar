"use client";

import { useRef, useState, useTransition } from "react";
import { sendFriendRequestAction } from "@/app/actions/social";
import { Avatar } from "@/components/avatar";
import { FormError } from "@/components/form-status";
import type { Relation } from "@/domain/friends";
import { searchByName } from "@/lib/name-search";

export interface MemberItem {
  id: string;
  username: string;
  displayName: string;
  avatarColor: string;
  isOwner: boolean;
  relation: Relation;
  since: string;
}

/**
 * Card de membros da tela do grupo: o dono, depois eu, meus amigos e os demais, cada um com "+ amigo".
 * A lupa abre uma busca que filtra enquanto digito, com quem começa com o texto antes de quem só contém.
 */
export function MembersCard({ members }: { members: MemberItem[] }) {
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState("");
  const [relations, setRelations] = useState<Record<string, Relation>>({});
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const input = useRef<HTMLInputElement>(null);

  const relationOf = (m: MemberItem) => relations[m.id] ?? m.relation;
  const shown = searchByName(members, query, (m) => [m.displayName, m.username]);

  function toggleSearch() {
    if (searching) setQuery("");
    setSearching(!searching);
    if (!searching) requestAnimationFrame(() => input.current?.focus());
  }

  function addFriend(m: MemberItem) {
    startTransition(async () => {
      const result = await sendFriendRequestAction(m.id);
      setError(result?.error);
      if (!result?.error) {
        // Se a pessoa já tinha me pedido, mandar o pedido vira amizade na hora.
        setRelations((r) => ({ ...r, [m.id]: relationOf(m) === "request_received" ? "friend" : "request_sent" }));
      }
    });
  }

  return (
    <section className="card space-y-3 lg:mt-12" aria-labelledby="membros">
      <div className="flex items-center justify-between gap-2">
        <h2 id="membros" className="font-bold">Membros</h2>
        <button
          type="button"
          onClick={toggleSearch}
          className={`btn-ghost btn-sm -my-1 -mr-2 ${searching ? "text-text" : ""}`}
          aria-label={searching ? "Fechar a busca de membros" : "Buscar membro"}
          aria-expanded={searching}
        >
          <SearchIcon />
        </button>
      </div>
      {searching && (
        <input
          ref={input}
          type="search"
          className="input"
          placeholder="Buscar membro"
          aria-label="Buscar membro"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === "Escape" && toggleSearch()}
          autoComplete="off"
          autoCapitalize="none"
        />
      )}
      <FormError message={error} />
      {shown.length === 0 ? (
        <p className="text-sm text-muted">Ninguém com esse nome no grupo.</p>
      ) : (
        <ul className="space-y-3" aria-label="Membros do grupo">
          {shown.map((m) => {
            const relation = relationOf(m);
            return (
              <li key={m.id} className="flex items-center gap-3">
                <Avatar name={m.displayName} color={m.avatarColor} size="md" />
                <div className="min-w-0 flex-1">
                  <p className="flex min-w-0 items-center gap-2">
                    <span className="truncate font-semibold">
                      {m.displayName}
                      {relation === "self" && <span className="font-normal text-muted"> (você)</span>}
                    </span>
                    {m.isOwner && <span className="chip shrink-0 bg-accent-soft text-accent-strong">Dono</span>}
                  </p>
                  <p className="truncate text-xs text-muted">@{m.username} · desde {m.since}</p>
                </div>
                {relation === "none" && (
                  <button type="button" className="btn-secondary btn-sm shrink-0" disabled={pending} onClick={() => addFriend(m)}>
                    + amigo
                  </button>
                )}
                {relation === "request_received" && (
                  <button type="button" className="btn-primary btn-sm shrink-0" disabled={pending} onClick={() => addFriend(m)}>
                    Aceitar amigo
                  </button>
                )}
                {relation === "request_sent" && <span className="shrink-0 text-xs text-muted">Pedido enviado</span>}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function SearchIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}
