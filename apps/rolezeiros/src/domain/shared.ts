import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { DbOrTx } from "@/db";
import { attendances, events, notifications, type Event } from "@/db/schema";
import { hasStarted } from "@/lib/time";
import { fail } from "./errors";
import { publish } from "./live";

/**
 * Carrega o rolê travando a linha (SELECT ... FOR UPDATE).
 * Toda escrita num rolê começa por aqui, então presença, votos e mudanças do
 * mesmo rolê ficam em fila: duas pessoas votando ao mesmo tempo não contam errado.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Ids chegam da interface: um texto qualquer vira "não encontrado", não erro de SQL. */
export function isUuid(value: string): boolean {
  return UUID.test(value);
}

export async function lockEvent(tx: DbOrTx, eventId: string): Promise<Event> {
  if (!isUuid(eventId)) fail("event_not_found", "Rolê não encontrado.");
  const [event] = await tx
    .select()
    .from(events)
    .where(and(eq(events.id, eventId), isNull(events.deletedAt)))
    .for("update")
    .limit(1);
  if (!event) fail("event_not_found", "Rolê não encontrado.");
  // Quem trava o rolê vai mudá-lo: avisa as telas abertas (entregue só no commit, docs/adr/020).
  await publish(tx, { t: "event", id: eventId });
  return event;
}

export function assertNotStarted(event: Event, now: Date) {
  if (hasStarted(event.date, event.arrivalTime, now)) {
    fail("event_started", "Esse rolê já começou: agora ele é só para leitura (o chat continua aberto).");
  }
}

/** Presentes em ordem de chegada. */
export async function attendeeIds(tx: DbOrTx, eventId: string): Promise<string[]> {
  const rows = await tx
    .select({ userId: attendances.userId })
    .from(attendances)
    .where(eq(attendances.eventId, eventId))
    .orderBy(asc(attendances.joinedAt), asc(attendances.userId));
  return rows.map((r) => r.userId);
}

export async function assertAttendee(tx: DbOrTx, eventId: string, userId: string) {
  const ids = await attendeeIds(tx, eventId);
  if (!ids.includes(userId)) fail("not_attendee", "Só quem marcou presença pode fazer isso.");
  return ids;
}

export type NotificationType = (typeof notifications.$inferInsert)["type"];

export async function notify(
  tx: DbOrTx,
  userIds: string[],
  type: NotificationType,
  refs: { eventId: string; proposalId?: string },
) {
  const unique = [...new Set(userIds)];
  if (unique.length === 0) return;
  await tx.insert(notifications).values(
    unique.map((userId) => ({ userId, type, eventId: refs.eventId, proposalId: refs.proposalId ?? null })),
  );
  await publish(tx, { t: "notice", users: unique });
}

/** Usado para conferir se ids recebidos da interface existem (defensivo). */
export async function countAttendees(tx: DbOrTx, eventIds: string[]) {
  if (eventIds.length === 0) return new Map<string, number>();
  const rows = await tx
    .select({ eventId: attendances.eventId, n: sql<number>`count(*)::int` })
    .from(attendances)
    .where(inArray(attendances.eventId, eventIds))
    .groupBy(attendances.eventId);
  return new Map(rows.map((r) => [r.eventId, r.n]));
}
