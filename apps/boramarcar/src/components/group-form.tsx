"use client";

import { createGroupAction, updateGroupAction } from "@/app/actions/groups";
import { FormError, FormOk } from "@/components/form-status";
import { SubmitButton } from "@/components/submit-button";
import { useFormAction } from "@/hooks/use-form-action";

/** Formulário de criar ou editar grupo (nome e descrição). */
export function GroupForm({ group }: { group?: { id: string; name: string; description: string } }) {
  const action = group ? updateGroupAction.bind(null, group.id) : createGroupAction;
  const { state, pending, formProps } = useFormAction(action);
  return (
    <form {...formProps} className="space-y-4">
      <div>
        <label className="label" htmlFor="group-name">Nome do grupo</label>
        <input id="group-name" name="name" className="input" maxLength={50} defaultValue={group?.name} placeholder="Ex.: Amigos da faculdade" required />
      </div>
      <div>
        <label className="label" htmlFor="group-description">Descrição <span className="font-normal text-muted">(opcional)</span></label>
        <textarea
          id="group-description"
          name="description"
          className="input min-h-20 py-2"
          maxLength={300}
          defaultValue={group?.description}
          placeholder="Do que é o grupo?"
        />
      </div>
      <FormError message={state?.error} />
      <FormOk message={state?.message} />
      <SubmitButton pending={pending} className="btn-primary w-full" pendingText="Salvando…">
        {group ? "Salvar" : "Criar grupo"}
      </SubmitButton>
    </form>
  );
}
