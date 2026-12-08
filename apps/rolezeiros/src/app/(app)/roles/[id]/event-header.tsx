"use client";

import { useEffect, useState } from "react";
import { changeDirectlyAction, proposeAction, updateDetailsAction } from "@/app/actions/events";
import { FormError, FormOk } from "@/components/form-status";
import { SubmitButton } from "@/components/submit-button";
import { useFormAction } from "@/hooks/use-form-action";
import { formatLongDate, formatShortDate, formatTime } from "@/lib/time";

interface Props {
  eventId: string;
  title: string;
  description: string;
  date: string;
  arrivalTime: string;
  place: string;
  today: string;
  started: boolean;
  isCreator: boolean;
  attending: boolean;
  attendeeCount: number;
}

type Menu = "date" | "time" | "place" | "details";

/**
 * Cabeçalho do rolê: dia (esquerda), horário (direita) e local (embaixo) são botões que abrem,
 * logo abaixo, o submenu para mudar aquele dado. Quem é o criador sozinho no rolê salva direto;
 * quem está presente com mais gente abre uma proposta. Quem não pode mexer vê só a informação.
 */
export function EventHeader(props: Props) {
  const { title, description, date, arrivalTime, place, started, isCreator, attending, attendeeCount } = props;
  const [open, setOpen] = useState<Menu | null>(null);
  const direct = isCreator && attendeeCount === 1;
  const canChange = !started && (direct || (attending && attendeeCount > 1));
  const toggle = (menu: Menu) => setOpen((current) => (current === menu ? null : menu));

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(null);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  const menu = (which: Menu) =>
    open === which && (
      <Submenu align={which === "time" ? "right" : "left"} onClose={() => setOpen(null)}>
        {which === "details" ? <DetailsForm {...props} /> : <ChangeForm {...props} kind={which} direct={direct} />}
      </Submenu>
    );

  return (
    <section className="space-y-3">
      <div className="flex items-start justify-between gap-3">
        <h1 className="min-w-0 break-words text-3xl font-black leading-tight tracking-tight">{title}</h1>
        {isCreator && !started && (
          <button
            type="button"
            onClick={() => toggle("details")}
            aria-expanded={open === "details"}
            className="btn-ghost btn-sm mt-1 shrink-0"
          >
            ✏️ Editar
          </button>
        )}
      </div>
      {menu("details")}

      <div className="flex items-start justify-between gap-2">
        <InfoButton icon="📅" label="Data" interactive={canChange} active={open === "date"} onClick={() => toggle("date")}>
          <span className="sm:hidden">{formatShortDate(date)}</span>
          <span className="hidden sm:inline">{formatLongDate(date)}</span>
        </InfoButton>
        <InfoButton icon="🕒" label="Horário de chegada" interactive={canChange} active={open === "time"} onClick={() => toggle("time")}>
          Chegada às {formatTime(arrivalTime)}
        </InfoButton>
      </div>
      {menu("date")}
      {menu("time")}

      <InfoButton icon="📍" label="Local" interactive={canChange} active={open === "place"} onClick={() => toggle("place")}>
        <span className="break-words">{place}</span>
      </InfoButton>
      {menu("place")}

      {description && <p className="whitespace-pre-wrap break-words text-sm text-muted">{description}</p>}
    </section>
  );
}

function InfoButton({
  icon,
  label,
  interactive,
  active,
  onClick,
  children,
}: {
  icon: string;
  label: string;
  interactive: boolean;
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  const base = "inline-flex min-h-11 max-w-full items-center gap-2 rounded-xl border px-3 py-2 text-left text-sm font-semibold";
  const content = (
    <>
      <span aria-label={label} role="img">{icon}</span>
      <span className="min-w-0">{children}</span>
    </>
  );
  if (!interactive) return <div className={`${base} border-border bg-surface`}>{content}</div>;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={active}
      className={`${base} transition active:scale-[0.98] ${
        active ? "border-accent bg-accent-soft text-accent-strong" : "border-border bg-surface hover:border-accent/60 hover:bg-surface-2"
      }`}
    >
      {content}
      <span className={`text-xs text-muted transition ${active ? "rotate-180" : ""}`} aria-hidden>⌄</span>
    </button>
  );
}

function Submenu({ align, onClose, children }: { align: "left" | "right"; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="relative rounded-2xl border border-accent/40 bg-surface p-4 shadow-lg">
      {/* Setinha apontando para o botão que abriu o submenu. */}
      <span
        aria-hidden
        className={`absolute -top-2 h-4 w-4 rotate-45 border-l border-t border-accent/40 bg-surface ${align === "right" ? "right-8" : "left-8"}`}
      />
      <button type="button" onClick={onClose} className="btn-ghost btn-sm absolute right-2 top-2" aria-label="Fechar">
        ✕
      </button>
      {children}
    </div>
  );
}

const HELP = {
  date: "Quem criou o rolê vê os apoios e bate o martelo.",
  time: "Muda sozinho quando mais da metade de quem vai votar a favor.",
  place: "Todo mundo pode apoiar; quem criou o rolê bate o martelo.",
};

function ChangeForm({
  eventId,
  date,
  arrivalTime,
  place,
  today,
  kind,
  direct,
}: Props & { kind: "date" | "time" | "place"; direct: boolean }) {
  const action = direct ? changeDirectlyAction.bind(null, eventId) : proposeAction.bind(null, eventId);
  const { state, pending, formProps } = useFormAction(action, { resetOnOk: !direct });
  const title = { date: "Mudar a data", time: "Mudar o horário", place: "Mudar o local" }[kind];

  return (
    <form {...formProps} className="space-y-3">
      <input type="hidden" name="field" value={kind} />
      <p className="pr-8 font-bold">{direct ? title : `Propor: ${title.toLowerCase()}`}</p>
      {kind === "date" && (
        <div className="grid grid-cols-[1fr_8rem] gap-3">
          <div>
            <label className="label" htmlFor="change-date">Nova data</label>
            <input id="change-date" name="date" type="date" className="input" min={today} defaultValue={date} required />
          </div>
          <div>
            <label className="label" htmlFor="change-date-time">Chegada</label>
            <input id="change-date-time" name="arrivalTime" type="time" className="input" defaultValue={arrivalTime} required />
          </div>
        </div>
      )}
      {kind === "time" && (
        <div>
          <label className="label" htmlFor="change-time">Novo horário de chegada</label>
          <input id="change-time" name="arrivalTime" type="time" className="input" defaultValue={arrivalTime} required />
        </div>
      )}
      {kind === "place" && (
        <div>
          <label className="label" htmlFor="change-place">Novo local</label>
          <input id="change-place" name="place" className="input" maxLength={200} defaultValue={direct ? place : ""} required />
        </div>
      )}
      {kind === "date" && <p className="text-xs text-muted">Dá para mudar o horário junto, se quiser.</p>}
      {!direct && <p className="text-xs text-muted">{HELP[kind]}</p>}
      <FormError message={state?.error} />
      <FormOk message={state?.message} />
      <SubmitButton pending={pending} className="btn-primary w-full">
        {direct ? "Salvar" : "Propor"}
      </SubmitButton>
    </form>
  );
}

function DetailsForm({ eventId, title, description }: Props) {
  const { state, pending, formProps } = useFormAction(updateDetailsAction.bind(null, eventId));
  return (
    <form {...formProps} className="space-y-3">
      <p className="pr-8 font-bold">Editar nome e descrição</p>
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
