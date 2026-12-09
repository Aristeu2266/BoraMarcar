import Link from "next/link";
import { AvatarStack } from "@/components/avatar";
import type { EventSummary } from "@/domain/queries";
import { formatShortDate, formatTime } from "@/lib/time";

/** `showGroup`: mostra o grupo do rolê (útil quando a lista mistura grupos). */
export function EventCard({ event, showGroup = false }: { event: EventSummary; showGroup?: boolean }) {
  const [, m, d] = event.date.split("-");
  return (
    <Link
      href={`/roles/${event.id}`}
      className="card flex items-center gap-4 transition hover:border-accent/60 hover:shadow-md"
    >
      <div className="flex w-14 shrink-0 flex-col items-center rounded-xl bg-accent-soft py-2 text-accent-strong">
        <span className="text-xl font-black leading-none">{d}</span>
        <span className="text-[11px] font-semibold uppercase">{formatShortDate(event.date).split(" ")[0]}</span>
        <span className="sr-only">/{m}</span>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <h3 className="truncate font-bold">{event.title}</h3>
          {event.viewerIsAttending && <span className="chip shrink-0 whitespace-nowrap bg-ok-soft text-ok">Você vai</span>}
        </div>
        <p className="truncate text-sm text-muted">
          {formatTime(event.arrivalTime)} · {event.place}
        </p>
        {showGroup && <p className="truncate text-xs font-semibold text-muted">{event.group.name}</p>}
        <div className="flex items-center gap-2">
          <AvatarStack people={event.attendees} creatorId={event.creatorId} />
          <span className="pt-2 text-xs text-muted">
            {event.attendees.length} {event.attendees.length === 1 ? "pessoa" : "pessoas"}
          </span>
        </div>
      </div>
    </Link>
  );
}
