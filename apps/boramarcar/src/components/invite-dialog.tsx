"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { inviteLinkAction, type InviteLinkView } from "@/app/actions/invites";
import { inviteCandidatesAction, sendGroupInviteAction } from "@/app/actions/social";
import { Avatar } from "@/components/avatar";
import type { InviteCandidate } from "@/domain/group-invites";
import { FormError } from "@/components/form-status";
import { Modal } from "@/components/modal";
import { INVITE_EXPIRY, INVITE_MAX_USES, maxUsesLabel } from "@/lib/invite-options";
import { formatRemaining } from "@/lib/time";

/** Endereço completo do link (o mesmo serve de deep link para o app). */
export function inviteUrl(code: string) {
  return `${window.location.origin}/boramarcar/convite/${code}`;
}

/**
 * Botão "Convidar" e o modal no estilo do Discord (docs/adr/029): o meu link do grupo com "Copiar" e,
 * em "Editar link de convite", as opções "Expira após" e "Número máximo de usos". Em cima, a lista para
 * convidar pelo app: amigos primeiro, depois quem divide grupo comigo ("Fulano [Grupo]"), e a busca por
 * nome de usuário (docs/adr/030).
 */
export function InviteButton({ groupId, groupName, label = "Convidar" }: { groupId: string; groupName: string; label?: string }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  function close() {
    setOpen(false);
    // Abrir o modal pode criar ou trocar o meu link: a lista de convites das configurações se atualiza.
    router.refresh();
  }
  return (
    <>
      <button type="button" className="btn-primary btn-sm shrink-0" onClick={() => setOpen(true)}>
        {label}
      </button>
      <Modal open={open} onClose={close} title={`Convidar amigos para ${groupName}`}>
        <InvitePanel groupId={groupId} />
      </Modal>
    </>
  );
}

function InvitePanel({ groupId }: { groupId: string }) {
  const [link, setLink] = useState<InviteLinkView>();
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    startTransition(async () => {
      const result = await inviteLinkAction(groupId);
      setLink(result.link);
      setError(result.error);
    });
  }, [groupId]);

  async function copy() {
    if (!link) return;
    await navigator.clipboard?.writeText(inviteUrl(link.code)).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  if (editing && link) {
    return (
      <InviteSettingsForm
        link={link}
        onCancel={() => setEditing(false)}
        onSaved={(l) => {
          setLink(l);
          setEditing(false);
        }}
        groupId={groupId}
      />
    );
  }

  return (
    <div className="space-y-5">
      <InviteFriends groupId={groupId} />
      <div className="space-y-3 border-t border-border pt-4">
        <label className="label" htmlFor="invite-link">
          Ou envie um link de convite
        </label>
        <div className="flex gap-2">
          <input
            id="invite-link"
            readOnly
            value={link ? inviteUrl(link.code) : pending ? "Gerando link…" : ""}
            className="input min-w-0 flex-1 font-mono text-sm"
            onFocus={(e) => e.currentTarget.select()}
          />
          <button type="button" className={copied ? "btn-secondary shrink-0" : "btn-primary shrink-0"} onClick={copy} disabled={!link}>
            {copied ? "Copiado!" : "Copiar"}
          </button>
        </div>
        <FormError message={error} />
        {link && (
          <p className="text-xs text-muted">
            {describeLink(link)}{" "}
            <button type="button" className="font-semibold text-accent hover:underline" onClick={() => setEditing(true)}>
              Editar link de convite.
            </button>
          </p>
        )}
      </div>
    </div>
  );
}

/** Lista de quem dá para convidar pelo app, com busca e "Convidar" em cada linha. */
function InviteFriends({ groupId }: { groupId: string }) {
  const [query, setQuery] = useState("");
  const [people, setPeople] = useState<InviteCandidate[] | null>(null);
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    const timer = setTimeout(
      async () => {
        const result = await inviteCandidatesAction(groupId, query.trim());
        setPeople(result.people ?? []);
        setError(result.error);
      },
      query ? 250 : 0,
    );
    return () => clearTimeout(timer);
  }, [groupId, query]);

  function invite(person: InviteCandidate) {
    startTransition(async () => {
      const result = await sendGroupInviteAction(groupId, person.id);
      setError(result?.error);
      if (!result?.error) setPeople((list) => list?.map((p) => (p.id === person.id ? { ...p, invited: true } : p)) ?? null);
    });
  }

  return (
    <div className="space-y-3">
      <input
        type="search"
        className="input"
        placeholder="Buscar amigos ou nome de usuário"
        aria-label="Buscar pessoas para convidar"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        autoComplete="off"
        autoCapitalize="none"
      />
      <FormError message={error} />
      {people === null ? (
        <p className="text-sm text-muted">Carregando…</p>
      ) : people.length === 0 ? (
        <p className="text-sm text-muted">
          {query.trim() ? "Ninguém para convidar com esse nome." : "Seus amigos aparecem aqui. Use a busca ou mande o link."}
        </p>
      ) : (
        <ul className="max-h-64 space-y-2 overflow-y-auto" aria-label="Pessoas para convidar">
          {people.map((p) => (
            <li key={p.id} className="flex items-center gap-3">
              <Avatar name={p.displayName} color={p.avatarColor} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">
                  {p.displayName}
                  {p.sharedGroup && <span className="ml-1 font-normal text-muted">[{p.sharedGroup}]</span>}
                </p>
                <p className="truncate text-xs text-muted">@{p.username}</p>
              </div>
              <button
                type="button"
                className={p.invited ? "btn-ghost btn-sm shrink-0" : "btn-secondary btn-sm shrink-0"}
                disabled={pending || p.invited}
                onClick={() => invite(p)}
              >
                {p.invited ? "Convidado" : "Convidar"}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function describeLink(link: InviteLinkView) {
  const expires = link.expiresAt
    ? `Seu link de convite expira em ${formatRemaining(new Date(link.expiresAt).getTime() - Date.now())}`
    : "Seu link de convite nunca expira";
  const uses = link.maxUses === null ? "" : ` e vale para ${maxUsesLabel(link.maxUses - link.uses)}`;
  return `${expires}${uses}.`;
}

function InviteSettingsForm({
  link,
  groupId,
  onCancel,
  onSaved,
}: {
  link: InviteLinkView;
  groupId: string;
  onCancel: () => void;
  onSaved: (link: InviteLinkView) => void;
}) {
  const [expiry, setExpiry] = useState<string>(link.expiry);
  const [maxUses, setMaxUses] = useState<string>(String(link.maxUses));
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  function save() {
    startTransition(async () => {
      const result = await inviteLinkAction(groupId, {
        expiry,
        maxUses: maxUses === "null" ? null : Number(maxUses),
      });
      if (result.link) onSaved(result.link);
      setError(result.error);
    });
  }

  return (
    <div className="space-y-4">
      <h3 className="font-bold">Configuração de convite do grupo</h3>
      <div>
        <label className="label" htmlFor="invite-expiry">
          Expira após
        </label>
        <select id="invite-expiry" className="input" value={expiry} onChange={(e) => setExpiry(e.target.value)}>
          {INVITE_EXPIRY.map((o) => (
            <option key={o.key} value={o.key}>
              {o.label}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className="label" htmlFor="invite-max-uses">
          Número máximo de usos
        </label>
        <select id="invite-max-uses" className="input" value={maxUses} onChange={(e) => setMaxUses(e.target.value)}>
          {INVITE_MAX_USES.map((n) => (
            <option key={String(n)} value={String(n)}>
              {maxUsesLabel(n)}
            </option>
          ))}
        </select>
      </div>
      <FormError message={error} />
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="btn-ghost" onClick={onCancel} disabled={pending}>
          Cancelar
        </button>
        <button type="button" className="btn-primary" onClick={save} disabled={pending}>
          {pending ? "Gerando…" : "Gerar um novo link"}
        </button>
      </div>
    </div>
  );
}
