"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useRef, useState, useTransition } from "react";
import { answerFriendRequestAction, answerGroupInviteAction, markAllSeenAction } from "@/app/actions/social";
import { Avatar } from "@/components/avatar";
import { useLive } from "@/hooks/use-live";
import { formatAgo } from "@/lib/time";

interface ApiNotification {
  id: number;
  tipo: string;
  texto: string;
  link: string | null;
  criadaEm: string;
  lida: boolean;
  autor: { id: string; nome: string; corAvatar: string } | null;
  acao: { tipo: "convite" | "amizade"; id: string; estado: "pending" | "accepted" | "declined" | "expired" } | null;
}

const ICON: Record<string, string> = {
  proposal_opened: "🗳️",
  proposal_accepted: "✅",
  proposal_rejected: "❌",
  proposal_expired: "⌛",
  creator_transferred: "👑",
  event_created: "🎉",
  removed_from_group: "🚪",
  group_inherited: "👑",
  group_deleted: "🗑️",
};

/**
 * Sino de notificações no menu superior (docs/adr/030), no lugar do pop-up de avisos. O número mostra
 * as não lidas; abrir a lista marca como lidas, menos convites e pedidos sem resposta. No celular a
 * lista ocupa a tela; na tela grande, abre embaixo do sino. Chega em tempo real pelo /api/ao-vivo.
 */
export function NotificationBell({ initialCount }: { initialCount: number }) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [count, setCount] = useState(initialCount);
  const [items, setItems] = useState<ApiNotification[] | null>(null);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  const load = useCallback(async () => {
    try {
      const res = await fetch("/boramarcar/api/v1/notificacoes", { cache: "no-store" });
      if (!res.ok) return null;
      const data = (await res.json()) as { naoLidas: number; notificacoes: ApiNotification[] };
      setCount(data.naoLidas);
      return data;
    } catch {
      return null; // sem rede: tenta de novo no próximo aviso
    }
  }, []);

  useLive((e) => {
    if (e.t !== "notice" && e.t !== "resync") return;
    void load().then((data) => {
      if (data && dialogRef.current?.open) setItems(data.notificacoes);
    });
  });

  async function openList() {
    setOpen(true);
    setError(undefined);
    dialogRef.current?.showModal();
    const data = await load();
    if (data) setItems(data.notificacoes);
    await markAllSeenAction();
    setCount(data ? data.notificacoes.filter((n) => n.acao?.estado === "pending").length : 0);
  }

  function answer(n: ApiNotification, accept: boolean) {
    if (!n.acao) return;
    const action = n.acao;
    startTransition(async () => {
      const result =
        action.tipo === "convite" ? await answerGroupInviteAction(action.id, accept) : await answerFriendRequestAction(action.id, accept);
      setError(result?.error);
      const data = await load();
      if (data) setItems(data.notificacoes);
      if (result && !result.error && "groupId" in result && result.groupId) {
        dialogRef.current?.close();
        router.push(`/grupos/${result.groupId}`);
      } else {
        router.refresh();
      }
    });
  }

  const now = new Date();
  return (
    <>
      <button
        type="button"
        onClick={openList}
        className="btn-ghost btn-sm relative"
        aria-label={count > 0 ? `Notificações: ${count} não ${count === 1 ? "lida" : "lidas"}` : "Notificações"}
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <span className="text-lg leading-none" aria-hidden>🔔</span>
        {count > 0 && (
          <span className="absolute -right-0.5 -top-0.5 inline-flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-accent px-1 text-[10px] font-bold leading-none text-white">
            {count > 9 ? "9+" : count}
          </span>
        )}
      </button>
      <dialog
        ref={dialogRef}
        onClose={() => setOpen(false)}
        onClick={(e) => {
          if (e.target === dialogRef.current) dialogRef.current.close();
        }}
        aria-label="Notificações"
        className="m-0 h-dvh max-h-none w-full max-w-none bg-surface p-0 text-text backdrop:bg-black/40 lg:fixed lg:left-auto lg:right-[max(1rem,calc((100vw-72rem)/2+1rem))] lg:top-16 lg:h-auto lg:max-h-[75vh] lg:w-96 lg:rounded-2xl lg:border lg:border-border lg:shadow-2xl lg:backdrop:bg-transparent"
      >
        <div className="flex h-full max-h-[inherit] flex-col">
          <header className="flex items-center justify-between border-b border-border px-4 py-3">
            <h2 className="text-lg font-black tracking-tight">Notificações</h2>
            <button type="button" onClick={() => dialogRef.current?.close()} className="btn-ghost btn-sm text-base" aria-label="Fechar">
              ✕
            </button>
          </header>
          {error && <p role="alert" className="mx-4 mt-3 rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p>}
          <div className="flex-1 overflow-y-auto">
            {items === null ? (
              <p className="p-6 text-center text-sm text-muted">Carregando…</p>
            ) : items.length === 0 ? (
              <p className="p-6 text-center text-sm text-muted">Nada por aqui ainda. 🔕</p>
            ) : (
              <ul className="divide-y divide-border">
                {items.map((n) => {
                  const body = (
                    <div className="flex gap-3">
                      {n.autor ? (
                        <Avatar name={n.autor.nome} color={n.autor.corAvatar} size="md" />
                      ) : (
                        <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface-2 text-lg" aria-hidden>
                          {ICON[n.tipo] ?? "🔔"}
                        </span>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-sm">{n.texto}</p>
                        <p className="mt-0.5 text-xs text-muted">{formatAgo(new Date(n.criadaEm), now)}</p>
                      </div>
                      {!n.lida && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-accent" aria-label="não lida" />}
                    </div>
                  );
                  return (
                    <li key={n.id} className="px-4 py-3">
                      {n.link && n.acao?.estado !== "pending" ? (
                        <Link href={n.link} onClick={() => dialogRef.current?.close()} className="block rounded-xl hover:bg-surface-2/60">
                          {body}
                        </Link>
                      ) : (
                        body
                      )}
                      {n.acao && (
                        <div className="mt-2 pl-13">
                          {n.acao.estado === "pending" ? (
                            <div className="flex gap-2">
                              <button type="button" className="btn-primary btn-sm" disabled={pending} onClick={() => answer(n, true)}>
                                Aceitar
                              </button>
                              <button type="button" className="btn-secondary btn-sm" disabled={pending} onClick={() => answer(n, false)}>
                                Recusar
                              </button>
                            </div>
                          ) : (
                            <p className="text-xs font-semibold text-muted">
                              {n.acao.estado === "accepted" ? "Você aceitou" : n.acao.estado === "declined" ? "Você recusou" : "Expirou"}
                            </p>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </dialog>
    </>
  );
}
