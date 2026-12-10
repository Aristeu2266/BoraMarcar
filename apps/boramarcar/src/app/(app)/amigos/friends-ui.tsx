"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import {
  answerFriendRequestAction,
  cancelFriendRequestAction,
  removeFriendAction,
  searchUsersAction,
  sendFriendRequestAction,
} from "@/app/actions/social";
import { Avatar } from "@/components/avatar";
import { FormError, FormOk } from "@/components/form-status";
import type { ActionState } from "@/lib/action";

interface Person {
  id: string;
  username: string;
  displayName: string;
  avatarColor: string;
}
type Relation = "self" | "friend" | "request_sent" | "request_received" | "none";

function PersonLine({ person, children }: { person: Person; children?: React.ReactNode }) {
  return (
    <li className="flex items-center gap-3">
      <Avatar name={person.displayName} color={person.avatarColor} size="md" />
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{person.displayName}</p>
        <p className="truncate text-xs text-muted">@{person.username}</p>
      </div>
      <div className="flex shrink-0 gap-1">{children}</div>
    </li>
  );
}

/** Roda uma action, mostra o erro ou a mensagem e atualiza a página. */
function useRun() {
  const router = useRouter();
  const [state, setState] = useState<ActionState>();
  const [pending, startTransition] = useTransition();
  const run = (action: () => Promise<ActionState>, after?: () => void) =>
    startTransition(async () => {
      const result = await action();
      setState(result);
      if (!result?.error) after?.();
      router.refresh();
    });
  return { state, pending, run };
}

/** Busca pelo nome de usuário (2+ letras), com "Adicionar amigo" em cada resultado. */
export function FriendSearch() {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<(Person & { relation: Relation })[]>([]);
  const { state, pending, run } = useRun();

  useEffect(() => {
    const term = query.trim();
    if (term.length < 2) return;
    const timer = setTimeout(async () => setResults(await searchUsersAction(term)), 250);
    return () => clearTimeout(timer);
  }, [query]);

  const shown = query.trim().length < 2 ? [] : results;
  function add(person: Person) {
    run(
      () => sendFriendRequestAction(person.id),
      () => setResults((list) => list.map((p) => (p.id === person.id ? { ...p, relation: "request_sent" } : p))),
    );
  }

  return (
    <div className="space-y-3">
      <input
        type="search"
        className="input"
        placeholder="Nome de usuário"
        aria-label="Buscar pelo nome de usuário"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        autoComplete="off"
        autoCapitalize="none"
      />
      <FormError message={state?.error} />
      <FormOk message={state?.message} />
      {shown.length > 0 && (
        <ul className="space-y-3" aria-label="Resultados da busca">
          {shown.map((p) => (
            <PersonLine key={p.id} person={p}>
              {p.relation === "friend" ? (
                <span className="chip bg-ok-soft text-ok">Amigos</span>
              ) : p.relation === "request_sent" ? (
                <span className="chip bg-surface-2 text-muted">Pedido enviado</span>
              ) : (
                <button type="button" className="btn-primary btn-sm" disabled={pending} onClick={() => add(p)}>
                  {p.relation === "request_received" ? "Aceitar pedido" : "Adicionar amigo"}
                </button>
              )}
            </PersonLine>
          ))}
        </ul>
      )}
      {query.trim().length >= 2 && shown.length === 0 && <p className="text-sm text-muted">Ninguém encontrado com esse nome de usuário.</p>}
    </div>
  );
}

export function RequestsList({ received, sent }: { received: { requestId: string; person: Person }[]; sent: { requestId: string; person: Person }[] }) {
  const { state, pending, run } = useRun();
  return (
    <div className="space-y-4">
      <FormError message={state?.error} />
      {received.length > 0 && (
        <ul className="space-y-3" aria-label="Pedidos recebidos">
          {received.map((r) => (
            <PersonLine key={r.requestId} person={r.person}>
              <button type="button" className="btn-primary btn-sm" disabled={pending} onClick={() => run(() => answerFriendRequestAction(r.requestId, true))}>
                Aceitar
              </button>
              <button type="button" className="btn-ghost btn-sm" disabled={pending} onClick={() => run(() => answerFriendRequestAction(r.requestId, false))}>
                Recusar
              </button>
            </PersonLine>
          ))}
        </ul>
      )}
      {sent.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-muted">Enviados</h3>
          <ul className="space-y-3" aria-label="Pedidos enviados">
            {sent.map((r) => (
              <PersonLine key={r.requestId} person={r.person}>
                <button type="button" className="btn-ghost btn-sm" disabled={pending} onClick={() => run(() => cancelFriendRequestAction(r.requestId))}>
                  Cancelar
                </button>
              </PersonLine>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export function FriendsList({ friends }: { friends: Person[] }) {
  const [confirming, setConfirming] = useState<string | null>(null);
  const { state, pending, run } = useRun();
  if (friends.length === 0) return <p className="text-sm text-muted">Você ainda não tem amigos aqui. Busque pelo nome de usuário.</p>;
  return (
    <div className="space-y-3">
      <FormError message={state?.error} />
      <ul className="space-y-3">
        {friends.map((f) => (
          <PersonLine key={f.id} person={f}>
            {confirming === f.id ? (
              <>
                <button type="button" className="btn-ghost btn-sm" onClick={() => setConfirming(null)} disabled={pending}>
                  Cancelar
                </button>
                <button type="button" className="btn-danger btn-sm" disabled={pending} onClick={() => run(() => removeFriendAction(f.id))}>
                  Desfazer
                </button>
              </>
            ) : (
              <button type="button" className="btn-ghost btn-sm text-muted" onClick={() => setConfirming(f.id)} aria-label={`Desfazer amizade com ${f.displayName}`}>
                Desfazer amizade
              </button>
            )}
          </PersonLine>
        ))}
      </ul>
    </div>
  );
}
