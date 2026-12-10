import { and, asc, desc, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import type { DbOrTx } from "@/db";
import { attendances, events, groups, proposalVotes, proposals, users } from "@/db/schema";
import { hasStarted, localNow, toHHMM } from "@/lib/time";
import { groupPhotoPath, myGroupIds } from "./groups";
import { expireDueProposals } from "./proposals";
import { canSeeEvent } from "./shared";

/*
 * Leituras usadas pelas telas. Toda leitura de rolê expira antes as propostas vencidas (docs/adr/008)
 * e só mostra rolês dos grupos de quem está vendo (docs/adr/026).
 */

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
  group: { id: string; name: string; photo: string | null };
  attendees: PersonSummary[];
  viewerIsAttending: boolean;
}

/** Rolês visíveis: dos meus grupos (opcionalmente de um grupo só). */
function visibleTo(viewerId: string, db: DbOrTx, groupId?: string) {
  const mine = inArray(events.groupId, myGroupIds(db, viewerId));
  return groupId ? and(mine, eq(events.groupId, groupId)) : mine;
}

function selectEvents(db: DbOrTx) {
  return db.select({ event: events, groupName: groups.name, groupPhotoId: groups.photoId }).from(events).innerJoin(groups, eq(groups.id, events.groupId));
}

type EventRow = { event: typeof events.$inferSelect; groupName: string; groupPhotoId: string | null };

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
export async function upcomingEvents(
  db: DbOrTx,
  viewerId: string,
  now = new Date(),
  options: { groupId?: string } = {},
): Promise<EventSummary[]> {
  await expireDueProposals(db, now);
  const today = localNow(now).date;
  const rows = await selectEvents(db)
    .where(and(isNull(events.deletedAt), gte(events.date, today), visibleTo(viewerId, db, options.groupId)))
    .orderBy(asc(events.date), asc(events.arrivalTime));
  const future = rows.filter((r) => !hasStarted(r.event.date, r.event.arrivalTime, now));
  return withAttendees(db, future, viewerId);
}

/** Rolês que já começaram, do mais recente ao mais antigo. */
export async function pastEvents(db: DbOrTx, viewerId: string, now = new Date(), limit = 30): Promise<EventSummary[]> {
  const local = localNow(now);
  const started = sql`(${events.date} < ${local.date} or (${events.date} = ${local.date} and ${events.arrivalTime} <= ${local.time}))`;
  const rows = await selectEvents(db)
    .where(and(isNull(events.deletedAt), started, visibleTo(viewerId, db)))
    .orderBy(desc(events.date), desc(events.arrivalTime))
    .limit(limit);
  return withAttendees(db, rows, viewerId);
}

async function withAttendees(db: DbOrTx, rows: EventRow[], viewerId: string) {
  const byEvent = await attendeesByEvent(
    db,
    rows.map((r) => r.event.id),
  );
  return rows.map(({ event: e, groupName, groupPhotoId }) => {
    const attendees = byEvent.get(e.id) ?? [];
    return {
      id: e.id,
      title: e.title,
      date: e.date,
      arrivalTime: toHHMM(e.arrivalTime),
      place: e.place,
      creatorId: e.creatorId,
      group: { id: e.groupId, name: groupName, photo: groupPhotoPath(groupPhotoId) },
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
  group: { id: string; name: string; photo: string | null };
  started: boolean;
  attendees: (PersonSummary & { joinedAt: Date })[];
  viewerIsAttending: boolean;
  viewerIsCreator: boolean;
  openProposals: ProposalView[];
  closedProposals: ProposalView[];
}

export async function eventDetail(db: DbOrTx, eventId: string, viewerId: string, now = new Date()): Promise<EventDetail | null> {
  if (!(await canSeeEvent(db, eventId, viewerId))) return null;
  await expireDueProposals(db, now, eventId);
  const [row] = await selectEvents(db)
    .where(and(eq(events.id, eventId), isNull(events.deletedAt)))
    .limit(1);
  if (!row) return null;
  const event = row.event;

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
    group: { id: event.groupId, name: row.groupName, photo: groupPhotoPath(row.groupPhotoId) },
    started: hasStarted(event.date, event.arrivalTime, now),
    attendees: attendeeRows,
    viewerIsAttending: attendeeRows.some((a) => a.id === viewerId),
    viewerIsCreator: event.creatorId === viewerId,
    openProposals: views.filter((v) => v.status === "open"),
    closedProposals: views.filter((v) => v.status !== "open"),
  };
}
