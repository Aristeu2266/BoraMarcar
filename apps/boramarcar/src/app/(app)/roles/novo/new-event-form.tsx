"use client";

import { createEventAction } from "@/app/actions/events";
import { FormError } from "@/components/form-status";
import { SubmitButton } from "@/components/submit-button";
import { useFormAction } from "@/hooks/use-form-action";

export function NewEventForm({
  defaultDate,
  today,
  groups,
  defaultGroup,
}: {
  defaultDate: string;
  today: string;
  groups: { id: string; name: string }[];
  defaultGroup: string;
}) {
  const { state, pending, formProps } = useFormAction(createEventAction);
  return (
    <form {...formProps} className="card space-y-4">
      <div>
        <label className="label" htmlFor="groupId">Grupo</label>
        <select id="groupId" name="groupId" className="input" defaultValue={defaultGroup} required>
          <option value="" disabled>Escolha o grupo</option>
          {groups.map((g) => (
            <option key={g.id} value={g.id}>{g.name}</option>
          ))}
        </select>
        <p className="mt-1 text-xs text-muted">Só quem é do grupo vê o rolê.</p>
      </div>
      <div>
        <label className="label" htmlFor="title">Nome do rolê</label>
        <input id="title" name="title" className="input" maxLength={80} placeholder="Ex.: Churrasco na laje" required />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label" htmlFor="date">Data</label>
          <input id="date" name="date" type="date" className="input" min={today} defaultValue={defaultDate} required />
        </div>
        <div>
          <label className="label" htmlFor="arrivalTime">Chegada</label>
          <input id="arrivalTime" name="arrivalTime" type="time" className="input" defaultValue="19:00" required />
        </div>
      </div>
      <div>
        <label className="label" htmlFor="place">Local</label>
        <input id="place" name="place" className="input" maxLength={200} placeholder="Ex.: Bar do Zé, centro" required />
      </div>
      <div>
        <label className="label" htmlFor="description">Descrição <span className="font-normal text-muted">(opcional)</span></label>
        <textarea id="description" name="description" className="input min-h-24 py-2" maxLength={2000} placeholder="O que levar, quanto custa, link do mapa…" />
      </div>
      <p className="text-xs text-muted">Data, horário e local podem mudar depois: quem vai propõe e vota.</p>
      <FormError message={state?.error} />
      <SubmitButton pending={pending} className="btn-primary w-full" pendingText="Criando…">Criar rolê</SubmitButton>
    </form>
  );
}
