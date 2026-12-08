import { and, asc, desc, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import type { DbOrTx } from "@/db";
import { attendances, events, proposalVotes, proposals, users } from "@/db/schema";
import { hasStarted, localNow, toHHMM } from "@/lib/time";
import { expireDueProposals } from "./proposals";

/* Leituras usadas pelas telas. Toda leitura de rolê expira antes as propostas vencidas (docs/adr/008). */

export interface PersonSummary {
  id: string;
  displayName: string;
  avatarColor: string;
}

export interface EventSummary {
  id: string;
  title: string;
  date: string;
  arrivalTime: string;
  place: string;
  creatorId: string;
  attendees: PersonSummary[];
  viewerIsAttending: boolean;
}

async function attendeesByEvent(db: DbOrTx, eventIds: string[]) {
  const map = new Map<string, PersonSummary[]>();
  if (eventIds.length === 0) return map;
  const rows = await db
    .select({
      eventId: attendances.eventId,
      id: users.id,
      displayName: users.displayName,
      avatarColor: users.avatarColor,
    })
    .from(attendances)
    .innerJoin(users, eq(users.id, attendances.userId))
    .where(inArray(attendances.eventId, eventIds))
    .orderBy(asc(attendances.joinedAt), asc(users.id));
  for (const r of rows) {
    const list = map.get(r.eventId) ?? [];
    list.push({ id: r.id, displayName: r.displayName, avatarColor: r.avatarColor });
    map.set(r.eventId, list);
  }
  return map;
}

/** Próximos rolês (ainda não começaram), do mais próximo ao mais distante. */
export async function upcomingEvents(db: DbOrTx, viewerId: string, now = new Date()): Promise<EventSummary[]> {
  await expireDueProposals(db, now);
  const today = localNow(now).date;
  const rows = await db
    .select()
    .from(events)
    .where(and(isNull(events.deletedAt), gte(events.date, today)))
    .orderBy(asc(events.date), asc(events.arrivalTime));
  const future = rows.filter((e) => !hasStarted(e.date, e.arrivalTime, now));
  return withAttendees(db, future, viewerId);
}

/** Rolês que já começaram, do mais recente ao mais antigo. */
export async function pastEvents(db: DbOrTx, viewerId: string, now = new Date(), limit = 30): Promise<EventSummary[]> {
  const local = localNow(now);
  const started = sql`(${events.date} < ${local.date} or (${events.date} = ${local.date} and ${events.arrivalTime} <= ${local.time}))`;
  const rows = await db
    .select()
    .from(events)
    .where(and(isNull(events.deletedAt), started))
    .orderBy(desc(events.date), desc(events.arrivalTime))
    .limit(limit);
  return withAttendees(db, rows, viewerId);
}

async function withAttendees(db: DbOrTx, rows: (typeof events.$inferSelect)[], viewerId: string) {
  const byEvent = await attendeesByEvent(
    db,
    rows.map((e) => e.id),
  );
  return rows.map((e) => {
    const attendees = byEvent.get(e.id) ?? [];
    return {
      id: e.id,
      title: e.title,
      date: e.date,
      arrivalTime: toHHMM(e.arrivalTime),
      place: e.place,
      creatorId: e.creatorId,
      attendees,
      viewerIsAttending: attendees.some((a) => a.id === viewerId),
    };
  });
}

export interface ProposalView {
  id: string;
  field: "time" | "place" | "date";
  /** Horário (HH:MM), local ou data (YYYY-MM-DD), conforme o campo. */
  value: string;
  /** Só em proposta de data: horário novo que vem junto, ou null se o horário não muda. */
  newTime: string | null;
  status: "open" | "accepted" | "rejected" | "expired";
  proposedBy: PersonSummary;
  createdAt: Date;
  resolvedAt: Date | null;
  votesFor: PersonSummary[];
  votesAgainst: PersonSummary[];
  viewerVote: "for" | "against" | null;
}

export interface EventDetail {
  id: string;
  title: string;
  description: string;
  date: string;
  arrivalTime: string;
  place: string;
  creatorId: string;
  started: boolean;
  attendees: (PersonSummary & { joinedAt: Date })[];
  viewerIsAttending: boolean;
  viewerIsCreator: boolean;
  openProposals: ProposalView[];
  closedProposals: ProposalView[];
}

export async function eventDetail(db: DbOrTx, eventId: string, viewerId: string, now = new Date()): Promise<EventDetail | null> {
  if (!/^[0-9a-f-]{36}$/i.test(eventId)) return null;
  await expireDueProposals(db, now, eventId);
  const [event] = await db
    .select()
    .from(events)
    .where(and(eq(events.id, eventId), isNull(events.deletedAt)))
    .limit(1);
  if (!event) return null;

  const attendeeRows = await db
    .select({
      id: users.id,
      displayName: users.displayName,
      avatarColor: users.avatarColor,
      joinedAt: attendances.joinedAt,
    })
    .from(attendances)
    .innerJoin(users, eq(users.id, attendances.userId))
    .where(eq(attendances.eventId, eventId))
    .orderBy(asc(attendances.joinedAt), asc(users.id));

  const proposalRows = await db
    .select({
      id: proposals.id,
      field: proposals.field,
      newDate: proposals.newDate,
      newTime: proposals.newTime,
      newPlace: proposals.newPlace,
      status: proposals.status,
      createdAt: proposals.createdAt,
      resolvedAt: proposals.resolvedAt,
      proposerId: users.id,
      proposerName: users.displayName,
      proposerColor: users.avatarColor,
    })
    .from(proposals)
    .innerJoin(users, eq(users.id, proposals.proposedBy))
    .where(eq(proposals.eventId, eventId))
    .orderBy(desc(proposals.createdAt));

  const voteRows =
    proposalRows.length === 0
      ? []
      : await db
          .select({
            proposalId: proposalVotes.proposalId,
            vote: proposalVotes.vote,
            id: users.id,
            displayName: users.displayName,
            avatarColor: users.avatarColor,
          })
          .from(proposalVotes)
          .innerJoin(users, eq(users.id, proposalVotes.userId))
          .where(
            inArray(
              proposalVotes.proposalId,
              proposalRows.map((p) => p.id),
            ),
          )
          .orderBy(asc(proposalVotes.createdAt));

  const views: ProposalView[] = proposalRows.map((p) => {
    const votes = voteRows.filter((v) => v.proposalId === p.id);
    const person = (v: (typeof votes)[number]) => ({ id: v.id, displayName: v.displayName, avatarColor: v.avatarColor });
    const mine = votes.find((v) => v.id === viewerId);
    return {
      id: p.id,
      field: p.field,
      value: p.field === "time" ? toHHMM(p.newTime!) : p.field === "date" ? p.newDate! : p.newPlace!,
      newTime: p.field === "date" && p.newTime ? toHHMM(p.newTime) : null,
      status: p.status,
      proposedBy: { id: p.proposerId, displayName: p.proposerName, avatarColor: p.proposerColor },
      createdAt: p.createdAt,
      resolvedAt: p.resolvedAt,
      votesFor: votes.filter((v) => v.vote === "for").map(person),
      votesAgainst: votes.filter((v) => v.vote === "against").map(person),
      viewerVote: mine?.vote ?? null,
    };
  });

  return {
    id: event.id,
    title: event.title,
    description: event.description,
    date: event.date,
    arrivalTime: toHHMM(event.arrivalTime),
    place: event.place,
    creatorId: event.creatorId,
    started: hasStarted(event.date, event.arrivalTime, now),
    attendees: attendeeRows,
    viewerIsAttending: attendeeRows.some((a) => a.id === viewerId),
    viewerIsCreator: event.creatorId === viewerId,
    openProposals: views.filter((v) => v.status === "open"),
    closedProposals: views.filter((v) => v.status !== "open"),
  };
}
