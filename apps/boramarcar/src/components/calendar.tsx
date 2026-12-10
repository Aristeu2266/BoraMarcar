"use client";

import Link from "next/link";
import { type ReactNode, useEffect, useRef, useState, useTransition } from "react";
import { clearAvailabilityAction, setAvailabilityAction } from "@/app/actions/availability";
import { Avatar } from "@/components/avatar";
import { FormError } from "@/components/form-status";
import { GroupIcon } from "@/components/group-icon";
import type { DayAvailability, VisibleTo } from "@/domain/availability";
import { orderDayPeople } from "@/lib/day-people";
import { formatLongDate, formatMonth, formatTime } from "@/lib/time";

export interface CalendarProps {
  month: string;
  prevMonth: string;
  nextMonth: string;
  today: string;
  weeks: string[][];
  viewerId: string;
  availability: Record<string, DayAvailability[]>;
  events: Record<string, { id: string; title: string; arrivalTime: string }[]>;
  /** Pessoas dos grupos ligados (eu incluído): a cor do dia é a fração delas que está livre. */
  memberCount: number;
  /** Meus grupos, com o estado de ligado no calendário (docs/adr/028). */
  groups: CalendarGroup[];
}

export interface CalendarGroup {
  id: string;
  name: string;
  visible: boolean;
  photo: string | null;
}

const WEEKDAYS = ["D", "S", "T", "Q", "Q", "S", "S"];

function heatClass(count: number, max: number) {
  if (count === 0) return "";
  const ratio = count / Math.max(max, 1);
  if (ratio > 0.75) return "bg-heat-4 text-white";
  if (ratio > 0.5) return "bg-heat-3 text-white";
  if (ratio > 0.25) return "bg-heat-2";
  return "bg-heat-1";
}

/** Calendário mensal feito à mão em CSS Grid (docs/adr/006): número de livres por dia, toque abre o modal do dia. */
export function Calendar(props: CalendarProps) {
  const { month, prevMonth, nextMonth, today, weeks, viewerId, availability, events, memberCount, groups } = props;
  const [selected, setSelected] = useState<string | null>(null);
  const visibleIds = new Set(groups.filter((g) => g.visible).map((g) => g.id));
  /**
   * Marquei o dia, mas só para grupos desligados no calendário: o dia fica com borda tracejada verde,
   * a bolinha vira um anel, e eu não entro na contagem nem na cor (ninguém dos grupos ligados me vê).
   * "Todos" fica oculto só quando todos os meus grupos estão desligados.
   */
  const hiddenForMe = (p: DayAvailability) =>
    p.groupIds === null ? groups.length > 0 && visibleIds.size === 0 : !p.groupIds.some((id) => visibleIds.has(id));

  return (
    <section className="card p-3 sm:p-4" aria-label="Calendário de disponibilidade">
      <div className="mb-3 flex items-center justify-between">
        <Link href={`/?mes=${prevMonth}`} className="btn-ghost btn-sm" aria-label="Mês anterior" scroll={false}>
          ‹
        </Link>
        <h2 className="text-base font-bold">{formatMonth(month)}</h2>
        <Link href={`/?mes=${nextMonth}`} className="btn-ghost btn-sm" aria-label="Próximo mês" scroll={false}>
          ›
        </Link>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center text-xs font-semibold text-muted">
        {WEEKDAYS.map((d, i) => (
          <div key={i} className="py-1">{d}</div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {weeks.flat().map((day) => {
          const all = availability[day] ?? [];
          const myEntry = all.find((p) => p.userId === viewerId);
          const mineHidden = !!myEntry && hiddenForMe(myEntry);
          const people = mineHidden ? all.filter((p) => p.userId !== viewerId) : all;
          const dayEvents = events[day] ?? [];
          const inMonth = day.slice(0, 7) === month;
          const past = day < today;
          const mine = !!myEntry;
          const isSelected = selected === day;
          return (
            <button
              key={day}
              type="button"
              data-day={day}
              onClick={() => setSelected(isSelected ? null : day)}
              aria-pressed={isSelected}
              aria-label={`${formatLongDate(day)}: ${people.length} livre(s)${mineHidden ? ", você livre só em grupos ocultos" : ""}${dayEvents.length ? `, ${dayEvents.length} rolê(s)` : ""}`}
              className={[
                "relative flex aspect-square flex-col items-center justify-center rounded-xl text-sm transition lg:aspect-[5/4] lg:text-base",
                inMonth ? "" : "opacity-35",
                past ? "opacity-45" : "",
                heatClass(people.length, memberCount) || (mineHidden ? "bg-ok-soft/50" : "bg-surface-2/60"),
                mineHidden ? "border-2 border-dashed border-ok/70" : "",
                isSelected ? "ring-2 ring-accent ring-offset-2 ring-offset-surface" : "",
                day === today ? "font-black outline-2 -outline-offset-2 outline-text/70" : "font-medium",
              ].join(" ")}
            >
              <span className="leading-none">{Number(day.slice(8))}</span>
              {people.length > 0 && <FreeCount n={people.length} className="mt-1" />}
              {mine && (
                <span
                  className={`absolute right-1 top-1 h-2 w-2 rounded-full ${mineHidden ? "border-[1.5px] border-ok" : "bg-ok"}`}
                  aria-hidden
                />
              )}
              {dayEvents.length > 0 && (
                <span className="absolute -left-1 -top-1.5 z-10 text-base leading-none drop-shadow sm:text-lg" aria-hidden>🎉</span>
              )}
            </button>
          );
        })}
      </div>
      <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted">
        <span className="inline-flex items-center gap-1.5"><FreeCount n={3} /> quantos estão livres</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-ok" /> você marcou</span>
        {groups.some((g) => !g.visible) && (
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3.5 w-3.5 rounded-[5px] border-2 border-dashed border-ok/70 bg-ok-soft/50" /> livre só em grupos ocultos
          </span>
        )}
        <span className="inline-flex items-center gap-1.5"><span className="text-base leading-none">🎉</span> tem rolê</span>
      </p>

      {selected && (
        <DayModal
          key={selected}
          day={selected}
          today={today}
          viewerId={viewerId}
          people={availability[selected] ?? []}
          events={events[selected] ?? []}
          groups={groups}
          onClose={() => setSelected(null)}
        />
      )}
    </section>
  );
}

/**
 * Modal do dia: quem está livre e os botões "Estou livre" e "Marcar rolê".
 * Usa <dialog> nativo (foco preso, Esc fecha, fundo escurecido) como o pop-up de avisos.
 */
function DayModal({
  day,
  today,
  viewerId,
  people,
  events,
  groups,
  onClose,
}: {
  day: string;
  today: string;
  viewerId: string;
  people: DayAvailability[];
  events: { id: string; title: string; arrivalTime: string }[];
  groups: CalendarGroup[];
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const ordered = orderDayPeople(people, viewerId);
  const mine = ordered.mine;
  const [editing, setEditing] = useState(false);
  const [mode, setMode] = useState<"all" | "from">(mine?.availableFrom ? "from" : "all");
  const [from, setFrom] = useState(mine?.availableFrom ?? "18:00");
  const [visibleTo, setVisibleTo] = useState<VisibleTo>(() => initialVisibleTo(mine, groups));
  const groupById = new Map(groups.map((g) => [g.id, g]));
  // Com um grupo só, os ícones nas linhas não dizem nada.
  const showGroupIcons = groups.length > 1;
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const past = day < today;

  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);

  function save() {
    startTransition(async () => {
      const result = await setAvailabilityAction(day, mode === "all" ? null : from, visibleTo);
      setError(result?.error);
      if (!result?.error) setEditing(false);
    });
  }
  function clear() {
    startTransition(async () => {
      const result = await clearAvailabilityAction(day);
      setError(result?.error);
      if (!result?.error) setEditing(false);
    });
  }

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onClick={(e) => {
        // Clique no fundo escurecido (fora do conteúdo) fecha.
        if (e.target === dialogRef.current) dialogRef.current.close();
      }}
      aria-labelledby="day-modal-title"
      className="m-auto w-[min(92vw,28rem)] rounded-3xl border border-border bg-surface p-0 text-text shadow-2xl backdrop:bg-black/60 backdrop:backdrop-blur-sm"
    >
      <div className="flex max-h-[85dvh] flex-col">
        <header className="flex items-start justify-between gap-2 border-b border-border px-5 pb-3 pt-5">
          <div>
            <h2 id="day-modal-title" className="text-xl font-black tracking-tight">{formatLongDate(day)}</h2>
            <p className="text-sm text-muted">
              {people.length === 0 ? "Ninguém marcou ainda" : `${people.length} ${people.length > 1 ? "pessoas livres" : "pessoa livre"}`}
            </p>
          </div>
          <button onClick={() => dialogRef.current?.close()} className="btn-ghost btn-sm -mr-2 -mt-1 text-base" aria-label="Fechar">
            ✕
          </button>
        </header>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {events.length > 0 && (
            <ul className="space-y-2">
              {events.map((e) => (
                <li key={e.id}>
                  <Link
                    href={`/roles/${e.id}`}
                    className="flex items-center gap-2 rounded-xl bg-accent-soft px-3 py-2 text-sm font-semibold text-accent-strong hover:underline"
                  >
                    <span className="text-lg leading-none" aria-hidden>🎉</span> {e.title} · {formatTime(e.arrivalTime)}
                  </Link>
                </li>
              ))}
            </ul>
          )}

          {people.length > 0 ? (
            <ul className="space-y-3">
              {ordered.mine && (
                <PersonRow person={ordered.mine} you groups={showGroupIcons ? groupById : undefined}>
                  {!past && (
                    <button onClick={clear} disabled={pending} className="btn-danger btn-sm ml-auto shrink-0">
                      Desmarcar
                    </button>
                  )}
                </PersonRow>
              )}
              {ordered.others.map((p) => (
                <PersonRow key={p.userId} person={p} groups={showGroupIcons ? groupById : undefined} />
              ))}
            </ul>
          ) : (
            <p className="py-4 text-center text-sm text-muted">Seja a primeira pessoa a marcar esse dia.</p>
          )}
        </div>

        <footer className="space-y-3 border-t border-border px-5 pb-5 pt-4">
          {!editing && <FormError message={error} />}
          {past ? (
            <p className="text-center text-sm text-muted">Esse dia já passou.</p>
          ) : editing ? (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-1 rounded-xl bg-surface-2 p-1" role="radiogroup" aria-label="Quando você está livre">
                {(["all", "from"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    role="radio"
                    aria-checked={mode === m}
                    onClick={() => setMode(m)}
                    className={`btn-sm rounded-lg font-semibold ${mode === m ? "bg-surface text-text shadow-sm" : "text-muted"}`}
                  >
                    {m === "all" ? "O dia todo" : "A partir das"}
                  </button>
                ))}
              </div>
              {mode === "from" && (
                <input
                  type="time"
                  value={from}
                  onChange={(e) => setFrom(e.target.value)}
                  className="input"
                  aria-label="Horário a partir do qual está livre"
                />
              )}
              {groups.length > 0 && <VisibleToPicker groups={groups} value={visibleTo} onChange={setVisibleTo} />}
              <FormError message={error} />
              <div className="flex gap-2">
                <button onClick={save} disabled={pending} className="btn-primary flex-1">
                  {pending ? "Salvando…" : "Confirmar"}
                </button>
                <button onClick={() => setEditing(false)} disabled={pending} className="btn-ghost">
                  Voltar
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <button onClick={() => setEditing(true)} className={mine ? "btn-secondary" : "btn-primary"}>
                {mine ? "Mudar horário" : "Estou livre"}
              </button>
              <Link href={`/roles/novo?data=${day}`} className="btn-secondary">
                Marcar rolê
              </Link>
            </div>
          )}
        </footer>
      </div>
    </dialog>
  );
}

/**
 * "Visível para" começa com o que já salvei nesse dia. Num dia novo, começa com os grupos ligados
 * no calendário; com todos ligados (ou nenhum), começa em "Todos". Não lembra a última escolha.
 */
function initialVisibleTo(mine: DayAvailability | undefined, groups: CalendarGroup[]): VisibleTo {
  if (mine) return mine.groupIds ?? "all";
  const on = groups.filter((g) => g.visible).map((g) => g.id);
  return on.length === 0 || on.length === groups.length ? "all" : on;
}

/** Multi-select de grupos em chips: "Todos" ou uma lista; desmarcar o último grupo volta para "Todos". */
function VisibleToPicker({ groups, value, onChange }: { groups: CalendarGroup[]; value: VisibleTo; onChange: (v: VisibleTo) => void }) {
  const all = value === "all";
  function toggle(id: string) {
    if (value === "all") return onChange([id]);
    const next = value.includes(id) ? value.filter((g) => g !== id) : [...value, id];
    onChange(next.length === 0 ? "all" : next);
  }
  const chip = (on: boolean) =>
    `inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm font-semibold transition ${
      on ? "border-accent bg-accent-soft text-accent-strong" : "border-border text-muted hover:bg-surface-2"
    }`;
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-semibold">Visível para</legend>
      <div className="flex flex-wrap gap-2">
        <button type="button" role="checkbox" aria-checked={all} onClick={() => onChange("all")} className={chip(all)}>
          Todos
        </button>
        {groups.map((g) => {
          const on = !all && value.includes(g.id);
          return (
            <button key={g.id} type="button" role="checkbox" aria-checked={on} onClick={() => toggle(g.id)} className={chip(on)}>
              <GroupIcon id={g.id} name={g.name} photo={g.photo} size="xs" />
              {g.name}
            </button>
          );
        })}
      </div>
      {all && <p className="text-xs text-muted">Todos os seus grupos, inclusive os que você entrar depois.</p>}
    </fieldset>
  );
}

/**
 * Linha de uma pessoa livre no modal do dia; children ficam à direita (o "Desmarcar" na sua linha).
 * Com groups, mostra os ícones dos grupos em que vejo a pessoa (na minha linha, para quem deixei visível).
 */
function PersonRow({
  person,
  you = false,
  groups,
  children,
}: {
  person: DayAvailability;
  you?: boolean;
  groups?: Map<string, CalendarGroup>;
  children?: ReactNode;
}) {
  const icons = (person.groupIds ?? []).flatMap((id) => groups?.get(id) ?? []);
  return (
    <li className="flex items-center gap-3">
      <Avatar name={person.displayName} color={person.avatarColor} size="md" />
      <div className="min-w-0">
        <p className="truncate font-semibold">
          {person.displayName}
          {you && <span className="font-normal text-muted"> (você)</span>}
        </p>
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
          {person.availableFrom ? `a partir das ${formatTime(person.availableFrom)}` : "o dia todo"}
          {groups && you && person.groupIds === null && <span>· todos os grupos</span>}
          {groups && icons.length > 0 && (
            <span className="inline-flex items-center gap-1" title={icons.map((g) => g.name).join(", ")}>
              {icons.map((g) => (
                <GroupIcon key={g.id} id={g.id} name={g.name} photo={g.photo} size="xs" />
              ))}
              <span className="sr-only">{icons.map((g) => g.name).join(", ")}</span>
            </span>
          )}
        </p>
      </div>
      {children}
    </li>
  );
}

/** Bolinha escura com o número de pessoas livres no dia. */
function FreeCount({ n, className = "" }: { n: number; className?: string }) {
  return (
    <span className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-badge px-1 text-[11px] font-bold leading-none text-white ring-1 ring-badge-ring sm:h-6 sm:min-w-6 sm:text-xs ${className}`}>
      {n}
    </span>
  );
}
