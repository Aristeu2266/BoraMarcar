"use client";

import { useState } from "react";
import { changeDirectlyAction, proposeAction, updateDetailsAction } from "@/app/actions/events";
import { FormError, FormOk } from "@/components/form-status";
import { SubmitButton } from "@/components/submit-button";
import { useFormAction } from "@/hooks/use-form-action";

interface Props {
  eventId: string;
  title: string;
  description: string;
  arrivalTime: string;
  place: string;
  isCreator: boolean;
  attending: boolean;
  attendeeCount: number;
}

/** Tudo o que muda um rolê: nome e descrição (criador), mudança direta (criador sozinho) ou proposta (presentes). */
export function EditPanel(props: Props) {
  const { isCreator, attending, attendeeCount } = props;
  const canDirect = isCreator && attendeeCount === 1;
  const canPropose = attending && attendeeCount > 1;
  if (!isCreator && !canPropose) return null;

  return (
    <section className="card space-y-1">
      {isCreator && (
        <Disclosure title="✏️ Editar nome e descrição">
          <DetailsForm {...props} />
        </Disclosure>
      )}
      {canDirect && (
        <Disclosure title="🕒 Mudar horário ou local">
          <DirectForm {...props} />
        </Disclosure>
      )}
      {canPropose && (
        <Disclosure title="🗳️ Propor mudança de horário ou local" defaultOpen={false}>
          <ProposeForm {...props} />
        </Disclosure>
      )}
    </section>
  );
}

function Disclosure({ title, children, defaultOpen = false }: { title: string; children: React.ReactNode; defaultOpen?: boolean }) {
  return (
    <details open={defaultOpen} className="group rounded-xl [&_summary::-webkit-details-marker]:hidden">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between rounded-xl px-1 text-sm font-semibold">
        {title}
        <span className="text-muted transition group-open:rotate-180">⌄</span>
      </summary>
      <div className="px-1 pb-3 pt-1">{children}</div>
    </details>
  );
}

function DetailsForm({ eventId, title, description }: Props) {
  const { state, pending, formProps } = useFormAction(updateDetailsAction.bind(null, eventId));
  return (
    <form {...formProps} className="space-y-3">
      <div>
        <label className="label" htmlFor="title">Nome</label>
        <input id="title" name="title" className="input" defaultValue={title} maxLength={80} required />
      </div>
      <div>
        <label className="label" htmlFor="description">Descrição</label>
        <textarea id="description" name="description" className="input min-h-24 py-2" defaultValue={description} maxLength={2000} />
      </div>
      <FormError message={state?.error} />
      <FormOk message={state?.message} />
      <SubmitButton pending={pending} className="btn-primary w-full">Salvar</SubmitButton>
    </form>
  );
}

function DirectForm({ eventId, arrivalTime, place }: Props) {
  const { state, pending, formProps } = useFormAction(changeDirectlyAction.bind(null, eventId));
  return (
    <form {...formProps} className="space-y-3">
      <p className="text-xs text-muted">Só você confirmou até agora, então dá para mudar direto, sem votação.</p>
      <div className="grid grid-cols-[7rem_1fr] gap-3">
        <div>
          <label className="label" htmlFor="direct-time">Chegada</label>
          <input id="direct-time" name="arrivalTime" type="time" className="input" defaultValue={arrivalTime} required />
        </div>
        <div>
          <label className="label" htmlFor="direct-place">Local</label>
          <input id="direct-place" name="place" className="input" defaultValue={place} maxLength={200} required />
        </div>
      </div>
      <FormError message={state?.error} />
      <FormOk message={state?.message} />
      <SubmitButton pending={pending} className="btn-primary w-full">Salvar</SubmitButton>
    </form>
  );
}

function ProposeForm({ eventId, arrivalTime }: Props) {
  const [field, setField] = useState<"time" | "place">("time");
  const { state, pending, formProps } = useFormAction(proposeAction.bind(null, eventId), { resetOnOk: true });
  return (
    <form {...formProps} className="space-y-3">
      <input type="hidden" name="field" value={field} />
      <div className="grid grid-cols-2 gap-1 rounded-xl bg-surface-2 p-1" role="tablist">
        {(["time", "place"] as const).map((f) => (
          <button
            key={f}
            type="button"
            role="tab"
            aria-selected={field === f}
            onClick={() => setField(f)}
            className={`btn-sm rounded-lg font-semibold ${field === f ? "bg-surface shadow-sm" : "text-muted"}`}
          >
            {f === "time" ? "Horário" : "Local"}
          </button>
        ))}
      </div>
      {field === "time" ? (
        <div>
          <label className="label" htmlFor="propose-time">Novo horário de chegada</label>
          <input id="propose-time" name="time" type="time" className="input" defaultValue={arrivalTime} required />
          <p className="mt-1 text-xs text-muted">Muda sozinho quando mais da metade de quem vai votar a favor.</p>
        </div>
      ) : (
        <div>
          <label className="label" htmlFor="propose-place">Novo local</label>
          <input id="propose-place" name="place" className="input" maxLength={200} required />
          <p className="mt-1 text-xs text-muted">Todo mundo pode apoiar; quem criou o rolê bate o martelo.</p>
        </div>
      )}
      <FormError message={state?.error} />
      <FormOk message={state?.message} />
      <SubmitButton pending={pending} className="btn-primary w-full">Abrir proposta</SubmitButton>
    </form>
  );
}
