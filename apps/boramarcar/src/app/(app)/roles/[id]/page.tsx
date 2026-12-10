import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDb } from "@/db";
import { recentComments } from "@/domain/comments";
import { eventDetail } from "@/domain/queries";
import Link from "next/link";
import { Avatar } from "@/components/avatar";
import { GroupIcon } from "@/components/group-icon";
import { LiveRefresh } from "@/components/live-refresh";
import { requireMember } from "@/lib/auth/current";
import { formatInstant, localNow } from "@/lib/time";
import { Chat } from "./chat";
import { EventHeader } from "./event-header";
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
  const messages = await recentComments(db, id, user.id);
  const n = event.attendees.length;

  return (
    <div className="space-y-5 lg:grid lg:grid-cols-[minmax(0,1fr)_26rem] lg:items-start lg:gap-8 lg:space-y-0">
      <LiveRefresh eventId={event.id} />
      <div className="min-w-0 space-y-5">
        {event.started && (
          <p className="rounded-xl bg-surface-2 px-3 py-2 text-sm text-muted">
            📼 Esse rolê já começou. Agora é só leitura, mas o chat continua aberto.
          </p>
        )}
        <Link href={`/grupos/${event.group.id}`} className="inline-flex items-center gap-2 text-sm font-semibold text-muted hover:text-text">
          <GroupIcon id={event.group.id} name={event.group.name} photo={event.group.photo} size="sm" />
          {event.group.name}
        </Link>
        <EventHeader
          eventId={event.id}
          title={event.title}
          description={event.description}
          date={event.date}
          arrivalTime={event.arrivalTime}
          place={event.place}
          today={localNow().date}
          started={event.started}
          isCreator={event.viewerIsCreator}
          attending={event.viewerIsAttending}
          attendeeCount={n}
        />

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

      <Chat eventId={event.id} viewerId={user.id} initial={messages} />
    </div>
  );
}
