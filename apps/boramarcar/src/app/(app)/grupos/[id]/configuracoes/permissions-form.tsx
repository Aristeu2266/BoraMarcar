"use client";

import { useState } from "react";
import { updatePermissionsAction } from "@/app/actions/groups";
import { Avatar } from "@/components/avatar";
import { FormError, FormOk } from "@/components/form-status";
import { SubmitButton } from "@/components/submit-button";
import { useFormAction } from "@/hooks/use-form-action";

type Policy = "anyone" | "selected" | "owner";
interface Member {
  id: string;
  displayName: string;
  avatarColor: string;
  isOwner: boolean;
  grants: ("create_event" | "create_invite")[];
}

export const POLICY_LABEL: Record<Policy, string> = { anyone: "Qualquer um", selected: "Apenas selecionados", owner: "Apenas eu" };

/** "Quem pode criar um rolê" e "Quem pode criar um convite" (só o dono), com a lista de escolhidos. */
export function PermissionsForm({
  groupId,
  createEventPolicy,
  createInvitePolicy,
  members,
}: {
  groupId: string;
  createEventPolicy: Policy;
  createInvitePolicy: Policy;
  members: Member[];
}) {
  const { state, pending, formProps } = useFormAction(updatePermissionsAction.bind(null, groupId));
  return (
    <form {...formProps} className="space-y-5">
      <PolicyField
        name="createEventPolicy"
        granteesName="eventGrantees"
        legend="Quem pode criar um rolê"
        initial={createEventPolicy}
        members={members}
        permission="create_event"
      />
      <PolicyField
        name="createInvitePolicy"
        granteesName="inviteGrantees"
        legend="Quem pode criar um convite"
        initial={createInvitePolicy}
        members={members}
        permission="create_invite"
      />
      <FormError message={state?.error} />
      <FormOk message={state?.message} />
      <SubmitButton pending={pending} className="btn-primary w-full" pendingText="Salvando…">
        Salvar permissões
      </SubmitButton>
    </form>
  );
}

function PolicyField({
  name,
  granteesName,
  legend,
  initial,
  members,
  permission,
}: {
  name: string;
  granteesName: string;
  legend: string;
  initial: Policy;
  members: Member[];
  permission: "create_event" | "create_invite";
}) {
  const [policy, setPolicy] = useState<Policy>(initial);
  const others = members.filter((m) => !m.isOwner);
  return (
    <fieldset className="space-y-2">
      <legend className="font-semibold">{legend}</legend>
      <div className="grid grid-cols-3 gap-1 rounded-xl bg-surface-2 p-1">
        {(["anyone", "selected", "owner"] as const).map((p) => (
          <label
            key={p}
            className={`btn-sm cursor-pointer rounded-lg text-center font-semibold has-focus-visible:ring-2 has-focus-visible:ring-accent ${policy === p ? "bg-surface text-text shadow-sm" : "text-muted"}`}
          >
            <input type="radio" name={name} value={p} checked={policy === p} onChange={() => setPolicy(p)} className="sr-only" />
            {POLICY_LABEL[p]}
          </label>
        ))}
      </div>
      {/* A lista fica no formulário mesmo escondida, para não se perder ao trocar de modo e voltar. */}
      <div className={policy === "selected" ? "space-y-2" : "hidden"}>
        {others.length === 0 ? (
          <p className="text-sm text-muted">Ainda não há outros membros para escolher.</p>
        ) : (
          <ul className="space-y-2">
            {others.map((m) => (
              <li key={m.id}>
                <label className="flex cursor-pointer items-center gap-3">
                  <input type="checkbox" name={granteesName} value={m.id} defaultChecked={m.grants.includes(permission)} className="h-4 w-4" />
                  <Avatar name={m.displayName} color={m.avatarColor} size="sm" />
                  <span className="truncate text-sm font-semibold">{m.displayName}</span>
                </label>
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs text-muted">Você, como dono, sempre pode.</p>
      </div>
    </fieldset>
  );
}
