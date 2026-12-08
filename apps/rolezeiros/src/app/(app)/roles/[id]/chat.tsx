"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { postCommentAction } from "@/app/actions/events";
import { Avatar } from "@/components/avatar";
import { FormError } from "@/components/form-status";
import { useLive } from "@/hooks/use-live";
import type { ChatMessage } from "@/domain/comments";
import { formatInstant } from "@/lib/time";

// Mensagens novas chegam pelo tempo real (docs/adr/020); a consulta periódica fica só de garantia.
const POLL_MS = 30_000;

/** Chat do rolê: atualiza na hora pelo tempo real, com consulta a cada 30 s de garantia (docs/adr/020). */
export function Chat({ eventId, viewerId, initial }: { eventId: string; viewerId: string; initial: ChatMessage[] }) {
  const [messages, setMessages] = useState(initial);
  const [text, setText] = useState("");
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const lastId = useRef(initial.at(-1)?.id ?? 0);
  const listRef = useRef<HTMLDivElement>(null);

  const fetchNew = async () => {
    try {
      const res = await fetch(`/rolezeiros/api/roles/${eventId}/mensagens?depois=${lastId.current}`, { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { messages: ChatMessage[] };
      if (data.messages.length > 0) {
        lastId.current = data.messages.at(-1)!.id;
        setMessages((current) => {
          const known = new Set(current.map((m) => m.id));
          return [...current, ...data.messages.filter((m) => !known.has(m.id))];
        });
      }
    } catch {
      // sem rede: tenta de novo na próxima rodada
    }
  };

  useLive((e) => {
    if ((e.t === "chat" && e.id === eventId) || e.t === "resync") fetchNew();
  });

  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) fetchNew();
    }, POLL_MS);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [messages.length]);

  function send(e: React.FormEvent) {
    e.preventDefault();
    const body = text.trim();
    if (!body) return;
    startTransition(async () => {
      const result = await postCommentAction(eventId, body);
      if (result?.error) {
        setError(result.error);
        return;
      }
      setError(undefined);
      setText("");
      await fetchNew();
    });
  }

  return (
    <section className="card p-0 lg:sticky lg:top-20 lg:flex lg:h-[calc(100dvh-7rem)] lg:flex-col" aria-label="Chat do rolê">
      <h2 className="border-b border-border px-4 py-3 font-bold">💬 Chat</h2>
      <div ref={listRef} className="max-h-96 min-h-32 space-y-3 overflow-y-auto px-4 py-3 lg:max-h-none lg:flex-1">
        {messages.length === 0 && <p className="py-6 text-center text-sm text-muted">Ninguém falou nada ainda. Puxa o assunto!</p>}
        {messages.map((m) => {
          const mine = m.user.id === viewerId;
          return (
            <div key={m.id} className={`flex items-end gap-2 ${mine ? "flex-row-reverse" : ""}`}>
              {!mine && <Avatar name={m.user.displayName} color={m.user.avatarColor} size="xs" />}
              <div className={`max-w-[80%] rounded-2xl px-3 py-2 text-sm ${mine ? "rounded-br-sm bg-accent text-white" : "rounded-bl-sm bg-surface-2"}`}>
                {!mine && <p className="text-[11px] font-bold opacity-80">{m.user.displayName}</p>}
                <p className="whitespace-pre-wrap break-words">{m.body}</p>
                <p className={`mt-0.5 text-[10px] ${mine ? "text-white/75" : "text-muted"}`}>{formatInstant(new Date(m.createdAt))}</p>
              </div>
            </div>
          );
        })}
      </div>
      <form onSubmit={send} className="flex gap-2 border-t border-border p-3">
        <label htmlFor="chat-input" className="sr-only">Mensagem</label>
        <input
          id="chat-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="input"
          maxLength={1000}
          placeholder="Escreva uma mensagem…"
          autoComplete="off"
        />
        <button type="submit" disabled={pending || !text.trim()} className="btn-primary">
          Enviar
        </button>
      </form>
      <div className="px-3 pb-3 empty:hidden">
        <FormError message={error} />
      </div>
    </section>
  );
}
