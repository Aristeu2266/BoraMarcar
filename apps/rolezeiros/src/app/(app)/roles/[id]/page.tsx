import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDb } from "@/db";
import { recentComments } from "@/domain/comments";
import { eventDetail } from "@/domain/queries";
import { Avatar } from "@/components/avatar";
import { requireMember } from "@/lib/auth/current";
import { formatInstant, formatLongDate, formatTime } from "@/lib/time";
import { Chat } from "./chat";
import { EditPanel } from "./edit-panel";
import { PresenceButtons } from "./presence";
import { ProposalCard } from "./proposal-card";

type Params = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const user = await requireMember();
  const event = await eventDetail(getDb(), (await params).id, user.id);
  return { title: event?.title ?? "Rolê" };
}

export default async function EventPage({ params }: Params) {
  const user = await requireMember();
  const { id } = await params;
  const db = getDb();
  const event = await eventDetail(db, id, user.id);
  if (!event) notFound();
  const messages = await recentComments(db, id);
  const n = event.attendees.length;

  return (
    <div className="page-narrow space-y-5">
      <section className="space-y-3">
        {event.started && (
          <p className="rounded-xl bg-surface-2 px-3 py-2 text-sm text-muted">
            📼 Esse rolê já começou. Agora é só leitura, mas o chat continua aberto.
          </p>
        )}
        <h1 className="break-words text-3xl font-black leading-tight tracking-tight">{event.title}</h1>
        <dl className="grid gap-2 text-sm">
          <div className="flex items-center gap-2">
            <dt aria-label="Data">📅</dt>
            <dd className="font-semibold">{formatLongDate(event.date)}</dd>
          </div>
          <div className="flex items-center gap-2">
            <dt aria-label="Horário de chegada">🕒</dt>
            <dd className="font-semibold">Chegada às {formatTime(event.arrivalTime)}</dd>
          </div>
          <div className="flex items-center gap-2">
            <dt aria-label="Local">📍</dt>
            <dd className="break-words font-semibold">{event.place}</dd>
          </div>
        </dl>
        {event.description && <p className="whitespace-pre-wrap break-words text-sm text-muted">{event.description}</p>}
      </section>

      <section className="card space-y-4">
        <div className="flex items-baseline justify-between">
          <h2 className="font-bold">Quem vai</h2>
          <span className="text-sm text-muted">{n} {n === 1 ? "confirmado" : "confirmados"}</span>
        </div>
        <ol className="space-y-3">
          {event.attendees.map((a, i) => (
            <li key={a.id} className="flex items-center gap-3">
              <span className="w-4 text-right text-xs text-muted">{i + 1}</span>
              <Avatar name={a.displayName} color={a.avatarColor} size="md" crown={a.id === event.creatorId} />
              <div className="min-w-0">
                <p className="truncate font-semibold">
                  {a.displayName}
                  {a.id === user.id && <span className="font-normal text-muted"> (você)</span>}
                </p>
                <p className="text-xs text-muted">
                  {a.id === event.creatorId ? "Criador · " : ""}confirmou {formatInstant(a.joinedAt)}
                </p>
              </div>
            </li>
          ))}
        </ol>
        {!event.started && (
          <PresenceButtons
            eventId={event.id}
            attending={event.viewerIsAttending}
            isCreator={event.viewerIsCreator}
            attendeeCount={n}
          />
        )}
      </section>

      {!event.started && (
        <EditPanel
          eventId={event.id}
          title={event.title}
          description={event.description}
          arrivalTime={event.arrivalTime}
          place={event.place}
          isCreator={event.viewerIsCreator}
          attending={event.viewerIsAttending}
          attendeeCount={n}
        />
      )}

      {event.openProposals.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-bold">Votações abertas</h2>
          {event.openProposals.map((p) => (
            <ProposalCard
              key={p.id}
              eventId={event.id}
              proposal={p}
              attendeeCount={n}
              canVote={event.viewerIsAttending && !event.started}
              isCreator={event.viewerIsCreator}
            />
          ))}
        </section>
      )}

      <Chat eventId={event.id} viewerId={user.id} initial={messages} />

      {event.closedProposals.length > 0 && (
        <details className="card">
          <summary className="cursor-pointer font-bold">Histórico de propostas ({event.closedProposals.length})</summary>
          <div className="mt-3 space-y-3">
            {event.closedProposals.map((p) => (
              <ProposalCard key={p.id} eventId={event.id} proposal={p} attendeeCount={n} canVote={false} isCreator={false} />
            ))}
          </div>
        </details>
      )}
    </div>
  );
}
