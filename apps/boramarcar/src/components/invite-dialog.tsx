"use client";

import { useEffect, useState, useTransition } from "react";
import { inviteLinkAction, type InviteLinkView } from "@/app/actions/invites";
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
 * em "Editar link de convite", as opções "Expira após" e "Número máximo de usos". Convidar amigos
 * pelo app chega junto com as amizades.
 */
export function InviteButton({ groupId, groupName }: { groupId: string; groupName: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn-primary btn-sm shrink-0" onClick={() => setOpen(true)}>
        Convidar
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={`Convidar amigos para ${groupName}`}>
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
    <div className="space-y-3">
      <label className="label" htmlFor="invite-link">Envie este link de convite para a galera</label>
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
      const result = await inviteLinkAction(groupId, { expiry, maxUses: maxUses === "null" ? null : Number(maxUses) });
      if (result.link) onSaved(result.link);
      setError(result.error);
    });
  }

  return (
    <div className="space-y-4">
      <h3 className="font-bold">Configuração de convite do grupo</h3>
      <div>
        <label className="label" htmlFor="invite-expiry">Expira após</label>
        <select id="invite-expiry" className="input" value={expiry} onChange={(e) => setExpiry(e.target.value)}>
          {INVITE_EXPIRY.map((o) => (
            <option key={o.key} value={o.key}>{o.label}</option>
          ))}
        </select>
      </div>
      <div>
        <label className="label" htmlFor="invite-max-uses">Número máximo de usos</label>
        <select id="invite-max-uses" className="input" value={maxUses} onChange={(e) => setMaxUses(e.target.value)}>
          {INVITE_MAX_USES.map((n) => (
            <option key={String(n)} value={String(n)}>{maxUsesLabel(n)}</option>
          ))}
        </select>
      </div>
      <FormError message={error} />
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="btn-ghost" onClick={onCancel} disabled={pending}>Cancelar</button>
        <button type="button" className="btn-primary" onClick={save} disabled={pending}>
          {pending ? "Gerando…" : "Gerar um novo link"}
        </button>
      </div>
    </div>
  );
}
