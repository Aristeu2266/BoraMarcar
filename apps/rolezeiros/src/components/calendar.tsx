"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { clearAvailabilityAction, setAvailabilityAction } from "@/app/actions/availability";
import { Avatar } from "@/components/avatar";
import { FormError } from "@/components/form-status";
import type { DayAvailability } from "@/domain/availability";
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
  /** Membros aprovados: a cor do dia é a fração deles que está livre. */
  memberCount: number;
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

/** Calendário mensal feito à mão em CSS Grid (docs/adr/006): número de livres por dia, toque mostra os nomes. */
export function Calendar(props: CalendarProps) {
  const { month, prevMonth, nextMonth, today, weeks, viewerId, availability, events, memberCount } = props;
  const [selected, setSelected] = useState<string | null>(null);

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
          const people = availability[day] ?? [];
          const dayEvents = events[day] ?? [];
          const inMonth = day.slice(0, 7) === month;
          const past = day < today;
          const mine = people.some((p) => p.userId === viewerId);
          const isSelected = selected === day;
          return (
            <button
              key={day}
              type="button"
              onClick={() => setSelected(isSelected ? null : day)}
              aria-pressed={isSelected}
              aria-label={`${formatLongDate(day)}: ${people.length} livre(s)${dayEvents.length ? `, ${dayEvents.length} rolê(s)` : ""}`}
              className={[
                "relative flex aspect-square flex-col items-center justify-center rounded-xl text-sm transition",
                inMonth ? "" : "opacity-35",
                past ? "opacity-45" : "",
                heatClass(people.length, memberCount) || "bg-surface-2/60",
                isSelected ? "ring-2 ring-accent ring-offset-2 ring-offset-surface" : "",
                day === today ? "font-black underline decoration-2 underline-offset-4" : "font-medium",
              ].join(" ")}
            >
              <span className="leading-none">{Number(day.slice(8))}</span>
              {people.length > 0 && <FreeCount n={people.length} className="mt-1" />}
              {mine && <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-ok" aria-hidden />}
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
        <span className="inline-flex items-center gap-1.5"><span className="text-base leading-none">🎉</span> tem rolê</span>
      </p>

      {selected && (
        <DayPanel
          key={selected}
          day={selected}
          today={today}
          viewerId={viewerId}
          people={availability[selected] ?? []}
          events={events[selected] ?? []}
          onClose={() => setSelected(null)}
        />
      )}
    </section>
  );
}

function DayPanel({
  day,
  today,
  viewerId,
  people,
  events,
  onClose,
}: {
  day: string;
  today: string;
  viewerId: string;
  people: DayAvailability[];
  events: { id: string; title: string; arrivalTime: string }[];
  onClose: () => void;
}) {
  const mine = people.find((p) => p.userId === viewerId);
  const [mode, setMode] = useState<"all" | "from">(mine?.availableFrom ? "from" : "all");
  const [from, setFrom] = useState(mine?.availableFrom ?? "18:00");
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const past = day < today;

  function save() {
    startTransition(async () => {
      const result = await setAvailabilityAction(day, mode === "all" ? null : from);
      setError(result?.error);
    });
  }
  function clear() {
    startTransition(async () => {
      const result = await clearAvailabilityAction(day);
      setError(result?.error);
    });
  }

  return (
    <div className="mt-4 rounded-2xl border border-border bg-bg p-4" aria-live="polite">
      <div className="flex items-start justify-between gap-2">
        <h3 className="font-bold">{formatLongDate(day)}</h3>
        <button onClick={onClose} className="btn-ghost btn-sm -mr-2 -mt-1" aria-label="Fechar">✕</button>
      </div>

      {events.length > 0 && (
        <ul className="mt-2 space-y-1">
          {events.map((e) => (
            <li key={e.id}>
              <Link href={`/roles/${e.id}`} className="text-sm font-semibold text-accent hover:underline">
                🎉 {e.title} · {formatTime(e.arrivalTime)}
              </Link>
            </li>
          ))}
        </ul>
      )}

      <h4 className="mt-3 text-xs font-semibold uppercase tracking-wide text-muted">
        {people.length === 0 ? "Ninguém marcou ainda" : `${people.length} livre${people.length > 1 ? "s" : ""}`}
      </h4>
      <ul className="mt-2 space-y-2">
        {people.map((p) => (
          <li key={p.userId} className="flex items-center gap-2 text-sm">
            <Avatar name={p.displayName} color={p.avatarColor} size="xs" />
            <span className="font-medium">{p.displayName}</span>
            <span className="text-muted">{p.availableFrom ? `a partir das ${formatTime(p.availableFrom)}` : "o dia todo"}</span>
          </li>
        ))}
      </ul>

      {!past && (
        <div className="mt-4 space-y-3 border-t border-border pt-4">
          <p className="text-sm font-semibold">{mine ? "Você está livre nesse dia" : "Está livre nesse dia?"}</p>
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-2 text-sm">
              <input type="radio" name="mode" checked={mode === "all"} onChange={() => setMode("all")} className="accent-[var(--accent)]" />
              O dia todo
            </label>
            <label className="inline-flex items-center gap-2 text-sm">
              <input type="radio" name="mode" checked={mode === "from"} onChange={() => setMode("from")} className="accent-[var(--accent)]" />
              A partir das
            </label>
            <input
              type="time"
              value={from}
              onChange={(e) => {
                setFrom(e.target.value);
                setMode("from");
              }}
              className="input w-28"
              aria-label="Horário a partir do qual está livre"
            />
          </div>
          <FormError message={error} />
          <div className="flex flex-wrap gap-2">
            <button onClick={save} disabled={pending} className="btn-primary flex-1">
              {mine ? "Atualizar" : "Estou livre"}
            </button>
            {mine && (
              <button onClick={clear} disabled={pending} className="btn-secondary">
                Desmarcar
              </button>
            )}
          </div>
          <Link href={`/roles/novo?data=${day}`} className="btn-ghost btn-sm w-full">
            + Criar um rolê nesse dia
          </Link>
        </div>
      )}
    </div>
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
